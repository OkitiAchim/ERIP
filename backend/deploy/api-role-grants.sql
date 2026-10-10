-- Run while connected to the ERIP database as its administrator.
-- Set the erip_api password interactively with `\password erip_api` in psql.
DO $erip$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erip_api') THEN
    CREATE ROLE erip_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
END
$erip$;

SELECT format('GRANT CONNECT ON DATABASE %I TO erip_api', current_database()) \gexec
GRANT USAGE ON SCHEMA public TO erip_api;
GRANT SELECT ON TABLE public.aois, public.datasets, public.processing_runs, public.layers TO erip_api;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO erip_api;
