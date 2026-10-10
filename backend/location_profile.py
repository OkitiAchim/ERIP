"""Sample the local ERIP screening rasters for a clicked WGS84 map point."""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

if os.environ.get("ERIP_PROJ_DATA"):
    os.environ["PROJ_DATA"] = os.environ["ERIP_PROJ_DATA"]
    os.environ.pop("PROJ_LIB", None)
else:
    os.environ.pop("PROJ_DATA", None)
    os.environ.pop("PROJ_LIB", None)
if os.environ.get("ERIP_GDAL_DATA"):
    os.environ["GDAL_DATA"] = os.environ["ERIP_GDAL_DATA"]
else:
    os.environ.pop("GDAL_DATA", None)

import rasterio
from rasterio.warp import transform

ROOT = Path(__file__).resolve().parents[1]
DATA_ROOT = Path(os.environ.get("ERIP_DATA_DIR", ROOT / "data")).resolve()
ANALYSIS = DATA_ROOT / "processed" / "akure-south" / "analysis"


def sample(name: str, x: float, y: float):
    path = ANALYSIS / name
    with rasterio.open(path) as src:
        if src.crs.to_string() != "EPSG:4326":
            xx, yy = transform("EPSG:4326", src.crs, [x], [y])
            point = (xx[0], yy[0])
        else:
            point = (x, y)
        value = next(src.sample([point], masked=True))[0]
        if value is None or getattr(value, "mask", False):
            return None
        result = float(value)
        if src.nodata is not None and result == float(src.nodata):
            return None
        return result


def main() -> None:
    lng, lat = float(sys.argv[1]), float(sys.argv[2])
    score = sample("susceptibility_relative_100m.tif", lng, lat)
    if score is None:
        print("OUTSIDE_AOI", file=sys.stderr)
        raise SystemExit(2)
    catalog = json.loads((ANALYSIS / "layer_catalog.json").read_text(encoding="utf-8"))
    low, high = catalog["class_thresholds_tertiles"]
    category = "lower relative" if score <= low else "middle relative" if score <= high else "upper relative"
    rainfall = sample("rainfall_mean_annual_mm_1991_2020.tif", lng, lat)
    profile = {
        "study_area": "Akure South LGA",
        "coordinates": {"longitude": lng, "latitude": lat},
        "method_version": catalog["method_version"],
        "status": "relative susceptibility screening; unvalidated",
        "susceptibility": {"value": score, "relative_class": category, "units": "relative index (0-1)"},
        "evidence": {
            "slope_degrees": sample("slope_degrees_100m.tif", lng, lat),
            "flow_accumulation_upstream_cells": sample("flow_accumulation_cells_100m.tif", lng, lat),
            "flow_accumulation_percentile": sample("flow_accumulation_percentile_100m.tif", lng, lat),
            "built_up_fraction": sample("builtup_fraction_100m.tif", lng, lat),
            "osm_building_footprints_touching_cell": sample("osm_buildings_touching_100m.tif", lng, lat),
            "worldpop_2020_estimated_count_per_100m_cell": sample("population_count_2020_100m.tif", lng, lat),
            "chirps_mean_annual_rainfall_1991_2020_mm": rainfall,
        },
        "interpretation": "Relative screening evidence only. This value is not flood probability, depth, extent, timing, or a warning.",
        "known_data_gaps": ["No independent flood-event inventory for validation.", "OSM building extraction date/provider are unverified; footprint counts may miss unmapped buildings."],
    }
    print(json.dumps(profile, allow_nan=False))


if __name__ == "__main__":
    main()
