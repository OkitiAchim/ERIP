/* global fetch, AbortSignal */

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { runtimeAssetPaths } from "../runtime-assets.mjs";

const apiOrigin = (process.env.ERIP_BACKEND_URL || "").replace(/\/$/, "");
const token = process.env.ERIP_BOOTSTRAP_TOKEN || "";
const dataRoot = resolve(process.env.ERIP_LOCAL_DATA_DIR || "");

if (!apiOrigin || !token || !process.env.ERIP_LOCAL_DATA_DIR) {
  throw new Error("Set ERIP_BACKEND_URL, ERIP_BOOTSTRAP_TOKEN, and ERIP_LOCAL_DATA_DIR in the environment.");
}
if (!/^https:\/\//i.test(apiOrigin)) throw new Error("ERIP_BACKEND_URL must use HTTPS.");

for (const relativePath of runtimeAssetPaths) {
  const bytes = await readFile(resolve(dataRoot, relativePath));
  const digest = createHash("sha256").update(bytes).digest("hex");
  const response = await fetch(`${apiOrigin}/internal/bootstrap/assets/${encodeURI(relativePath)}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/octet-stream",
      "Content-Length": String(bytes.byteLength),
      "X-ERIP-SHA256": digest,
    },
    body: bytes,
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    throw new Error(`Asset upload failed for ${relativePath} (HTTP ${response.status}).`);
  }
  console.log(`Uploaded ${relativePath} (${bytes.byteLength} bytes).`);
}

const completed = await fetch(`${apiOrigin}/internal/bootstrap/complete`, {
  method: "POST",
  headers: { Authorization: `Bearer ${token}` },
  signal: AbortSignal.timeout(30000),
});
if (!completed.ok) throw new Error(`Asset bootstrap could not be finalized (HTTP ${completed.status}).`);
console.log("Asset bootstrap accepted. Waiting for the API to restart and report readiness.");

for (let attempt = 0; attempt < 90; attempt += 1) {
  await new Promise((done) => setTimeout(done, 2000));
  try {
    const health = await fetch(`${apiOrigin}/api/health`, { signal: AbortSignal.timeout(5000) });
    if (health.ok) {
      const body = await health.json();
      console.log(`API readiness: ${body.status}; PostGIS and runtime assets are ready.`);
      process.exit(0);
    }
  } catch {
    // The service restarts after the bootstrap marker is written.
  }
}

throw new Error("The API did not report ready within three minutes; inspect Render service logs.");
