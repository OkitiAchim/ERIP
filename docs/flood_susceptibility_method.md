# Akure South flood-susceptibility method and evidence table

**Method version:** 0.1 — screening design, not a calibrated forecast  
**Study area:** Akure South LGA  
**Decision status:** Baseline layers have been generated and served locally; the susceptibility index remains unvalidated.

## Purpose and interpretation

Produce a transparent, relative **flood-susceptibility screening layer** for Akure South from terrain, drainage concentration, and a limited urban-runoff proxy. The result describes where the available landscape data suggest greater relative susceptibility. It is not flood probability, depth, extent, timing, or a warning.

Keep four concepts distinct in the product:

1. **Susceptibility (H):** terrain and drainage conditions that can favor water concentration or ponding.
2. **Rainfall context (R):** historical monthly rainfall at the coarser native grid.
3. **Exposure (E):** population and mapped buildings that may be present in susceptible places.
4. **Screening priority:** a cross-tabulation of susceptibility and exposure, with rainfall context visible separately. Do not collapse these into a validated “risk score.”

## Evidence table

| Evidence | Current source and observed scale | Use in this method | Transformation / contribution | Weight in H | Limits and QA notes |
|---|---|---|---|---:|---|
| Drainage concentration | HydroSHEDS v1 flow accumulation, 3 arc-second, EPSG:4326, `uint32`, values count upstream cells; approximately 90 m. Full `N00E000` tile retained. Within the AOI, valid values range 1–5,774; median 2, 90th percentile 30, 95th percentile 121, 99th percentile about 1,474. | Main proxy for convergent drainage and concentrated flow paths. | On the projected 100 m analysis grid, sample the source with nearest-neighbor; apply `log1p`, then empirical percentile rank within Akure South. Higher rank means more accumulated upstream cells. | **0.45** | Accumulation is a drainage proxy, not discharge or channel capacity. HydroSHEDS is regional-scale and may not resolve culverts, drains, road embankments, or local channels. Values are counts, not area or flow volume. |
| Slope derived from elevation | SRTMGL1-derived Akure South elevation clip, EPSG:4326, 1 arc-second / about 30 m, `int16`, meters; valid elevations range 247–540 m. The raw `N07E005` 1 arc-second HGT tile is retained. | Low gradients can favor ponding and slower surface drainage. Elevation is also retained as supporting context, not independently treated as a direct flood-depth estimate. | Derive slope in degrees from the **full raw tile or a buffered DEM**, in EPSG:32631, before clipping at the LGA edge. Aggregate to the 100 m grid. Use inverse empirical percentile rank: lower slope receives higher susceptibility. | **0.35** | Do not derive slope from the already clipped DEM at its edge; that creates edge artifacts. SRTM elevations have vertical and surface-model uncertainty. |
| Land cover / built-up fraction | ESA WorldCover 2021 v200, 10 m, EPSG:4326, `uint8`. Valid codes in the AOI: 10, 20, 30, 40, 50, 60, 90. | Limited urban-runoff proxy. Built-up surface can increase runoff pressure; it does not establish that a cell floods. | Aggregate the fraction of class 50 (built-up) into each 100 m cell using area-weighted class fractions. Use that fraction directly in [0,1]. Preserve full class proportions as supporting outputs; do not relabel this as measured imperviousness. | **0.20** | 2021 snapshot; class 50 is not a direct impervious-surface measurement. Class 90 occurs in only a small number of AOI pixels and is not sufficient to map wetlands reliably by itself. |
| Rainfall context | CHIRPS v3 monthly, 0.05° (about 5 km), January 1991–December 2020; 360 complete monthly rasters. | Independent historical climate context and seasonal summary. Show the monthly climatology / annual totals at the source grid. | Keep at native 0.05° support. Do not downscale or interpolate to imply local rainfall differences. Display alongside H; do not add it to H in this release. | **0.00 in H**; separate context | Monthly totals cannot describe storm intensity, sub-hourly bursts, or a specific flood event. CHIRPS v3 is a 0.05° time series and includes monthly products; its scale is much coarser than the terrain layers. |
| Population exposure | WorldPop Nigeria 2020 population-count raster, nominal 100 m, EPSG:4326, `float32`; valid AOI values 0–162.68 per source cell. | Describe population potentially present in susceptible locations; never use population to raise the physical susceptibility score. | Reproject/allocate counts to the 100 m grid by area overlap, preserving the count total as far as grid/AOI geometry allows. Keep count and density as separate named measures. | Not part of H | 2020 modeled estimate, not current census. Boundary-edge cells need fractional-area treatment to avoid dropping or overcounting residents. |
| Building exposure | Existing Akure South OSM building-footprint GeoJSON; extract date/provider not recorded. | Map mapped structures in susceptible places; never use building count to raise H. | Stream the GeoJSON and count footprint polygons touching each 100 m cell (`all_touched`). A footprint crossing cells contributes to each touched cell; this is a cell exposure indicator, not a unique-building total. | Not part of H | OSM completeness and capture date are unknown; unmapped buildings do not mean no exposure. Respect ODbL attribution/share-alike terms. |
| Flow direction | HydroSHEDS v1 D8 direction, 3 arc-second, EPSG:4326, `uint8`; values in AOI are the eight directional codes 1–128. | Supporting drainage-network interpretation and consistency checks for accumulation. | Keep full tile. Use native direction encoding only with an ESRI D8-aware tool; never bilinear-resample direction codes. | **0.00 in H**; supporting evidence | Direction codes are categorical. Full-tile upstream context must remain available outside Akure South. |

## Initial susceptibility calculation

Use an **EPSG:32631, 100 m grid** for metric terrain operations and a common local analysis grid. This approximately matches the coarsest local terrain/drainage inputs; it is not a claim that all source information has 100 m accuracy. Preserve each source’s native product separately.

For valid AOI cells, define:

- `A = percentile_rank(log1p(flow_accumulation))`
- `S = 1 - percentile_rank(slope_degrees)`
- `B = fraction_of_cell_covered_by_WorldCover_class_50`
- `H = 0.45*A + 0.35*S + 0.20*B`

`H` ranges from 0 to 1 and is a **relative index**, not a probability. Rank transforms limit domination by the highly skewed accumulation counts and avoid pretending that an uncalibrated physical cutoff is known. Apply AOI masks after regridding; use nearest-neighbor for categorical/directional inputs, continuous interpolation for slope/elevation, fractional aggregation for land cover, and area-weighted count allocation for population.

The weights are an explicit, provisional analyst choice based on the relative roles of drainage convergence, local gradient, and urban runoff proxy. They are not learned from Akure South flood observations and are not AHP-derived expert judgments. The baseline build varies each H weight by ±0.10 while renormalizing the total and records upper-tertile Jaccard overlap in `analysis_report.json`; this measures weight sensitivity, not predictive accuracy. Do not call the classes calibrated.

For display, retain continuous H and optionally derive relative tertiles (lower, middle, upper) within Akure South. State that the classes are relative to this LGA and can change if the AOI or source versions change.

## Rainfall and exposure reporting

- Summarize CHIRPS by calendar month across 1991–2020 (30 values per calendar month), plus annual totals. Keep the output on its native 0.05° grid and show its year range and scale in the legend/info panel. It is context, not event rainfall.
- Map WorldPop counts and OSM building-touch counts separately over H. Produce an exposure cross-tab (H class × population-exposure class, and H class × mapped-building class). Use the upper local quintile only as a transparent “higher relative exposure” highlight, not a safety threshold.
- A place with high H but low mapped exposure still has susceptibility; a place with high exposure but lower H remains populated. The app should preserve these separate readings.

## Validation and evidence requirements before interpreting results

1. Verify the AOI, raster CRS/grid alignment, NoData masks, and source versions in the preparation manifest.
2. Inspect flow-accumulation pathways against available OSM waterways and imagery; mark mismatches and do not silently tune the threshold to fit a preferred map.
3. Request dated, geolocated flood observations, surveyed flood extents/depths, or official incident records. Record source, date, location precision, and event. The current project inventory has no independent flood inventory for model validation.
4. If independent flood/no-flood observations become available, reserve a spatially independent validation set; report discrimination/calibration metrics and sampling limitations. Do not use the same reports both to choose weights and to claim validation.
5. Run the weight sensitivity described above and document changes to the upper susceptibility areas.
6. Keep model version, source versions, processing run, weights, and validation status with every published layer.

Until validation data are available, label the output **“relative flood-susceptibility screening (unvalidated)”**. Do not label it “flood risk forecast,” “inundation extent,” or an operational warning.

## Known gaps and next data decisions

- No dated flood-event inventory, observed water depth, local drainage-capacity survey, culvert inventory, or stormwater network has been confirmed in the current project files.
- Monthly CHIRPS cannot represent event-scale rainfall. A future event-based assessment needs suitable daily/sub-daily rainfall and observed flood evidence.
- The OSM building layer’s extraction date and provider must be recovered or the layer refreshed with a documented timestamp.
- The SRTM slope calculation must use the raw HGT tile/buffer, not the boundary-clipped elevation raster at the AOI edge.
- This method covers **Akure South only**. Akure North requires a confirmed boundary, complete source coverage, and a separately versioned AOI run before claiming city-wide coverage.

## Technical references

- HydroSHEDS flow-direction and flow-accumulation product descriptions and scale: [HydroSHEDS core products](https://www.hydrosheds.org/products/hydrosheds); [HydroSHEDS v1 technical documentation](https://data.hydrosheds.org/file/technical-documentation/HydroSHEDS_TechDoc_v1_4.pdf).
- CHIRPS v3 spatial and temporal products: [Climate Hazards Center CHIRPS v3](https://chc.ucsb.edu/data/chirps3).
- ESA WorldCover 2021 v200 class product, citation, and terms: [WorldCover data access](https://esa-worldcover.org/en/data-access).
- WorldPop data licensing/attribution: [WorldPop FAQ](https://www.worldpop.org/faq/).
- OSM data attribution and ODbL: [OpenStreetMap copyright and license](https://www.openstreetmap.org/copyright).


## Heat and pollution scope decision

See [heat_pollution_source_decisions.md](heat_pollution_source_decisions.md). Landsat Collection 2 Level-2 Surface Temperature is selected for future surface-heat mapping, but no scenes are acquired yet; pollution remains a gap because no local measured observations are available. CAMS EAC4 resolution is too coarse for LGA/neighborhood pollution attribution.

