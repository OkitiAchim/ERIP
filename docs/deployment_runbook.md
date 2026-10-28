# ERIP backend deployment and recovery runbook

The selected preview hosts are Netlify for the frontend and Render Free for the API and PostGIS database. Follow [the Netlify and Render deployment guide](netlify-render-deployment.md) for deployment and runtime asset transfer. Render Free is a preview configuration: its API sleeps when idle and its database expires after 30 days without managed backups.

## Runtime shape

- Node.js 22.20 or later runs `backend/server.mjs`.
- Render PostgreSQL 18 with PostGIS stores AOI, dataset, processing-run, layer metadata, and the small generated runtime asset package.
- Python runs `backend/location_profile.py`; install the root `requirements.txt` in the deployment environment.
- The API restores generated analysis files and the Akure South boundary into `/tmp/erip-runtime-data` from the `runtime_assets` table at startup. Render Free filesystem changes are temporary and may be lost when the service sleeps, restarts, or redeploys.
- Put the API behind a TLS reverse proxy or a host platform that terminates TLS. Keep the API's security group/firewall limited to that proxy.

## Secrets and roles

- Render injects the managed `erip_api` database credential as `ERIP_DB_ADMIN_URL` for startup migrations, PostGIS setup, metadata synchronization, and runtime asset bootstrap. Render's credential is not a PostgreSQL superuser, but it owns the ERIP database objects and is also used by the API in this free preview.
- A durable production deployment should use separate migration and runtime credentials, with the API role restricted to metadata reads and the token-protected runtime asset table. Do not commit `.env`, print connection strings in logs, or put secrets into command-line arguments.
- Set `DATABASE_SSL=true`. Render's internal database TLS uses a self-signed certificate, so the Render service config uses `DATABASE_SSL_REJECT_UNAUTHORIZED=false` while keeping the connection encrypted on Render's private network. For other providers, keep certificate verification enabled or configure their CA certificate.
- The local helper `npm run db:provision-api-role` creates a random local `erip_api` password and writes it only to the ignored `backend/.env`; never run that local helper against a production database.

## Environment configuration

Use `backend/deploy/production.env.example` as a checklist, not as a secret file. Configure these values in the host:

- `NODE_ENV=production`
- `HOST=0.0.0.0` and the platform-provided `PORT`
- `CORS_ORIGINS` as comma-separated exact HTTPS frontend origins
- `DATABASE_URL`, `DATABASE_SSL=true`, and optional CA file path
- `ERIP_DATA_DIR` as the temporary runtime directory and `ERIP_PYTHON` as the deployment Python executable
- `PROFILE_MAX_CONCURRENCY` within 1–32
- `ERIP_ASSISTANT_CHAT_COMPLETIONS_URL`, `ERIP_ASSISTANT_MODEL`, and `ERIP_ASSISTANT_API_KEY` for the selected Cloudflare Workers AI Free pilot. Use the account-specific `/ai/v1/chat/completions` URL, a Free-eligible model, and an API token limited to Account > Workers AI > Read. Keep the token in Render and never in Netlify/Vite variables; `ERIP_ASSISTANT_REQUESTS_PER_10_MIN` defaults to 5 per API process.

Production validates the database, TLS, data-directory, and exact HTTPS CORS configuration at startup. `/api/health/live` is process liveness; `/api/health` is readiness and stays non-ready until PostGIS, metadata, and runtime assets are installed. The Render health check uses liveness so the one-time runtime upload can run before readiness. The API emits JSON request logs with request ID, method, path (no query parameters), status, and duration. Configure the platform to restart on failure and retain logs outside the process.

## Durable-host deployment sequence (future production configuration)

1. Clone the ERIP repository and confirm Git credentials/remote access outside the server process.
2. Install Node.js 22.20+, Python 3, GDAL prerequisites required by Rasterio, and PostgreSQL client tools. Run `npm ci` in `backend`; install the root Python requirements in a virtual environment.
3. Provision PostgreSQL/PostGIS and an empty ERIP database. Install the required PostGIS extension as an administrator.
4. Copy the runtime asset directories into the persistent data volume and set `ERIP_DATA_DIR`. This is for a future durable host; the current Render Free setup stores the runtime package in its database. Keep raw source datasets in a separate archival tier; the runtime backup below does not include them.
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

The API reads temporary raster files restored from `runtime_assets`. `VITE_MAPTILER_API_KEY` is embedded in browser-delivered assets at build time; treat it as a public, domain-restricted key, not a secret. Configure allowed referrers/domains, permitted APIs, and quota limits with the map provider.

## Assistant provider release gate

The selected provider is Cloudflare Workers AI on its Free plan. It has a 10,000 Neuron daily free allocation, resets at 00:00 UTC, and stops serving requests after the free allocation is exhausted unless the account is moved to a paid plan. Some models are paid-only; the pilot model is `@cf/zai-org/glm-4.7-flash`, currently documented as Free-eligible. Cloudflare documents standard inference as zero-retention after processing and says it does not use Workers AI customer content to train models; avoid enabling provider-side logging/storage without reviewing its separate retention behavior. The selected model is supplied by a third party, so review its license as well.

Create a Cloudflare API token limited to Account > Workers AI > Read and copy the account ID. Configure `ERIP_ASSISTANT_CHAT_COMPLETIONS_URL=https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/v1/chat/completions`, `ERIP_ASSISTANT_MODEL=@cf/zai-org/glm-4.7-flash`, and `ERIP_ASSISTANT_API_KEY` in the existing `erip-api` service's Render Environment page. The repository's `render.yaml` records these keys with `sync: false`; Render only prompts for those values when first creating a Blueprint, so for this existing service add them manually. Set `ERIP_ASSISTANT_REQUESTS_PER_10_MIN=5` for the Free pilot. Never add the token to Netlify or a `VITE_*` variable. Then set/confirm `VITE_ERIP_API_URL` in Netlify and the exact site origin in Render `CORS_ORIGINS`, deploy both services, and verify an in-scope reply, an out-of-scope refusal, source references, a clicked map profile, and the screening caveats on the live site. Do not declare completion until a real authenticated Cloudflare call and the deployed live response both succeed.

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

- Render Free's API sleeps after 15 idle minutes; Free Postgres has no managed backups and expires after 30 days. Set the exact Netlify origin in `CORS_ORIGINS`, restrict the MapTiler key to the deployed domain, remove the bootstrap token after the first successful asset transfer, and export the database before its expiry if data must be retained.
- Production authentication/access policy, rate controls at the edge, resource sizing, cost limits, backup retention, restore cadence, and independent recovery evidence need acceptance review.
- Confirm the hosting platform serves the frontend's SPA fallback for direct route loads and serves fingerprinted build assets with appropriate caching. Restrict the browser-visible map key to production and approved development origins.
- The layer methods are relative, unvalidated screening; point profiles are not flood probability, depth, extent, forecast, or warnings.
- Local frontend and backend integration is implemented in this repository. Confirm the live frontend/API release and their environment settings against this runbook before the next production release.
- Confirm a clean-checkout build, API readiness, and asset restoration in the preview environment. Do not call the free preview production-ready until its persistence, backups, and availability limitations are addressed.
