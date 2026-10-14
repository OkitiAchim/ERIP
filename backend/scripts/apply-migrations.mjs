import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Pool } = pg;
const backendDir = resolve(fileURLToPath(new URL("..", import.meta.url)));
const migrationDir = resolve(backendDir, "migrations");
const databaseUrl = process.env.ERIP_MIGRATION_DATABASE_URL || process.env.DATABASE_URL;

if (!databaseUrl) throw new Error("A migration DATABASE_URL is required.");

const pool = new Pool({
  connectionString: databaseUrl,
  ssl: process.env.DATABASE_SSL === "true"
    ? { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false" }
    : false,
  connectionTimeoutMillis: 5000,
  application_name: "erip-schema-migration",
});

try {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS erip_schema_migrations (
        version text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const migrations = (await readdir(migrationDir))
      .filter((name) => /^\d+_[a-z0-9_-]+\.sql$/i.test(name))
      .sort();
    if (migrations.length === 0) throw new Error("No versioned SQL migrations were found.");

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
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
