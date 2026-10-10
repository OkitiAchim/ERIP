import { randomUUID } from "node:crypto";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { databaseReadiness, loadPersistedLayers, pool } from "./db.mjs";

const backendDir = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(backendDir, "..");
const dataDir = resolve(process.env.ERIP_DATA_DIR || resolve(rootDir, "data"));
const analysisDir = resolve(dataDir, "processed", "akure-south", "analysis");
const catalogPath = resolve(analysisDir, "layer_catalog.json");
const boundaryPath = resolve(dataDir, "boundaries", "akure-south-boundary.geojson");
const pythonPath = process.env.ERIP_PYTHON || (
  process.platform === "win32" ? resolve(rootDir, ".venv", "Scripts", "python.exe") : "python3"
);
const isProduction = process.env.NODE_ENV === "production";
const port = process.env.PORT === undefined ? 8787 : Number(process.env.PORT);
const host = process.env.HOST || (isProduction ? "0.0.0.0" : "127.0.0.1");
const maxConcurrentProfiles = process.env.PROFILE_MAX_CONCURRENCY === undefined
  ? 4
  : Number(process.env.PROFILE_MAX_CONCURRENCY);

function configuredOrigins() {
  const raw = process.env.CORS_ORIGINS;
  const values = raw === undefined && !isProduction
    ? ["http://localhost:5173", "http://127.0.0.1:5173"]
    : (raw || "").split(",").map((value) => value.trim()).filter(Boolean);
  const origins = new Set();
  for (const value of values) {
    let parsed;
    try {
      parsed = new URL(value);
    } catch {
      throw new Error("CORS_ORIGINS must contain valid exact origins.");
    }
    if (parsed.origin !== value || parsed.pathname !== "/" || parsed.search || parsed.hash) {
      throw new Error("CORS_ORIGINS entries must be exact origins without paths or wildcards.");
    }
    if (isProduction && parsed.protocol !== "https:") {
      throw new Error("Production CORS_ORIGINS entries must use HTTPS.");
    }
    origins.add(value);
  }
  if (isProduction && origins.size === 0) {
    throw new Error("Production requires at least one HTTPS origin in CORS_ORIGINS.");
  }
  return origins;
}

const allowedOrigins = configuredOrigins();

function validateConfiguration() {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer from 1 to 65535.");
  }
  if (!host.trim()) throw new Error("HOST must not be empty.");
  if (!Number.isInteger(maxConcurrentProfiles) || maxConcurrentProfiles < 1 || maxConcurrentProfiles > 32) {
    throw new Error("PROFILE_MAX_CONCURRENCY must be an integer from 1 to 32.");
  }
  if (isProduction) {
    if (!process.env.DATABASE_URL) throw new Error("Production requires DATABASE_URL.");
    if (process.env.DATABASE_SSL !== "true") throw new Error("Production requires DATABASE_SSL=true.");
    if (!process.env.ERIP_DATA_DIR) throw new Error("Production requires ERIP_DATA_DIR for persistent assets.");
  }
}

function sendJson(response, status, value) {
  if (response.destroyed || response.writableEnded) return;
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(value));
}

function catalog() {
  if (!existsSync(catalogPath)) return null;
  return JSON.parse(readFileSync(catalogPath, "utf8"));
}

function resolveWithin(baseDirectory, candidate) {
  if (typeof candidate !== "string" || !candidate.trim()) return null;
  const base = resolve(baseDirectory);
  const target = resolve(base, candidate);
  const rel = relative(base, target);
  if (rel === ".." || rel.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) || isAbsolute(rel)) {
    return null;
  }
  return target;
}

function assetReadiness(dataCatalog) {
  if (!dataCatalog) return { status: "catalog_missing", missing: [] };
  const missing = (dataCatalog.layers || [])
    .filter((layer) => layer.available !== false)
    .filter((layer) => {
      const assetPath = resolveWithin(analysisDir, layer.path);
      return !assetPath || !existsSync(assetPath);
    })
    .map((layer) => layer.id);
  if (!existsSync(boundaryPath)) missing.push("aoi-boundary");
  return { status: missing.length ? "assets_missing" : "ready", missing };
}

function applySecurityHeaders(response, requestId) {
  response.setHeader("X-Request-ID", requestId);
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (isProduction) response.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
}

function applyCors(request, response) {
  const origin = request.headers.origin;
  if (!origin) return true;
  if (!allowedOrigins.has(origin)) return false;
  response.setHeader("Access-Control-Allow-Origin", origin);
  response.setHeader("Vary", "Origin");
  response.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
  return true;
}

function streamFile(filePath, contentType, cacheControl, response, requestId) {
  if (!filePath || !existsSync(filePath)) {
    sendJson(response, 404, { error: "Asset unavailable" });
    return;
  }
  const stream = createReadStream(filePath);
  stream.on("error", (error) => {
    console.error(JSON.stringify({ event: "asset_stream_error", request_id: requestId, code: error.code || "IO_ERROR" }));
    if (!response.headersSent) sendJson(response, 500, { error: "Could not read asset." });
    else response.destroy();
  });
  response.writeHead(200, { "Content-Type": contentType, "Cache-Control": cacheControl });
  stream.pipe(response);
}

let activeProfiles = 0;

const server = createServer(async (request, response) => {
  const requestId = randomUUID();
  const started = process.hrtime.bigint();
  const pathname = (request.url || "/").split("?", 1)[0].slice(0, 256);
  applySecurityHeaders(response, requestId);
  response.once("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    console.log(JSON.stringify({
      event: "http_request",
      request_id: requestId,
      method: request.method,
      path: pathname,
      status: response.statusCode,
      duration_ms: Math.round(durationMs * 10) / 10,
    }));
  });

  try {
    if (!applyCors(request, response)) {
      sendJson(response, 403, { error: "Origin is not allowed." });
      return;
    }
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method !== "GET") {
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }

    const url = new URL(request.url || "/", "http://localhost");
    const fileCatalog = catalog();

    if (url.pathname === "/api/health/live") {
      sendJson(response, 200, { status: "alive", service: "ERIP API" });
      return;
    }

    if (url.pathname === "/api/health") {
      const database = await databaseReadiness();
      const assets = assetReadiness(fileCatalog);
      const ready = Boolean(fileCatalog) && assets.status === "ready" && (!pool || database.status === "ready");
      sendJson(response, ready ? 200 : 503, {
        status: ready
          ? (pool ? "ready" : "ready_filesystem_only")
          : !fileCatalog ? "catalog_missing" : assets.status !== "ready" ? assets.status : database.status,
        service: "ERIP API",
        storage: pool ? "PostgreSQL/PostGIS metadata with raster assets on disk" : "filesystem catalog; PostgreSQL/PostGIS is not configured",
        database: isProduction ? { status: database.status } : database,
        assets: isProduction ? { status: assets.status } : assets,
        catalog: fileCatalog ? "available" : "run build_akure_screening_layers.py first",
      });
      return;
    }

    if (!fileCatalog) {
      sendJson(response, 503, { error: "Layer catalog not built." });
      return;
    }
    let dataCatalog = fileCatalog;
    if (pool) {
      const database = await databaseReadiness();
      if (database.status !== "ready") {
        sendJson(response, 503, { error: "PostgreSQL/PostGIS is not ready.", database_status: database.status });
        return;
      }
      const layers = await loadPersistedLayers();
      if (!layers?.length) {
        sendJson(response, 503, { error: "No layer metadata is synchronized to PostgreSQL." });
        return;
      }
      dataCatalog = { ...fileCatalog, layers };
    }

    if (url.pathname === "/api/layers" || url.pathname === "/api/data-sources") {
      sendJson(response, 200, dataCatalog);
      return;
    }
    if (url.pathname === "/api/vector-sources") {
      sendJson(response, 200, { study_area: dataCatalog.study_area, sources: dataCatalog.vector_sources || [] });
      return;
    }
    if (url.pathname === "/api/boundary") {
      streamFile(boundaryPath, "application/geo+json; charset=utf-8", "public, max-age=3600", response, requestId);
      return;
    }

    const imageMatch = url.pathname.match(/^\/api\/layers\/([a-z0-9-]+)\/image$/);
    if (imageMatch) {
      const layer = dataCatalog.layers.find((item) => item.id === imageMatch[1]);
      if (!layer) {
        sendJson(response, 404, { error: "Layer not found." });
        return;
      }
      const imagePath = resolveWithin(resolve(analysisDir, "previews"), layer.preview);
      streamFile(imagePath, "image/png", "public, max-age=3600", response, requestId);
      return;
    }

    if (url.pathname === "/api/location-profile") {
      const lng = Number(url.searchParams.get("lng"));
      const lat = Number(url.searchParams.get("lat"));
      if (!Number.isFinite(lng) || !Number.isFinite(lat) || lng < -180 || lng > 180 || lat < -90 || lat > 90) {
        sendJson(response, 400, { error: "Provide valid lng and lat query parameters." });
        return;
      }
      if (activeProfiles >= maxConcurrentProfiles) {
        response.setHeader("Retry-After", "2");
        sendJson(response, 503, { error: "Location profile service is busy. Retry shortly." });
        return;
      }
      activeProfiles += 1;
      execFile(
        pythonPath,
        [resolve(backendDir, "location_profile.py"), String(lng), String(lat)],
        { cwd: rootDir, timeout: 15000, maxBuffer: 1024 * 1024, windowsHide: true },
        (error, stdout, stderr) => {
          activeProfiles -= 1;
          if (response.destroyed || response.writableEnded) return;
          if (error) {
            const outside = stderr.includes("OUTSIDE_AOI");
            if (!outside) {
              console.error(JSON.stringify({ event: "location_profile_error", request_id: requestId, code: error.code || "PROFILE_ERROR" }));
            }
            sendJson(response, outside ? 404 : 500, {
              error: outside ? "Selected point is outside valid Akure South data coverage." : "Could not build location profile.",
            });
            return;
          }
          try {
            sendJson(response, 200, JSON.parse(stdout));
          } catch {
            sendJson(response, 500, { error: "Location profile returned invalid JSON." });
          }
        },
      );
      return;
    }

    sendJson(response, 404, { error: "Route not found." });
  } catch (error) {
    console.error(JSON.stringify({ event: "request_error", request_id: requestId, code: error.code || "REQUEST_ERROR" }));
    sendJson(response, 500, { error: "Internal server error." });
  }
});

server.headersTimeout = 10000;
server.requestTimeout = 15000;
server.keepAliveTimeout = 5000;

async function start() {
  validateConfiguration();
  if (isProduction) {
    const dataCatalog = catalog();
    const assets = assetReadiness(dataCatalog);
    const database = await databaseReadiness();
    if (!dataCatalog || assets.status !== "ready" || database.status !== "ready") {
      throw new Error(`Production readiness checks failed (catalog=${Boolean(dataCatalog)}, assets=${assets.status}, database=${database.status}).`);
    }
  }
  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(port, host, resolveListen);
  });
  console.log(JSON.stringify({ event: "server_started", address: `http://${host}:${port}`, environment: process.env.NODE_ENV || "development", study_area: catalog()?.study_area || "catalog not built" }));
}

let isShuttingDown = false;
function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(JSON.stringify({ event: "server_shutdown", signal }));
  const forceExit = setTimeout(() => {
    console.error("Graceful shutdown timed out.");
    process.exit(1);
  }, 10000);
  forceExit.unref();
  server.close(async (error) => {
    clearTimeout(forceExit);
    try {
      await pool?.end();
      process.exitCode = error ? 1 : 0;
    } catch {
      process.exitCode = 1;
    }
  });
  server.closeIdleConnections?.();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

start().catch(async (error) => {
  console.error(JSON.stringify({ event: "startup_failed", message: error.message }));
  try {
    await pool?.end();
  } finally {
    process.exitCode = 1;
  }
});
