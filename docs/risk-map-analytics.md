# Risk Map controls and dataset analytics

Risk Map uses the full content width beside the application navigation. Layers,
Legend and Map Settings expand from the toolbar directly below the Risk Map
heading. Only one panel opens at a time; Escape returns focus to its
button. Panels close on outside clicks and when keyboard focus leaves the tools.
The map container has square corners and no permanent layer sidebar.
Map tool panels have rounded, clipped edges and slim dark scrollbars. The layer
list keeps data-gap information behind a keyboard-accessible info icon after
the last layer; click or press Enter/Space to expand it.

The Analytics navigation entry opens `/analytics`. Its dataset selector covers
the available catalog layers. It offers a cell-value histogram and accessible
data table, median, 95th percentile, valid-cell coverage, source metadata and
dataset-specific interpretation. Additional charts compare relative screening
classes by cell share or WorldPop 2020 population share, and show catalog model
weights and sensitivity. A layer link opens that dataset on the map.

## Data contract

`GET /api/analytics` reads the same processed rasters and boundary as the map
through `backend/analytics.py`. The API shares concurrent calculations and
caches successful responses for five minutes. It uses the existing
`ERIP_DATA_DIR`, `ERIP_PYTHON`, GDAL and PROJ configuration; no new package or
runtime asset is needed. Deploy the updated backend together with the frontend
to enable this endpoint on a hosted instance.

- Include only finite, non-NoData values in cells centered within the boundary.
  Keep valid zeros. Return unavailable status for missing or unreadable layers.
- Use twelve equal-width histogram bins and show percentages of valid cells.
  Bins include their lower bound and exclude their upper bound, except the last
  bin which includes both. These are cell counts, not area-weighted estimates.
- Preserve each raster's resolution. In particular, CHIRPS remains native
  approximately 5 km cells, not 100 m rainfall or a time series.
- Define coverage using raster cells centered in the study boundary, not the
  rectangular raster extent. Raster coverage does not prove source completeness.
- Use catalog tertile thresholds with the same inclusive boundaries as the
  location-profile API. Compare population only where the population and
  susceptibility grids align and both contain valid values. Show that common
  coverage explicitly. Do not fill missing population with zero.
- Do not sum building-cell touches as a count of unique buildings. Do not infer
  floods, storm forecasts, causal effects, current population or trends from
  these static screening layers. Show source dates separately from computation
  time.

## Verification

Run the production frontend build and `node --check backend/server.mjs`. Run
numerical regression checks with the configured geospatial Python environment:

```text
python -B -m unittest discover -s backend -p test_analytics.py -v
```

The numerical tests cover finite values, zero values, constant and empty data,
boundary clipping, NoData coverage, class-threshold ties, joint population
denominators and rejection of grid misalignment. Check the two analytics chart
measures and layer selection in the browser. CARTO Dark Matter is the default
basemap in local and production environments, independent of the MapTiler key.
Boundary, raster layers, location profiles and navigation initialize after
the basemap loads. Native attribution follows the active basemap sources.
MapTiler's browser key is still used for location search when configured.

Provider references:
- https://docs.maptiler.com/guides/credentials/api-key/
- https://docs.carto.com/carto-for-developers/carto-for-react/guides/basemaps
