import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPool } from "./db.mjs";

const backendDir = resolve(fileURLToPath(new URL(".", import.meta.url)));
const rootDir = resolve(backendDir, "..");
const dataDir = resolve(process.env.ERIP_DATA_DIR || resolve(rootDir, "data"));
const migrationUrl = process.env.ERIP_MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
const pool = createPool(migrationUrl, "erip-db-migration");
const migrationDir = resolve(backendDir, "migrations");
const catalogPath = resolve(dataDir, "processed", "akure-south", "analysis", "layer_catalog.json");
const boundaryPath = resolve(dataDir, "boundaries", "akure-south-boundary.geojson");

if (!pool) {
  console.error("Set ERIP_MIGRATION_DATABASE_URL or DATABASE_URL in backend/.env before syncing.");
  process.exitCode = 1;
} else {
  const catalog = JSON.parse(await readFile(catalogPath, "utf8"));
  const boundary = JSON.parse(await readFile(boundaryPath, "utf8"));
  const geometry = boundary.features?.[0]?.geometry;
  if (!geometry) throw new Error("Akure South boundary GeoJSON has no first feature geometry.");
  const migrations = (await readdir(migrationDir))
    .filter((name) => /^\d+_[a-z0-9_-]+\.sql$/i.test(name))
    .sort();
  if (migrations.length === 0) throw new Error("No versioned SQL migrations were found.");

  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS erip_schema_migrations (
        version text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    for (const migration of migrations) {
      const applied = await client.query("SELECT 1 FROM erip_schema_migrations WHERE version = $1", [migration]);
      if (applied.rowCount) continue;
      const sql = await readFile(resolve(migrationDir, migration), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO erip_schema_migrations (version) VALUES ($1)", [migration]);
        await client.query("COMMIT");
        console.log(`Applied migration ${migration}.`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }

    await client.query("BEGIN");
    await client.query(
      `INSERT INTO aois (id, name, geom, properties)
       VALUES ($1, $2, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($3), 4326)), $4::jsonb)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, geom = EXCLUDED.geom, properties = EXCLUDED.properties`,
      ["akure-south", "Akure South LGA", JSON.stringify(geometry), JSON.stringify(boundary.features[0].properties || {})],
    );

    let runResult = await client.query(
      `SELECT id FROM processing_runs
       WHERE aoi_id = $1 AND method_version = $2 AND status = 'succeeded'
       ORDER BY started_at DESC LIMIT 1`,
      ["akure-south", String(catalog.method_version || "0.1")],
    );
    let runId = runResult.rows[0]?.id;
    if (!runId) {
      runResult = await client.query(
        `INSERT INTO processing_runs (aoi_id, method_version, status, config, manifest, finished_at)
         VALUES ($1, $2, 'succeeded', $3::jsonb, $4::jsonb, now()) RETURNING id`,
        ["akure-south", String(catalog.method_version || "0.1"), JSON.stringify({ study_area: catalog.study_area }), JSON.stringify({ generated_utc: catalog.generated_utc, method_status: catalog.method_status, grid: catalog.grid })],
      );
      runId = runResult.rows[0].id;
    } else {
      await client.query("DELETE FROM layers WHERE run_id = $1", [runId]);
    }

    for (const layer of catalog.layers || []) {
      const datasetId = `source-${layer.id}`;
      await client.query(
        `INSERT INTO datasets (id, title, provider, source_version, units, license, attribution, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
         ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, provider = EXCLUDED.provider,
           source_version = EXCLUDED.source_version, units = EXCLUDED.units,
           license = EXCLUDED.license, attribution = EXCLUDED.attribution, metadata = EXCLUDED.metadata`,
        [datasetId, layer.source || layer.title, null, layer.source_date || null, layer.units || null, layer.license_note || null, layer.attribution || null, JSON.stringify({ source_links: layer.source_links || [] })],
      );
      await client.query(
        `INSERT INTO layers (id, run_id, aoi_id, dataset_id, title, domain, asset_uri, preview_uri, crs, resolution, units, method, style, status, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12::jsonb, $13::jsonb, $14, $15::jsonb)`,
        [layer.id, runId, "akure-south", datasetId, layer.title, layer.domain || "Unclassified", `data/processed/akure-south/analysis/${layer.path}`, layer.preview || null, layer.crs || catalog.grid?.crs || null, JSON.stringify({ analysis_resolution: layer.analysis_resolution || null, native_resolution: layer.native_resolution || null }), layer.units || null, JSON.stringify({ description: layer.method || null, caveat: layer.caveat || null }), JSON.stringify(layer.legend || []), layer.available === false ? "unavailable" : "screening_unvalidated", JSON.stringify(layer)],
      );
    }
    await client.query("COMMIT");
    console.log(`Synced ${catalog.layers?.length || 0} layer records for ${catalog.study_area} (run ${runId}).`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}
