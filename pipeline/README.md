# ERIP geospatial pipeline

The scripts here prepare and validate the Akure South source data and build the current screening layers. They read and write under `ERIP_DATA_DIR`; when unset, the monorepo's `data/` directory is used. Keep raw sources and generated rasters out of Git.

## Current sequence

1. Place the confirmed Akure South boundary and source rasters in the documented folders under `ERIP_DATA_DIR`.
2. Use `download_hydrosheds_akure.py` for the confirmed HydroSHEDS N00E000 flow-direction and flow-accumulation tile archives.
3. Use `extract_osm_akure.py` to acquire OSM context, then `validate_osm_akure.py` to inspect its outputs and provenance.
4. Run `prepare_akure_layers.py` to create and validate prepared inputs.
5. Run `build_akure_screening_layers.py` to create the seven screening layers and previews.
6. Use the remaining `extract_*`, `clip_*`, `validate_*`, and `population_audit.py` scripts when rebuilding or checking their corresponding source products.

From the repository root, install `requirements.txt` into a Python virtual environment, set `ERIP_DATA_DIR`, then run a script, for example:

```powershell
$env:ERIP_DATA_DIR = 'D:\ERIP-data'
python .\pipeline\prepare_akure_layers.py
python .\pipeline\build_akure_screening_layers.py
```

The relative susceptibility output is a provisional, unvalidated index. It is not a flood probability, depth, extent, forecast, or warning. `legacy/` contains the earlier N00E005 tile-discovery helper for historical context; use the direct N00E000 downloader above.
