import { randomBytes } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Pool } = pg;
const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = resolve(backendDir, ".env");
const envContents = await readFile(envPath, "utf8");
const entries = new Map(
  envContents.split(/\r?\n/)
    .filter((line) => line && !line.trimStart().startsWith("#") && line.includes("="))
    .map((line) => {
      const index = line.indexOf("=");
      return [line.slice(0, index).trim(), line.slice(index + 1).trim().replace(/^(["'])(.*)\1$/, "$2")];
    }),
);

const adminUrl = process.env.ERIP_MIGRATION_DATABASE_URL || entries.get("ERIP_MIGRATION_DATABASE_URL") || process.env.DATABASE_URL || entries.get("DATABASE_URL");
if (!adminUrl) throw new Error("Configure a migration administrator URL in backend/.env first.");
const adminConnection = new URL(adminUrl);
if (!['postgres:', 'postgresql:'].includes(adminConnection.protocol)) throw new Error("Migration URL must use PostgreSQL.");
if (adminConnection.username === "erip_api") throw new Error("Use an administrator connection for this one-time role provisioning.");

const apiPassword = randomBytes(36).toString("base64url");
const pool = new Pool({
  connectionString: adminUrl,
  ssl: entries.get("DATABASE_SSL") === "true" ? { rejectUnauthorized: true } : false,
  connectionTimeoutMillis: 5000,
  application_name: "erip-api-role-setup",
});

try {
  const identity = await pool.query("SELECT current_database() AS database_name, current_user AS role_name, rolsuper FROM pg_roles WHERE rolname = current_user");
  if (!identity.rows[0]?.rolsuper) throw new Error("The migration connection must be a PostgreSQL administrator for initial role provisioning.");
  const databaseName = identity.rows[0].database_name;
  const literalPassword = `'${apiPassword}'`;

  await pool.query(`
    DO $erip$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erip_api') THEN
        CREATE ROLE erip_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
      END IF;
    END
    $erip$
  `);
  await pool.query(`ALTER ROLE erip_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD ${literalPassword}`);
  await pool.query(`GRANT CONNECT ON DATABASE ${pg.escapeIdentifier(databaseName)} TO erip_api`);
  await pool.query("GRANT USAGE ON SCHEMA public TO erip_api");
  await pool.query("GRANT SELECT ON TABLE public.aois, public.datasets, public.processing_runs, public.layers TO erip_api");
  await pool.query("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO erip_api");

  const apiConnection = new URL(adminUrl);
  apiConnection.username = "erip_api";
  apiConnection.password = apiPassword;
  const lines = envContents.split(/\r?\n/);
  function setLine(name, value) {
    const prefix = `${name}=`;
    const index = lines.findIndex((line) => line.startsWith(prefix));
    const line = `${prefix}${value}`;
    if (index >= 0) lines[index] = line;
    else lines.push(line);
  }
  setLine("DATABASE_URL", apiConnection.toString());
  setLine("ERIP_MIGRATION_DATABASE_URL", adminUrl);
  const temporaryPath = resolve(backendDir, `.env.${process.pid}.tmp`);
  await writeFile(temporaryPath, `${lines.filter((line, index) => line || index < lines.length - 1).join("\n").replace(/\n*$/, "\n")}`, { encoding: "utf8", flag: "wx" });
  await rename(temporaryPath, envPath);
  console.log(`Provisioned restricted role erip_api for database ${databaseName}; DATABASE_URL now uses that role. Secret was written only to the Git-ignored backend/.env.`);
} finally {
  await pool.end();
}
