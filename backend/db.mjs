import pg from "pg";
import { readFileSync } from "node:fs";

const { Pool } = pg;

export function createPool(connectionString = process.env.DATABASE_URL, applicationName = "erip-api") {
  if (!connectionString) return null;
  return new Pool({
    connectionString,
    ssl: process.env.DATABASE_SSL === "true"
      ? {
          rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false",
          ...(process.env.DATABASE_CA_CERT_PATH
            ? { ca: readFileSync(process.env.DATABASE_CA_CERT_PATH, "utf8") }
            : {}),
        }
      : false,
    max: 5,
    connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 30000,
    statement_timeout: 10000,
    query_timeout: 12000,
    application_name: applicationName,
  });
}

export const pool = process.env.ERIP_DB_DISABLE_DEFAULT_POOL === "true" ? null : createPool();

if (pool) {
  pool.on("error", (error) => {
    console.error("Unexpected PostgreSQL pool error:", error.message);
  });
}

export async function databaseReadiness() {
  if (!pool) return { status: "not_configured", postgis: null };
  try {
    const result = await pool.query(`
      SELECT PostGIS_Full_Version() AS postgis_version,
        to_regclass('public.aois') IS NOT NULL AS has_schema,
        COALESCE((SELECT rolsuper FROM pg_roles WHERE rolname = current_user), false) AS is_superuser
    `);
    if (process.env.NODE_ENV === "production" && result.rows[0].is_superuser) {
      return { status: "unsafe_database_role", postgis: result.rows[0].postgis_version };
    }
    if (!result.rows[0].has_schema) {
      return { status: "migration_required", postgis: result.rows[0].postgis_version };
    }
    const counts = await pool.query("SELECT (SELECT count(*) FROM aois) AS aoi_count, (SELECT count(*) FROM layers) AS layer_count");
    const { aoi_count: aoiCount, layer_count: layerCount } = counts.rows[0];
    return {
      status: Number(aoiCount) > 0 && Number(layerCount) > 0 ? "ready" : "seed_required",
      postgis: result.rows[0].postgis_version,
      aoi_count: Number(aoiCount),
      layer_count: Number(layerCount),
    };
  } catch (error) {
    return { status: "unavailable", postgis: null, error_code: error.code || "DATABASE_ERROR" };
  }
}

export async function loadPersistedLayers() {
  if (!pool) return null;
  const result = await pool.query(`
    SELECT l.metadata
    FROM layers l
    JOIN processing_runs r ON r.id = l.run_id
    WHERE r.status = 'succeeded'
      AND r.started_at = (
        SELECT max(r2.started_at) FROM processing_runs r2
        WHERE r2.aoi_id = r.aoi_id AND r2.status = 'succeeded'
      )
    ORDER BY l.id
  `);
  return result.rows.map((row) => row.metadata);
}
