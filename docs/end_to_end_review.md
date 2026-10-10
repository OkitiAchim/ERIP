# ERIP MVP end-to-end review — 9 October 2026

## Result

Local MVP wiring passes the checks below. The flood susceptibility method remains unvalidated, the selected heat source has not been acquired, and pollution remains an explicit data gap. No geospatial prediction accuracy is claimed.

## Acceptance review

| Check | Result | Evidence / note |
|---|---|---|
| Build | Pass with advisory | `npm run build`; Vite warns the main JS chunk exceeds 500 kB (about 1.36 MB, 385 kB gzip). |
| API catalog readiness | Pass | `/api/health` reports ready and catalog available. |
| Layer catalog | Pass | Seven available map layers; rainfall context is cataloged separately. |
| Vector inventory | Pass | Boundary and OSM source inventory is exposed; OSM roads/infrastructure are not rendered. |
| Boundary | Pass | Akure South GeoJSON endpoint responds. |
| Preview access | Pass | Raster preview endpoint responds as PNG. |
| Point profile inside AOI | Pass | Returns sampled raster values and evidence. This is a grid-cell sample, not a building-specific assessment. |
| Point profile outside AOI | Pass | Returns not-found/outside-coverage response. |
| Frontend route and API proxy | Pass | `/` and proxied `/api/health` and `/api/layers` return HTTP 200 locally. The Vite proxy target is configurable by `ERIP_API_PROXY_TARGET` and defaults to the DB-backed API on port 8791. |
| Geographic scope | Pass with limit | Map/profile are constrained to Akure South; no Akure North coverage is claimed. |
| Accessibility/browser behavior | Partial | `npm run lint` passes; a full screen-reader, keyboard, responsive-device, and browser matrix review remains backlog. |
| Heat/pollution | Pass as explicit gaps | Landsat LST source selected but not ingested; no local measured pollution observations. |
| PostGIS persistence | Pass locally | PostgreSQL 18/PostGIS 3.6.2 stores AOI and seven layer records; the API readiness endpoint reports the database and assets ready. |

## Known issue

The current MapLibre map depends on the local MapTiler key. If it is missing or invalid, the app displays a configuration/map error while the catalog and API can still work. Never include the key in screenshots or handoff artifacts.

## Decision

The software is locally integrated and passes the current acceptance checks; hosting and full accessibility/recovery acceptance remain open. It is not ready for operational risk decisions. Keep the “unvalidated screening” label visible until independent dated flood observations support calibration and evaluation.
