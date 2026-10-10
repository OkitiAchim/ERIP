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

Location profiles are point samples on the analysis grid. They do not identify individual buildings or estimate flood depth, probability, inundation extent, forecasts, or warnings. Raster assets remain on disk; they are not PostGIS raster columns.
