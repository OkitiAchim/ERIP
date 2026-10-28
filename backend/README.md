# ERIP backend

The backend is a Node.js HTTP API. PostgreSQL/PostGIS stores AOI and layer metadata; generated raster assets, previews, the boundary GeoJSON, and point-profile sampling remain file-backed. The local API uses `backend/.env`; keep it ignored by Git and never share its credentials.

## Structure

- `server.mjs` — API routes, exact-origin CORS, request validation/logging, security headers, asset delivery, process shutdown, and point-profile calls.
- `db.mjs` — PostgreSQL pool, TLS settings, readiness checks, and database-backed layer metadata reads.
- `sync_catalog.mjs` — applies unapplied numbered migrations, then synchronizes the Akure South AOI, source records, processing run, and layer metadata.
- `migrations/` — versioned SQL schema changes; `erip_schema_migrations` records applied files.
- `scripts/provision-api-role.mjs` — one-time local helper that creates a random read-only `erip_api` role and updates the ignored local `.env`. Do not run it against production.
- `scripts/backup.ps1` and `scripts/restore.ps1` — database and generated-runtime-asset backup/recovery helpers.
- `deploy/` — production environment template, API role grants, and systemd process-manager example.
- `location_profile.py` — samples analysis rasters for an in-AOI map coordinate.
- `assistant/knowledge.mjs` and `assistant/chat.mjs` — retrieve answers from tracked ERIP documentation, the source register, and the runtime layer catalog; call a configured compatible language-model endpoint without giving it database or filesystem access.
- `.env.example` — safe local configuration template. `deploy/production.env.example` is a production checklist, not a secret file.

## Local operation

From PowerShell at the repository root:

```powershell
Set-Location .\backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
# Create erip_dev if needed, then set ERIP_MIGRATION_DATABASE_URL locally to an admin URL.
& 'C:\Program Files\PostgreSQL\18\bin\createdb.exe' -h 127.0.0.1 -U postgres erip_dev
npm ci
npm run check
npm run db:sync
npm run db:provision-api-role
npm start
```

`DATABASE_URL` is for the API runtime and should use the read-only `erip_api` role. `ERIP_MIGRATION_DATABASE_URL` is for the one-off migration/sync utility and has elevated privileges. `npm run db:provision-api-role` generates a random local password, updates the ignored `.env`, and does not print the secret. In production, inject the two connection strings separately through a secret manager; never pass credentials as command-line arguments.

Set `ERIP_DATA_DIR` in the ignored `.env` to the directory containing `boundaries/` and `processed/akure-south/analysis/`. The default is the monorepo's `data/` folder. Large raster data is intentionally kept out of Git.

The local configuration binds to `127.0.0.1:8791`. Production requires `NODE_ENV=production`, `DATABASE_SSL=true`, an explicit persistent `ERIP_DATA_DIR`, and comma-separated exact HTTPS origins in `CORS_ORIGINS`; the API binds to `0.0.0.0` by default in that mode and must sit behind a TLS reverse proxy or managed TLS endpoint. Configure the process manager with restart-on-failure. See [the deployment and recovery runbook](../docs/deployment_runbook.md).

## Endpoints

- `GET /api/health/live` — process liveness, without database checks.
- `GET /api/health` — readiness for catalog, raster assets, PostGIS, schema, AOI, and layer records.
- `GET /api/layers` and `GET /api/data-sources` — catalog metadata; layer records come from PostgreSQL when configured.
- `GET /api/vector-sources` — vector-source inventory.
- `GET /api/boundary` — Akure South boundary GeoJSON.
- `GET /api/layers/:id/image` — generated PNG layer preview.
- `GET /api/location-profile?lng=5.2&lat=7.25` — samples relative susceptibility and supporting raster evidence.
- `POST /api/assistant/chat` — accepts `{"message":"...","history":[{"role":"user|assistant","content":"..."}],"context":{"layerId":"...","location":{"lng":5.2,"lat":7.25}}}` and returns a grounded answer with source references. The browser may send the selected layer and map coordinates; the backend samples the approved raster profile itself and does not trust client-supplied raster values. Questions without matching evidence receive a fixed scope/data-gap response without a model call.

Location profiles are point samples on the analysis grid. They do not identify individual buildings or estimate flood depth, probability, inundation extent, forecasts, or warnings. Raster assets remain on disk; they are not PostGIS raster columns.

The assistant route accepts messages up to 1,200 characters and limits requests to 5 per running API process per ten-minute window by default (configurable up to 60). It permits at most two concurrent provider calls. The cap is process-local, so production-wide abuse/cost controls still require provider-side limits or shared rate limiting. The selected pilot provider is Cloudflare Workers AI Free, using `https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1/chat/completions` and the currently Free-eligible `@cf/zai-org/glm-4.7-flash` model. Provider URL, model, and key are backend settings: `ERIP_ASSISTANT_CHAT_COMPLETIONS_URL`, `ERIP_ASSISTANT_MODEL`, and `ERIP_ASSISTANT_API_KEY`. Use a Cloudflare API token with only Account > Workers AI > Read permission. Never put the key in a `VITE_*` variable. If those settings are absent, the endpoint returns `ASSISTANT_NOT_CONFIGURED` for questions that need model generation. The assistant does not open arbitrary raster files or execute SQL; map-cell evidence is sampled only through the existing location-profile service. Cloudflare's free allowance is 10,000 Neurons per day; exceeding it on the Free plan returns an error rather than continuing as a paid request. Monitor actual usage before widening the ERIP request cap.

See [the staged implementation and review](../docs/assistant-implementation-plan.md) for scope, acceptance criteria, and remaining work.
