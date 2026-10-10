# ERIP Data Inventory

## Study area and product scope

The current spatial analysis area is Akure South LGA, defined by `boundaries/akure-south-boundary.geojson`. Source datasets may cover wider regions; project analyses and reporting should use the Akure South boundary unless the study-area decision changes.

The ERIP MVP starter package defines an evidence-first environmental intelligence map. Its initial risk domains are flood susceptibility, urban heat exposure, and environmental pollution/exposure. Community reports are a later evidence layer, not a replacement for verified source data.

## Data categories

- `boundaries/`: Akure South boundary and Nigeria administrative boundary source.
- `population/`: 2020 population count source raster and Akure South clip.
- `osm/`: Akure South buildings, roads, infrastructure, and raw OSM response.
- `hydrography/N00E000/`: validated HydroSHEDS 3 arc-second flow direction and flow accumulation rasters for the correct tile. `N00E050` files elsewhere in `hydrography/` are retained for reference but do not cover Akure.
- `landcover/ESA_WorldCover_10m_2021_v200_N06E003_Map.tif`: ESA WorldCover 2021 v2.0.0, 10 m tile covering 3–6°E and 6–9°N; the Akure South boundary is within the tile.
- `rainfall/CHIRPS_v3_monthly_1991_2020/`: 360 monthly CHIRPS v3 GeoTIFFs for 1991-01 through 2020-12. The Africa-wide rasters cover Akure South. These are monthly rainfall inputs, not event-scale storm observations. Duplicate ZIP archives in Downloads were not copied.
- `topography/N07E005.SRTMGL1.hgt.zip`: raw SRTMGL1 1 arc-second elevation tile covering Akure South.
- `topography/akure-south-srtm-30m.tif`: Akure South SRTM-derived clipped raster.

## Handling notes

- Raw/source rasters are retained at their supplied resolution. Do not overwrite them with clipped or reprojected outputs.
- Keep processed outputs separate from source data when processing begins.
- Record source, version/date, CRS, units, NoData, license/attribution, and processing steps for each derived layer.
- `Downloads/srtm_38_11 (3).zip` was not copied: its bundled CIAT readme restricts commercial use/redistribution without written permission. Use the SRTMGL1 source above unless those terms are cleared.

## Source metadata register

source_register.json contains header-derived technical metadata for the GeoTIFFs (CRS, bounds, dimensions, resolution, data type, NoData, size, tags, and Akure South bounds coverage) plus source and license notes. It includes both N00E000 HydroSHEDS tiles, which cover Akure South, and the older N00E050 reference rasters, which do not. The register lists unresolved lineage/license details explicitly; confirm those before redistribution.


## Prepared Akure South outputs

`processed/akure-south/` contains the boundary-masked land cover, population, and elevation rasters plus 360 monthly CHIRPS rasters from 1991-01 through 2020-12. The pipeline manifest records source and output metadata; `qa_report.json` records the 363-output validation. HydroSHEDS flow direction and accumulation remain in their full N00E000 tile extent to retain upstream flow context. No source raster was changed. CHIRPS outputs retain their native 0.05-degree grid, approximately 5 km, so they provide historical monthly context rather than neighborhood-scale or storm-event rainfall.

Preparation QA confirmed source coverage of the Akure South AOI, exact application of the AOI and source NoData masks, pixel-value preservation inside the AOI, preserved CRS/native resolution/grid alignment, all 360 monthly rainfall files in sequence, and land-cover class preservation (codes 10, 20, 30, 40, 50, 60, and 90 are present). No preparation issues were found. See `processed/akure-south/qa_report.json`. This validates processing fidelity, not the accuracy of a future risk model.


## Baseline screening and API

`pipeline/build_akure_screening_layers.py` reads the processed inputs and the raw SRTM HGT inside its ZIP, then writes seven map layers and transparent previews under `processed/akure-south/analysis/`. The set includes relative susceptibility, slope, drainage concentration, built-up fraction, 2020 population exposure, OSM building-footprint touch counts, and mean annual CHIRPS context. `analysis_report.json` records weights, weight-sensitivity overlap, input caveats, and exposure summaries; `layer_catalog.json` supplies the API and map. The susceptibility surface is explicitly unvalidated.

The Node API is in `backend/`; PostgreSQL/PostGIS stores catalog metadata while raster data remains file-backed. The monorepo tracks this README and `source_register.json`, but excludes raster inputs and generated outputs. Point `ERIP_DATA_DIR` to the directory containing these data categories before running the pipeline or API. For setup and recovery steps, see `../docs/deployment_runbook.md`.
