import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import pg from "pg";
import { runtimeAssetPaths } from "./runtime-assets.mjs";

const execFileAsync = promisify(execFile);
const { Pool } = pg;
const backendDir = resolve(fileURLToPath(new URL(".", import.meta.url)));

async function prepareApiRuntime() {
  const dataDir = resolve(process.env.ERIP_DATA_DIR || "");
  const migrationUrl = process.env.ERIP_DB_ADMIN_URL;
  if (!migrationUrl || !process.env.ERIP_DATA_DIR) {
    throw new Error("Render startup requires ERIP_DB_ADMIN_URL and ERIP_DATA_DIR.");
  }

  const ssl = process.env.DATABASE_SSL === "true"
    ? { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false" }
    : false;
  const migrationEnvironment = {
    ...process.env,
    ERIP_DB_DISABLE_DEFAULT_POOL: "true",
    DATABASE_URL: migrationUrl,
    ERIP_MIGRATION_DATABASE_URL: migrationUrl,
  };
  delete migrationEnvironment.ERIP_BOOTSTRAP_TOKEN;
  const adminPool = new Pool({
    connectionString: migrationUrl,
    ssl,
    connectionTimeoutMillis: 5000,
    application_name: "erip-api-role-provisioning",
  });

  async function runScript(scriptName) {
    const scriptPath = resolve(backendDir, scriptName);
    const { stdout, stderr } = await execFileAsync(process.execPath, [scriptPath], {
      cwd: resolve(backendDir, ".."),
      env: migrationEnvironment,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
    });
    if (stdout.trim()) process.stdout.write(stdout);
    if (stderr.trim()) process.stderr.write(stderr);
  }

  try {
    await runScript("scripts/apply-migrations.mjs");

  const assetRows = await adminPool.query(
    "SELECT path, content, sha256 FROM runtime_assets WHERE path = ANY($1::text[])",
    [runtimeAssetPaths],
  );
  const storedAssets = new Map(assetRows.rows.map((row) => [row.path, row]));
  const missingAssets = runtimeAssetPaths.filter((path) => !storedAssets.has(path));
  if (missingAssets.length === 0) {
    for (const relativePath of runtimeAssetPaths) {
      const row = storedAssets.get(relativePath);
      const digest = createHash("sha256").update(row.content).digest("hex");
      if (digest !== row.sha256) throw new Error(`Runtime asset checksum failed for ${relativePath}.`);
      const destination = resolve(dataDir, relativePath);
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, row.content);
    }
    console.log(`Restored ${runtimeAssetPaths.length} runtime assets from PostgreSQL to the ephemeral filesystem.`);
    delete process.env.ERIP_BOOTSTRAP_TOKEN;
  } else {
    console.log(`Runtime bootstrap is incomplete; ${missingAssets.length} assets remain to be uploaded.`);
  }

  const catalogPath = resolve(dataDir, "processed", "akure-south", "analysis", "layer_catalog.json");
  const boundaryPath = resolve(dataDir, "boundaries", "akure-south-boundary.geojson");
  if (missingAssets.length === 0 && existsSync(catalogPath) && existsSync(boundaryPath)) {
    await runScript("sync_catalog.mjs");
    const maskScript = resolve(backendDir, "scripts", "mask_rainfall_preview.py");
    const { stdout, stderr } = await execFileAsync(
      process.env.ERIP_PYTHON || "python3",
      [maskScript],
      {
        cwd: resolve(backendDir, ".."),
        env: migrationEnvironment,
        windowsHide: true,
        maxBuffer: 1024 * 1024,
      },
    );
    if (stdout.trim()) process.stdout.write(stdout);
    if (stderr.trim()) process.stderr.write(stderr);
  } else {
    console.log("Runtime assets are not installed yet; waiting for the one-time asset bootstrap.");
  }

    // Render Postgres doesn't grant superuser access for app-level role creation.
    // Use the Render-managed, non-superuser database credential for this preview.
    process.env.DATABASE_URL = migrationUrl;
    delete process.env.ERIP_DB_ADMIN_URL;
    delete process.env.ERIP_MIGRATION_DATABASE_URL;
  } finally {
    await adminPool.end();
  }
}

await prepareApiRuntime();
console.log("Starting the ERIP API with the restricted erip_api database role.");
await import("./server.mjs");
