"""Summarize existing ERIP rasters within the study boundary; never infer forecasts."""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path

# Match the isolated GDAL/PROJ environment used by location_profile.py.
for name in ("PROJ_DATA", "GDAL_DATA"):
    if os.environ.get(f"ERIP_{name}"):
        os.environ[name] = os.environ[f"ERIP_{name}"]
    else:
        os.environ.pop(name, None)
os.environ.pop("PROJ_LIB", None)

import numpy as np
import rasterio
from rasterio.features import geometry_mask
from rasterio.warp import transform_geom

ROOT = Path(__file__).resolve().parents[1]
DATA_ROOT = Path(os.environ.get("ERIP_DATA_DIR", ROOT / "data")).resolve()
ANALYSIS = DATA_ROOT / "processed" / "akure-south" / "analysis"


def summarize(values: np.ndarray) -> dict:
    """Keep zero values; compute stats only from finite, valid raster cells."""
    values = np.asarray(values, dtype=np.float64)
    values = values[np.isfinite(values)]
    if not values.size:
        return {"status": "no_valid_data", "valid_cells": 0, "histogram": []}
    counts, edges = np.histogram(values, bins=12)
    # numpy expands a constant-valued range to create meaningful bin edges.
    return {
        "status": "ready",
        "valid_cells": int(values.size),
        "min": float(values.min()),
        "max": float(values.max()),
        "mean": float(values.mean()),
        "median": float(np.median(values)),
        "p95": float(np.quantile(values, 0.95)),
        "sum": float(values.sum()),
        "nonzero_cells": int(np.count_nonzero(values)),
        "histogram": [
            {"lower": float(edges[i]), "upper": float(edges[i + 1]), "count": int(count),
             "percent": float(count / values.size * 100)}
            for i, count in enumerate(counts)
        ],
    }


def load_layer(layer: dict, geometries: list) -> tuple:
    path = (ANALYSIS / layer["path"]).resolve()
    if not path.is_relative_to(ANALYSIS.resolve()):
        raise ValueError("Layer path is outside analysis directory")
    with rasterio.open(path) as src:
        projected = [transform_geom("EPSG:4326", src.crs, geom) for geom in geometries]
        inside = geometry_mask(projected, out_shape=src.shape, transform=src.transform, invert=True)
        raster = src.read(1, masked=True)
        data = np.asarray(raster.data, dtype=np.float64)
        valid = inside & ~np.ma.getmaskarray(raster) & np.isfinite(data)
        stats = summarize(data[valid])
        stats["aoi_grid_cells"] = int(inside.sum())
        stats["coverage_percent"] = float(valid.sum() / inside.sum() * 100) if inside.any() else None
        # Avoid treating a native rainfall pixel as a 100 m analysis cell.
        stats["grid_crs"] = src.crs.to_string()
        stats["grid_resolution"] = [abs(src.transform.a), abs(src.transform.e)]
        return stats, (data, valid, src.crs, src.transform)


def relative_classes(catalog: dict, grids: dict) -> dict | None:
    thresholds = catalog.get("class_thresholds_tertiles", [])
    if "susceptibility" not in grids or len(thresholds) != 2:
        return None
    low, high = thresholds
    if not np.isfinite([low, high]).all() or low > high:
        return None
    score, valid, crs, transform = grids["susceptibility"]
    population_grid = grids.get("population")
    aligned = population_grid is not None and population_grid[0].shape == score.shape and population_grid[2:] == (crs, transform)
    population, population_valid = population_grid[:2] if aligned else (None, None)
    common = valid & population_valid if aligned else None
    total = float(population[common].sum()) if aligned else None
    masks = [valid & (score <= low), valid & (score > low) & (score <= high), valid & (score > high)]
    rows = []
    for label, color, mask in zip(["Lower relative", "Middle relative", "Upper relative"], ["#4ade80", "#facc15", "#fb7185"], masks):
        amount = float(population[mask & common].sum()) if aligned else None
        rows.append({
            "label": label, "color": color, "cells": int(mask.sum()),
            "cell_percent": float(mask.sum() / valid.sum() * 100) if valid.any() else 0,
            "population_estimate": amount,
            "population_percent": amount / total * 100 if total is not None and total > 0 else None,
        })
    return {"thresholds": thresholds, "rows": rows, "population_on_common_grid": total,
            "population_coverage_percent": float(common.sum() / valid.sum() * 100) if aligned and valid.any() else None}


def main() -> None:
    catalog = json.loads((ANALYSIS / "layer_catalog.json").read_text(encoding="utf-8"))
    boundary = json.loads((DATA_ROOT / "boundaries" / "akure-south-boundary.geojson").read_text(encoding="utf-8"))
    geometries = [feature["geometry"] for feature in boundary["features"] if feature.get("geometry")]
    if not geometries:
        raise ValueError("No study boundary geometries")
    datasets, grids = [], {}
    for layer in catalog.get("layers", []):
        item = {key: layer.get(key) for key in ("id", "title", "domain", "units", "source", "source_date", "native_resolution", "analysis_resolution", "caveat", "source_links", "weighting")}
        if layer.get("available") is False:
            item["statistics"] = {"status": "unavailable", "histogram": []}
        else:
            try:
                item["statistics"], grids[layer["id"]] = load_layer(layer, geometries)
            except (OSError, ValueError, KeyError, rasterio.errors.RasterioError):
                item["statistics"] = {"status": "unavailable", "histogram": []}
        datasets.append(item)
    result = {
        "study_area": catalog["study_area"],
        "computed_utc": datetime.now(timezone.utc).isoformat(),
        "catalog_generated_utc": catalog.get("generated_utc"),
        "scope": "Study area; not current map viewport",
        "aggregation": "Finite, non-NoData raster cells whose centers fall inside the study boundary. Histograms count cells, including zeros; they are not area-weighted. Missing cells are excluded, not assumed zero.",
        "datasets": datasets,
        "relative_classes": relative_classes(catalog, grids),
        "weight_sensitivity": catalog.get("weight_sensitivity"),
        "not_available": catalog.get("not_available", []),
    }
    print(json.dumps(result, allow_nan=False))


if __name__ == "__main__":
    main()
