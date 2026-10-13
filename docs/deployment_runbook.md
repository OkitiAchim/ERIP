# ERIP backend deployment and recovery runbook

This is a provider-neutral deployment baseline. A hosting provider, domain, TLS endpoint, monitoring destination, and production secret store have not been selected. Do not publish the API until those decisions and the hosting acceptance checklist are complete.

## Runtime shape

- Node.js 22.20 or later runs `backend/server.mjs`.
- PostgreSQL 18 with PostGIS 3.6 or a compatible supported version stores AOI, dataset, processing-run, and layer metadata.
- Python runs `backend/location_profile.py`; install the root `requirements.txt` in the deployment environment.
- Persist and mount `data/processed/akure-south/analysis` and `data/boundaries` at the `ERIP_DATA_DIR` location. The API reads these files; the database does not contain the rasters.
- Put the API behind a TLS reverse proxy or a host platform that terminates TLS. Keep the API's security group/firewall limited to that proxy.

## Secrets and roles

- Inject `DATABASE_URL` for the API as a least-privileged `erip_api` role. It needs `CONNECT`, schema `USAGE`, and `SELECT` on `aois`, `datasets`, `processing_runs`, and `layers`. It must not be a PostgreSQL superuser.
- Inject `ERIP_MIGRATION_DATABASE_URL` only into the one-off migration/sync job. It needs privileges to create PostGIS and update ERIP metadata. Do not give this credential to the long-running API process.
- Store both credentials in the host's secret manager. Do not commit `.env`, print connection strings in logs, or put secrets into command-line arguments.
- Set `DATABASE_SSL=true`; optionally set `DATABASE_CA_CERT_PATH` when the managed database supplies a CA certificate. The driver verifies the TLS certificate.
- The local helper `npm run db:provision-api-role` creates a random local `erip_api` password and writes it only to the ignored `backend/.env`; never run that local helper against a production database.

## Environment configuration

Use `backend/deploy/production.env.example` as a checklist, not as a secret file. Configure these values in the host:

- `NODE_ENV=production`
- `HOST=0.0.0.0` and the platform-provided `PORT`
- `CORS_ORIGINS` as comma-separated exact HTTPS frontend origins
- `DATABASE_URL`, `DATABASE_SSL=true`, and optional CA file path
- `ERIP_DATA_DIR` as the mounted data volume and `ERIP_PYTHON` as the deployment Python executable
- `PROFILE_MAX_CONCURRENCY` within 1–32

Production startup fails closed if the database, PostGIS, migration/seed, assets, TLS database setting, or exact HTTPS CORS configuration is not ready. `/api/health/live` is process liveness; `/api/health` is readiness. The API emits JSON request logs with request ID, method, path (no query parameters), status, and duration. Configure the platform to restart on failure and retain logs outside the process.

## Clean-checkout deployment sequence

1. Clone the ERIP repository and confirm Git credentials/remote access outside the server process.
2. Install Node.js 22.20+, Python 3, GDAL prerequisites required by Rasterio, and PostgreSQL client tools. Run `npm ci` in `backend`; install the root Python requirements in a virtual environment.
3. Provision PostgreSQL/PostGIS and an empty ERIP database. Install the required PostGIS extension as an administrator.
4. Copy the runtime asset directories into the persistent data volume and set `ERIP_DATA_DIR`. Keep raw source datasets in a separate archival tier; the runtime backup below does not include them.
5. Inject the temporary migration URL and run `npm run db:sync` in a one-off migration job. This applies unapplied numbered SQL migrations and synchronizes the AOI and catalog metadata.
6. Create or verify the read-only `erip_api` role and its table grants. Inject only its `DATABASE_URL` into the API service.
7. Start the API with the process manager. On a Linux/systemd host, adapt `backend/deploy/erip-api.service.example`; on a managed platform, use its equivalent restart policy and secret/environment settings.
8. Require `/api/health/live` and `/api/health` checks to pass before routing traffic. Keep production frontend configuration separate until hosting item 5 is accepted.

## Local frontend integration

The frontend and backend live in this repository. Copy `.env.example` to `.env` for local frontend settings. Start PostgreSQL, then start the backend API from `backend` using its configured `.env` and `npm start`. In a second PowerShell terminal at the repository root, run:

```powershell
npm ci
$env:ERIP_API_PROXY_TARGET = 'http://127.0.0.1:8791'
npm run dev -- --host 127.0.0.1
```

Vite proxies `/api` to `ERIP_API_PROXY_TARGET`, which defaults to `http://127.0.0.1:8791`. The frontend's `VITE_ERIP_API_URL` is empty for same-origin API paths and should only be set to the deployed API origin when the production frontend is hosted on a different origin. In that case, configure that exact HTTPS origin in the backend's `CORS_ORIGINS` and manage any map-provider key through the hosting platform's frontend environment/secrets configuration.

The API reads rasters from the mounted volume. Restoring the PostgreSQL dump without restoring the corresponding runtime asset archive leaves the API unready. `VITE_MAPTILER_API_KEY` is embedded in browser-delivered assets at build time; treat it as a public, domain-restricted key, not a secret. Configure allowed referrers/domains, permitted APIs, and quota limits with the map provider.

## Backup

From PowerShell at the repository root, run:

```powershell
.\backend\scripts\backup.ps1
```

The script writes a custom-format PostgreSQL dump, a compressed archive of generated analysis assets and boundary files, and a manifest into the Git-ignored `backups/` directory. It validates the dump archive with `pg_restore --list` before reporting success. It uses the migration/admin URL from `backend/.env` when present, otherwise `DATABASE_URL`; credentials are passed through temporary libpq environment variables and cleared afterward. Copy completed backups to an encrypted off-host location under a retention policy. Raw downloaded inputs are not included; preserve them separately if pipeline rebuilds are required.

## Local deployment readiness snapshot (13 October 2026)

- Frontend production build succeeds and `npm run lint` passes. Backend `npm run check` passes.
- Local frontend and its `/api` proxy return HTTP 200. API readiness reports PostgreSQL/PostGIS ready, one AOI, seven layers, and all required runtime assets present.
- Page-level code splitting reduced the initial JavaScript bundle to about 414 kB (137 kB gzip). The interactive map chunk remains about 1.05 MB (287 kB gzip) and triggers Vite's 500 kB advisory.
- These checks establish local build and integration readiness only. They do not verify the live hosting environment, production database/asset restore, access controls, monitoring, or backup recovery.

## Restore

Restore first into an empty, isolated validation database. Create the target database before running `pg_restore`:

```powershell
& 'C:\Program Files\PostgreSQL\18\bin\createdb.exe' -h 127.0.0.1 -U postgres erip_restore_test
.\backend\scripts\restore.ps1 -DatabaseArchive .\backups\erip-YYYYMMDD-HHMMSS.dump -TargetDatabase erip_restore_test -ProceedWithRestore
```

The script requires typing the exact target database name. It refuses the PostgreSQL system databases. Restoring the generated files is a separate explicit option and requires a second typed confirmation:

```powershell
.\backend\scripts\restore.ps1 -DatabaseArchive .\backups\erip-YYYYMMDD-HHMMSS.dump -TargetDatabase erip_restore_test -RuntimeAssetsArchive .\backups\erip-assets-YYYYMMDD-HHMMSS.zip -RestoreRuntimeAssets -ProceedWithRestore
```

The asset restore overwrites generated analysis and boundary files in the selected project root. After validation, point a test API instance at the restored database and data directory; require both readiness endpoints to pass. Do not point a validation restore at the live production database.

## Current limitations and launch gates

- The hosting provider, domain, TLS termination, persistent-volume product, monitoring, and production secret manager remain undecided.
- Production authentication/access policy, rate controls at the edge, resource sizing, cost limits, backup retention, restore cadence, and independent recovery evidence need acceptance review.
- Confirm the hosting platform serves the frontend's SPA fallback for direct route loads and serves fingerprinted build assets with appropriate caching. Restrict the browser-visible map key to production and approved development origins.
- The layer methods are relative, unvalidated screening; point profiles are not flood probability, depth, extent, forecast, or warnings.
- Local frontend and backend integration is implemented in this repository. Confirm the live frontend/API release and their environment settings against this runbook before the next production release.
- Confirm a clean-checkout build, production API readiness, and persistent asset/database restoration in the selected hosting environment before calling deployment ready.
