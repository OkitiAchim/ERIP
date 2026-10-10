# Heat and pollution source decisions

**Study area:** Akure South LGA  
**Decision date:** 7 October 2026  
**Status:** Heat source selected; no heat raster acquired or enabled yet. Local pollution evidence remains a data gap.

## Urban heat

**Selected source:** USGS Landsat Collection 2 Level-2 Surface Temperature (L2SP), Landsat 8/9, scene-based global product.

- Product measures land-surface temperature (LST) in Kelvin; USGS publishes a scale equation: `Kelvin = DN × 0.00341802 + 149.0`.
- Product is generated at 30 m. Use the scene `ST_B10` band and its QA masks, apply fill handling and scaling, clip to the canonical Akure South AOI, then convert Kelvin to Celsius only for display.
- A defensible baseline needs multiple cloud-screened scenes from a stated season/year window and a documented compositing method. Retain acquisition dates and valid-observation count. Do not interpret a single overpass as an annual or day/night heat climatology.
- Pair LST with WorldCover built-up/green-cover and population only as distinct context layers. LST is a surface observation, not near-surface air temperature, personal heat exposure, heat illness, or a forecast.
- Landsat 8/9 L2 is public domain/no use restrictions per USGS. Cite the relevant product and scene IDs in the eventual catalog.

**Current app state:** No Landsat LST scenes are in the ERIP inventory. Therefore heat remains unavailable in the map until scenes are acquired, cloud/quality-screened, processed, and visually checked. Source selection is complete; evidence production is not.

## Environmental pollution

**Decision:** Do not create or display an Akure South pollution score from the current inventory. No local measured pollution readings, monitor metadata, or validated spatial model are present.

CAMS global reanalysis EAC4 can provide long-term atmospheric-composition context, but its 0.75° grid (about 80 km at the equator) is much coarser than Akure South. It should not be downscaled into a neighborhood pollution surface or presented as local exposure. If added later, it must be labeled regional background context and retain the model/reanalysis provenance and period.

A local pollution layer requires dated measurements with units, pollutant, averaging period, monitor coordinates, instrument/source metadata, quality controls, and enough spatial/temporal coverage for the intended claim. Satellite NO₂ or aerosol products may be considered as separate atmospheric proxies, with their own retrieval, cloud, column-vs-surface, and resolution caveats; they are not substitutes for ground-level PM₂.₅ measurements.

**Current app state:** Pollution stays unavailable with an explicit reason. No local value or risk score is implied.

## Primary source references

- USGS Landsat Collection 2 Surface Temperature: https://www.usgs.gov/landsat-missions/landsat-collection-2-surface-temperature
- USGS Landsat 8–9 Collection 2 Level-2 Science Product Guide: https://www.usgs.gov/media/files/landsat-8-9-collection-2-level-2-science-product-guide
- Copernicus Atmosphere Data Store, CAMS Global Reanalysis EAC4: https://ads.atmosphere.copernicus.eu/datasets/cams-global-reanalysis-eac4
