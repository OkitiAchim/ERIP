# ERIP Two-Week Delivery Plan

**Plan window:** Wednesday, 7 October 2026 through Wednesday, 21 October 2026  
**Study area:** Akure South LGA  
**Target:** An MVP that prepares the collected data, serves documented map layers, and presents explainable screening-level risk information. This is not a flood forecast or an operational emergency-warning system.

## Current position — 7 October

- [x] Confirm Akure South as the current analysis boundary.
- [x] Centralize boundary, population, OSM, topography, land cover, rainfall, and correct HydroSHEDS data under `data/`.
- [x] Validate the `N00E000` flow direction and accumulation raster bounds against Akure South.
- [x] Install Rasterio 1.4.3 in the project-local Python 3.12 environment; the local `.venv` imports Rasterio and GDAL.
- [x] Generate `data/source_register.json` with metadata for 368 GeoTIFFs, area coverage checks, product/license references, and explicit lineage gaps.
- [x] Confirm and inspect the active frontend at the monorepo root (`src/`).
- [x] Run the preparation pipeline and verify the manifest/output inventory. Completed early on 7 Oct; 363 outputs are present.
- [x] Complete raster QA for NoData masking, class/value preservation, AOI bounds, CRS/resolution, and rainfall date continuity. Completed early on 7 Oct; no issues found.
- [x] Define the flood-susceptibility method and factor/evidence table in `docs/flood_susceptibility_method.md`. Weights are provisional, exposure and rainfall remain separate, and validation gaps are documented.
- [x] Build baseline susceptibility, terrain, drainage, land-cover, population, rainfall-context, and OSM building-exposure layers; run weight sensitivity.
- [x] Add the PostGIS-backed API, connect the layer catalog, map toggles, and point profiles to the active frontend. Current database/API status is maintained in `docs/backend_hosting_schedule.md`.

## Delivery checkpoints

| Date | Work | Completion check |
|---|---|---|
| Wed 7 Oct | Inventory datasets, lock current AOI, centralize missing relevant Downloads data, and define processing contract. | `data/README.md` is current; source files are preserved; datasets are categorized. (Done) |
| Thu 8 Oct | Set up Python 3.12/Rasterio; inventory raster metadata and source/license references; inspect frontend integration points. Completed early on 7 Oct. | `.venv` imports Rasterio 1.4.3; `data/source_register.json` covers 368 GeoTIFFs and flags unresolved source lineage/license details; frontend root and integration points are documented. |
| Fri 9 Oct | Run `pipeline/prepare_akure_layers.py` for land cover, population, terrain, and 360 monthly rainfall rasters; retain whole HydroSHEDS tiles. Completed early on 7 Oct. | 363 prepared outputs and `manifest.json` exist; `qa_report.json` confirms all inputs/outputs, coverage, valid pixels, native CRS/resolution, and the complete 1991-01 to 2020-12 rainfall series. |
| Mon 12 Oct | Review raster outputs for NoData handling, class preservation, bounds, resolution, date gaps, and raster values. Completed early on 7 Oct. | `qa_report.json` records all checks by layer; all 363 outputs pass and no preparation defects were found. |
| Tue 13 Oct | Define flood-susceptibility method and evidence table; use elevation/slope, flow accumulation, land cover, rainfall, and exposed buildings/population as distinct factors. Completed early on 7 Oct. | `docs/flood_susceptibility_method.md` defines a provisional weighted susceptibility index, a separate rainfall context layer, separate population/building exposure, units, limits, and validation requirements. |
| Wed 14 Oct | Implement the baseline relative susceptibility index and supporting drainage/exposure layers using the documented method; derive slope from the buffered/raw SRTM tile. Completed early. | Seven map layers on a 100 m EPSG:32631 grid plus native-grid rainfall context; weights and unvalidated status are embedded in metadata; sensitivity and exposure summaries are recorded. |
| Thu 15 Oct | Implement backend data model and local service skeleton. Completed early. | `backend/migrations/` defines the versioned schema; API and PostgreSQL/PostGIS status is maintained in `docs/backend_hosting_schedule.md`. |
| Fri 16 Oct | Ingest prepared vectors/metadata and connect backend layer catalog to the frontend. Completed early. | Existing React/Vite/MapLibre frontend lists seven layers and source metadata, toggles image overlays, displays the boundary, and returns raster-based location profiles. OSM road/infrastructure sources are inventoried but not rendered. |
| Mon 19 Oct | Select heat/pollution source candidates; document evidence limits and data gaps. Completed early. | `docs/heat_pollution_source_decisions.md` records Landsat L2SP as selected but not acquired for surface temperature; pollution remains unavailable because there are no local measurements and CAMS EAC4 is too coarse for LGA/local claims. |
| Tue 20 Oct | End-to-end review: data refresh, API errors, map behavior, accessibility, and geographic QA. Completed early (accessibility review partial). | `docs/end_to_end_review.md` records API, map, profile, scope, gap, and build checks; full assistive-technology/device matrix remains backlog. |
| Wed 21 Oct | Package the MVP, source/methodology documentation, handoff notes, and next-phase backlog. Completed early. | `docs/handoff.md` contains startup instructions, implemented components, limitations, and ordered next steps. |

**Weekend buffer:** 10–11 and 17–18 October are available for long processing runs or schedule recovery; no new scope is planned there.

## Data-preparation pipeline

`pipeline/prepare_akure_layers.py` uses the canonical Akure South GeoJSON boundary and the `ERIP_DATA_DIR` data layout. It has completed the following preparation steps:

1. Validated the AOI geometry and required source coverage.
2. Recorded CRS, bounds, dimensions, resolution, data type, NoData, and file size.
3. Cropped land cover, population, SRTM, and all 360 monthly CHIRPS rasters while preserving source grids and values.
4. Preserved source files and wrote derivatives under `data/processed/akure-south/`.
5. Kept HydroSHEDS flow direction and accumulation rasters at full N00E000 tile extent.
6. Wrote a machine-readable manifest and QA report.

Project-local dependencies are listed in `requirements.txt`. The available app-bundled Python is 3.12; the Windows `py` launcher exposes only ArcGIS Python 2.7. Therefore the environment must be created/run through the bundled Python path until the machine has a normal Python 3.12 installation.

### Active frontend integration target

The active frontend is in the monorepo root, a React 19/Vite app using MapLibre GL, TanStack Query, React Router, and Tailwind/shadcn. The existing `/map` and `/data-sources` pages consume the local ERIP catalog API. The map supports seven raster overlays, the Akure South boundary, a legend, and click-based location profiles. DataSources presents layer metadata, methods, attributions, and known gaps. The Vite dev server proxies `/api` to the local Node service. The production build succeeds; Vite reports that the generated JavaScript chunk exceeds its 500 kB advisory threshold.

### Python environment status

The local `.venv` uses Python 3.12.14 with Rasterio 1.4.3 (GDAL 3.9.3). The `py -3.12` launcher may not be configured on Windows, so use the project venv executable for Python work. The preparation pipeline has generated 363 processed outputs and passed its QA report. The screening builder also completed and wrote the seven analysis layers and previews.

## Backend and data-management architecture

The current backend implementation and operational status are documented in `docs/backend_hosting_schedule.md` and `backend/README.md`. The API reads catalog metadata from PostgreSQL/PostGIS when configured; raster assets remain file-backed under `ERIP_DATA_DIR`.

- **Python ETL:** batch preprocessing and risk-layer generation. It writes GeoTIFF/GeoJSON outputs and a versioned manifest; the Node API does not process large rasters in request handlers.
- **PostgreSQL + PostGIS:** store Akure South geometry, OSM vectors, source/layer metadata, processing runs, risk assessments, and links from assessments to evidence layers.
- **Raster storage:** store large rasters as files/Cloud Optimized GeoTIFFs in managed local storage for the MVP, with object storage as the deployment target. Keep metadata and asset URLs in Postgres instead of putting whole raster files in database byte fields.
- **Node API:** expose versioned endpoints for layer catalog, data-source/methodology details, location profile, and risk evidence. Add spatial queries through PostGIS.
- **Map frontend:** React/Vite consumes layer catalog and location-profile APIs. A raster tile endpoint/service supplies raster display; vector features come through PostGIS-backed endpoints.
- **Provenance:** every displayed layer records source, version/date, native scale, CRS, units, NoData, license/attribution, preparation run, and limitations.
- **Local deployment:** use environment variables and a repeatable container setup for PostGIS and API; keep credentials out of source control.

## Scope limits and decisions

- Current AOI remains Akure South. A wider Akure North/South metro boundary is a separate scope change.
- Population is 2020; WorldCover is 2021; CHIRPS is monthly 1991–2020; OSM is a different capture date. Risk outputs must display their temporal basis.
- Monthly, approximately 5 km CHIRPS supports historical rainfall context, not individual storm events.
- Landsat Collection 2 L2SP is the selected future land-surface-temperature source, but no scenes are ingested. Pollution remains a data gap because no local measurements are present; CAMS EAC4 is too coarse for LGA-scale attribution. The app labels both states explicitly.
- The app starter’s written framework specifies three initial domains: flood susceptibility, urban heat exposure, and pollution/exposure. MVP completion means each domain is either evidence-backed or transparently marked as a data gap.








## Hosting readiness follow-on

The original MVP checkpoints are complete. Hosting/backend work and the authoritative current gate status are tracked in [docs/backend_hosting_schedule.md](docs/backend_hosting_schedule.md). Production hosting and deployment acceptance remain separate follow-on work; consult that schedule before treating any deployment gate as complete.

