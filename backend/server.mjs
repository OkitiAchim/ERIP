import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { databaseReadiness, loadPersistedLayers, pool } from "./db.mjs";
import { runtimeAssetPaths } from "./runtime-assets.mjs";
import {
  buildAssistantKnowledge,
  isERIPQuestion,
  publicAssistantSources,
  retrieveAssistantKnowledge,
} from "./assistant/knowledge.mjs";
import {
  assistantFallback,
  assistantMessagesPerWindow,
  assistantProviderConfiguration,
  generateGroundedAnswer,
} from "./assistant/chat.mjs";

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
const assistantRequestWindowMs = 10 * 60 * 1000;
const assistantMaxBodyBytes = 8 * 1024;
const assistantMaxMessageChars = 1200;
const bootstrapToken = process.env.ERIP_BOOTSTRAP_TOKEN || "";
const bootstrapAssetSet = new Set(runtimeAssetPaths);
let assistantWindowStartedAt = Date.now();
let assistantWindowRequestCount = 0;
let activeAssistantCalls = 0;

function readJsonFileIfPresent(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

const assistantSourceRegister = readJsonFileIfPresent(resolve(rootDir, "data", "source_register.json"));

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
    if (!process.env.ERIP_DATA_DIR) throw new Error("Production requires ERIP_DATA_DIR for runtime assets.");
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
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
  return true;
}

async function readAssistantRequest(request) {
  const contentType = String(request.headers["content-type"] || "").split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    const error = new Error("Send the assistant question as application/json.");
    error.statusCode = 415;
    throw error;
  }
  const declaredSize = Number(request.headers["content-length"] || 0);
  if (declaredSize > assistantMaxBodyBytes) {
    request.resume();
    const error = new Error("The assistant request is too large.");
    error.statusCode = 413;
    throw error;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > assistantMaxBodyBytes) {
      request.resume();
      const error = new Error("The assistant request is too large.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("The assistant request must contain valid JSON.");
    error.statusCode = 400;
    throw error;
  }
  if (typeof body?.message !== "string" || !body.message.trim()) {
    const error = new Error("Provide a non-empty message.");
    error.statusCode = 400;
    throw error;
  }
  const message = body.message.trim();
  if (message.length > assistantMaxMessageChars) {
    const error = new Error(`The message must be ${assistantMaxMessageChars} characters or fewer.`);
    error.statusCode = 413;
    throw error;
  }
  const history = Array.isArray(body.history)
    ? body.history.slice(-6).flatMap((entry) => {
      if (!entry || !["user", "assistant"].includes(entry.role) || typeof entry.content !== "string") return [];
      const content = entry.content.trim().slice(0, 700);
      return content ? [{ role: entry.role, content }] : [];
    })
    : [];
  const context = {};
  if (body.context && typeof body.context === "object" && !Array.isArray(body.context)) {
    if (typeof body.context.layerId === "string" && /^[a-z0-9-]{1,80}$/i.test(body.context.layerId)) {
      context.layerId = body.context.layerId;
    }
    const point = body.context.location;
    if (point !== undefined) {
      if (!point || typeof point.lng !== "number" || typeof point.lat !== "number"
        || !Number.isFinite(point.lng) || !Number.isFinite(point.lat)
        || point.lng < -180 || point.lng > 180 || point.lat < -90 || point.lat > 90) {
        const error = new Error("Map context must contain valid numeric longitude and latitude values.");
        error.statusCode = 400;
        throw error;
      }
      context.location = { lng: point.lng, lat: point.lat };
    }
  }
  return { message, history, context };
}

function consumeAssistantRequestSlot() {
  const now = Date.now();
  if (now - assistantWindowStartedAt >= assistantRequestWindowMs) {
    assistantWindowStartedAt = now;
    assistantWindowRequestCount = 0;
  }
  const limit = assistantMessagesPerWindow();
  if (assistantWindowRequestCount >= limit) return false;
  assistantWindowRequestCount += 1;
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

function bootstrapRequestAuthorized(request) {
  const authorization = request.headers.authorization || "";
  if (!bootstrapToken || bootstrapToken.length < 32 || !authorization.startsWith("Bearer ")) return false;
  const provided = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(bootstrapToken);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

async function receiveBootstrapAsset(request, relativePath) {
  if (!bootstrapAssetSet.has(relativePath)) {
    const error = new Error("This runtime asset is not on the allowed upload list.");
    error.statusCode = 404;
    throw error;
  }
  const contentLength = Number(request.headers["content-length"]);
  const expectedDigest = String(request.headers["x-erip-sha256"] || "");
  if (!Number.isSafeInteger(contentLength) || contentLength < 1 || contentLength > 2 * 1024 * 1024) {
    const error = new Error("Asset size is invalid or exceeds the upload limit.");
    error.statusCode = 413;
    throw error;
  }
  if (!/^[a-f0-9]{64}$/i.test(expectedDigest)) {
    const error = new Error("A SHA-256 digest is required for each asset.");
    error.statusCode = 400;
    throw error;
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > contentLength || size > 2 * 1024 * 1024) {
      const error = new Error("Asset body is larger than its declared size.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks);
  if (body.length !== contentLength) {
    const error = new Error("Asset body length did not match its declared size.");
    error.statusCode = 400;
    throw error;
  }
  const digest = createHash("sha256").update(body).digest("hex");
  if (digest !== expectedDigest.toLowerCase()) {
    const error = new Error("Asset checksum verification failed.");
    error.statusCode = 400;
    throw error;
  }

  if (!pool) {
    const error = new Error("Runtime assets require the configured PostgreSQL database.");
    error.statusCode = 503;
    throw error;
  }
  await pool.query(
    `INSERT INTO runtime_assets (path, content, sha256, byte_size)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (path) DO UPDATE SET content = EXCLUDED.content,
       sha256 = EXCLUDED.sha256, byte_size = EXCLUDED.byte_size, updated_at = now()`,
    [relativePath, body, digest, body.length],
  );

  const targetPath = resolveWithin(dataDir, relativePath);
  if (!targetPath) {
    const error = new Error("Asset path is invalid.");
    error.statusCode = 400;
    throw error;
  }
  await mkdir(dirname(targetPath), { recursive: true });
  const temporaryPath = `${targetPath}.upload-${randomUUID()}`;
  await writeFile(temporaryPath, body, { flag: "wx" });
  await rename(temporaryPath, targetPath);
  return { path: relativePath, size: body.length, sha256: digest };
}

let activeProfiles = 0;

function sampleLocationProfile(longitude, latitude, requestId) {
  if (activeProfiles >= maxConcurrentProfiles) {
    const error = new Error("Location profile service is busy. Retry shortly.");
    error.statusCode = 503;
    error.code = "PROFILE_BUSY";
    throw error;
  }
  activeProfiles += 1;
  return new Promise((resolveProfile, rejectProfile) => {
    execFile(
      pythonPath,
      [resolve(backendDir, "location_profile.py"), String(longitude), String(latitude)],
      { cwd: rootDir, timeout: 15000, maxBuffer: 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        activeProfiles -= 1;
        if (error) {
          const outside = stderr.includes("OUTSIDE_AOI");
          const failure = new Error(outside
            ? "No ERIP raster profile is available at that map location. The current analysis covers Akure South only."
            : "Could not sample the selected map location.");
          failure.statusCode = outside ? 404 : error.killed ? 504 : 500;
          failure.code = outside ? "PROFILE_OUTSIDE_AOI" : error.killed ? "PROFILE_TIMEOUT" : error.code || "PROFILE_ERROR";
          if (!outside) {
            console.error(JSON.stringify({ event: "location_profile_error", request_id: requestId, code: failure.code }));
          }
          rejectProfile(failure);
          return;
        }
        try {
          resolveProfile(JSON.parse(stdout));
        } catch {
          const failure = new Error("Location profile returned invalid JSON.");
          failure.statusCode = 500;
          failure.code = "PROFILE_INVALID_RESPONSE";
          rejectProfile(failure);
        }
      },
    );
  });
}

let analyticsCache = null;
let analyticsPending = null;

function datasetAnalytics() {
  if (analyticsCache && analyticsCache.expires > Date.now()) return Promise.resolve(analyticsCache.data);
  if (analyticsPending) return analyticsPending;
  // Share one bounded calculation across concurrent requests, including cold starts.
  analyticsPending = new Promise((resolveAnalytics, rejectAnalytics) => {
    execFile(pythonPath, [resolve(backendDir, "analytics.py")],
      { cwd: rootDir, timeout: 15000, maxBuffer: 1024 * 1024, windowsHide: true },
      (error, stdout) => {
        if (error) {
          rejectAnalytics(new Error("Dataset statistics could not be calculated. Retry shortly."));
          return;
        }
        try {
          const data = JSON.parse(stdout);
          analyticsCache = { data, expires: Date.now() + 5 * 60 * 1000 };
          resolveAnalytics(data);
        } catch {
          rejectAnalytics(new Error("Dataset statistics returned an invalid response."));
        }
      });
  }).finally(() => { analyticsPending = null; });
  return analyticsPending;
}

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
    const url = new URL(request.url || "/", "http://localhost");
    if (request.method === "PUT" && url.pathname.startsWith("/internal/bootstrap/assets/")) {
      if (!bootstrapRequestAuthorized(request)) {
        sendJson(response, 401, { error: "Bootstrap authorization failed." });
        return;
      }
      const stored = await pool?.query("SELECT count(*) AS count FROM runtime_assets WHERE path = ANY($1::text[])", [runtimeAssetPaths]);
      if (Number(stored?.rows[0]?.count || 0) === runtimeAssetPaths.length) {
        sendJson(response, 410, { error: "All runtime assets are already stored in PostgreSQL." });
        return;
      }
      let relativePath;
      try {
        relativePath = decodeURIComponent(url.pathname.slice("/internal/bootstrap/assets/".length));
        const result = await receiveBootstrapAsset(request, relativePath);
        sendJson(response, 201, { status: "stored", ...result });
      } catch (error) {
        sendJson(response, error.statusCode || 500, {
          error: error.statusCode ? error.message : "Runtime asset upload failed.",
        });
      }
      return;
    }

    if (request.method === "POST" && url.pathname === "/internal/bootstrap/complete") {
      if (!bootstrapRequestAuthorized(request)) {
        sendJson(response, 401, { error: "Bootstrap authorization failed." });
        return;
      }
      const stored = await pool?.query("SELECT path FROM runtime_assets WHERE path = ANY($1::text[])", [runtimeAssetPaths]);
      const storedPaths = new Set(stored?.rows.map((row) => row.path) || []);
      const missing = runtimeAssetPaths.filter((relativePath) => !storedPaths.has(relativePath));
      if (missing.length) {
        sendJson(response, 409, { error: "Some runtime assets are not yet stored in PostgreSQL.", missing });
        return;
      }
      response.once("finish", () => {
        setTimeout(() => process.exit(0), 250).unref();
      });
      sendJson(response, 202, { status: "accepted", message: "Runtime assets are saved in PostgreSQL; the API will restart and reload them." });
      return;
    }

    if (url.pathname === "/api/assistant/chat") {
      if (request.method !== "POST") {
        response.setHeader("Allow", "POST");
        sendJson(response, 405, { error: "Use POST to send an assistant question." });
        return;
      }
      try {
        const assistantRequest = await readAssistantRequest(request);
        const { message, context } = assistantRequest;
        let assistantCatalog = catalog();
        if (assistantCatalog && pool) {
          try {
            const database = await databaseReadiness();
            if (database.status === "ready") {
              const layers = await loadPersistedLayers();
              if (layers?.length) assistantCatalog = { ...assistantCatalog, layers };
            }
          } catch {
            // The tracked knowledge sources remain available if optional catalog refresh fails.
          }
        }
        const knowledge = buildAssistantKnowledge({
          sourceRegister: assistantSourceRegister,
          dataCatalog: assistantCatalog,
        });
        const matches = retrieveAssistantKnowledge(message, knowledge);
        const selectedLayer = context.layerId
          ? assistantCatalog?.layers?.find((layer) => layer.id === context.layerId)
          : null;
        const selectedLayerKnowledge = selectedLayer
          ? knowledge.find((record) => record.id === `runtime-layer-${String(selectedLayer.id).replace(/[^a-z0-9-]/gi, "-")}`)
          : null;
        const isContextualFollowUp = message.length <= 120 && assistantRequest.history.some(
          (entry) => entry.role === "user" && isERIPQuestion(entry.content),
        );
        const locationQuestion = Boolean(context.location && /\b(this|that|selected|clicked|current)\b.{0,30}\b(location|point|cell|pixel|score|value|layer|reading)\b|\b(location|point|cell|pixel|score|value|layer|reading)\b.{0,30}\b(here|there|selected|clicked|map)\b|\b(what|show|explain)\b.{0,20}\b(here|there|this|that)\b/i.test(message));
        const selectedLayerQuestion = Boolean(selectedLayerKnowledge && /\b(this|that|selected|current|active)\s+(layer|map|screening|index|score|value)\b/i.test(message));
        const inProjectScope = isERIPQuestion(message) || locationQuestion || selectedLayerQuestion || isContextualFollowUp;
        if (!inProjectScope) {
          sendJson(response, 200, assistantFallback(message, isERIPQuestion));
          return;
        }
        const groundedRecords = [];
        for (const record of [selectedLayerKnowledge, ...matches]) {
          if (record && !groundedRecords.some((existing) => existing.id === record.id)) groundedRecords.push(record);
          if (groundedRecords.length >= 6) break;
        }
        if (!groundedRecords.length && !context.location) {
          sendJson(response, 200, assistantFallback(message, isERIPQuestion));
          return;
        }
        const config = assistantProviderConfiguration();
        if (!config.configured) {
          sendJson(response, 503, {
            error: config.invalid ? "Assistant provider configuration is invalid." : "Assistant provider is not configured.",
            code: config.invalid ? "ASSISTANT_CONFIGURATION_INVALID" : "ASSISTANT_NOT_CONFIGURED",
            message: "The ERIP assistant is not available yet. Its AI service has not been configured.",
            sources: publicAssistantSources(groundedRecords),
          });
          return;
        }
        if (activeAssistantCalls >= 2 || !consumeAssistantRequestSlot()) {
          response.setHeader("Retry-After", String(Math.ceil(assistantRequestWindowMs / 1000)));
          sendJson(response, 429, { error: "The ERIP assistant is at its request limit. Retry later." });
          return;
        }
        activeAssistantCalls += 1;
        try {
          if (context.location) {
            const pointProfile = await sampleLocationProfile(context.location.lng, context.location.lat);
            groundedRecords.unshift({
              id: "selected-map-location-profile",
              title: `Sampled map location (${pointProfile.coordinates.latitude}, ${pointProfile.coordinates.longitude})`,
              reference: "ERIP server-side location-profile service",
              tags: ["selected location", "map cell", "raster profile", context.layerId || ""],
              content: `This profile was sampled by the ERIP backend from its available raster files for the selected map coordinate. ${JSON.stringify(pointProfile)}. Interpret the susceptibility as relative, unvalidated screening only.`,
              searchTokens: new Set(),
            });
          }
          if (!groundedRecords.length) {
            const projectOverview = knowledge.find((record) => record.id === "project-overview");
            if (projectOverview) groundedRecords.push(projectOverview);
          }
          const answer = await generateGroundedAnswer(message, groundedRecords, config, assistantRequest.history);
          sendJson(response, 200, {
            status: "answered",
            answer,
            sources: publicAssistantSources(groundedRecords),
          });
        } finally {
          activeAssistantCalls -= 1;
        }
      } catch (error) {
        const statusCode = error.statusCode || (error.name === "TimeoutError" ? 504 : 502);
        const code = error.code || (error.name === "TimeoutError" ? "ASSISTANT_PROVIDER_TIMEOUT" : "ASSISTANT_REQUEST_ERROR");
        console.error(JSON.stringify({ event: "assistant_error", request_id: requestId, code }));
        sendJson(response, statusCode, {
          error: error.statusCode ? error.message : statusCode === 504 ? "The assistant provider timed out." : "The assistant could not complete this request.",
          code,
        });
      }
      return;
    }

    if (request.method !== "GET") {
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }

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
        storage: pool ? "PostgreSQL/PostGIS metadata and durable runtime assets; temporary raster files are restored on startup" : "filesystem catalog; PostgreSQL/PostGIS is not configured",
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
    if (url.pathname === "/api/analytics") {
      try {
        sendJson(response, 200, await datasetAnalytics());
      } catch (error) {
        response.setHeader("Retry-After", "5");
        sendJson(response, 503, { error: error.message });
      }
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
      streamFile(imagePath, "image/png", "public, max-age=300", response, requestId);
      return;
    }

    if (url.pathname === "/api/location-profile") {
      const lng = Number(url.searchParams.get("lng"));
      const lat = Number(url.searchParams.get("lat"));
      if (!Number.isFinite(lng) || !Number.isFinite(lat) || lng < -180 || lng > 180 || lat < -90 || lat > 90) {
        sendJson(response, 400, { error: "Provide valid lng and lat query parameters." });
        return;
      }
      try {
        const profile = await sampleLocationProfile(lng, lat, requestId);
        sendJson(response, 200, profile);
      } catch (error) {
        if (error.statusCode === 503) response.setHeader("Retry-After", "2");
        sendJson(response, error.statusCode || 500, {
          error: error.statusCode === 404
            ? "Selected point is outside valid Akure South data coverage."
            : error.statusCode === 503
              ? error.message
              : "Could not build location profile.",
        });
      }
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
