# ERIP project handoff

## Canonical source layout

The GitHub-linked `erip-mvp` checkout is the ERIP monorepo. Keep the existing React/Vite app at the repository root to preserve its initial commit. The Node.js API lives in `backend/`, geospatial acquisition/preparation scripts in `pipeline/`, shared Python dependencies in `requirements.txt`, tracked source metadata in `data/`, and project/runbook documentation in `docs/`.

The previous data/environment workspace is retained locally. Its large raster inputs, processed rasters, PostgreSQL local configuration, virtual environment, and backups were not copied into the GitHub checkout. Point `ERIP_DATA_DIR` at that local data directory or a mounted deployment volume. Never commit local `.env` files or raster archives.

## Current study scope

- Study area: Akure South LGA only. Akure North is not included.
- Seven 100 m EPSG:32631 layers and a separate historical CHIRPS rainfall context layer are cataloged.
- The susceptibility score is a relative, provisional, unvalidated index. It is not flood probability, depth, extent, forecast, or warning.
- Landsat surface temperature is a selected future source but has not been ingested. Local measured pollution observations are unavailable.
- OSM building extract provider/date and boundary source licensing still need verification.

## Local development

1. Configure PostgreSQL/PostGIS. Create `backend/.env` from `.env.example`, then set local database URLs and `ERIP_DATA_DIR`.
2. From `backend/`, run `npm ci`, `npm run db:sync`, and `npm start`.
3. From the repository root, run `npm ci` and `npm run dev`. Vite proxies `/api` to port 8791 by default.
4. For geospatial scripts, activate the Python virtual environment, install `requirements.txt`, set `ERIP_DATA_DIR`, then run a script under `pipeline/`.

## Local verification snapshot

- PostgreSQL 18/PostGIS and the DB-backed API were running in the prior local check; readiness reported one AOI and seven layers.
- Frontend lint and production build pass; the JavaScript chunk is above Vite's 500 kB advisory.
- The private GitHub-linked frontend checkout has an initial commit. Backend/pipeline/doc files added to this monorepo are pending the next commit.
- Production hosting, domain/TLS, access policy, external monitoring, off-host backup/restore evidence, and accessibility acceptance remain open.

See [the deployment runbook](deployment_runbook.md), [hosting schedule](backend_hosting_schedule.md), and [data notes](../data/README.md).
