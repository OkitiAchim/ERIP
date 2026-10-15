"""Build versioned, screening-level Akure South layers from prepared inputs.

The result is a relative index only. It is not a flood probability or forecast.
Run after prepare_akure_layers.py; source files are read-only inputs.
"""
from __future__ import annotations

import json
import math
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import rasterio
import rasterio.features
import rasterio.mask
import rasterio.windows
from PIL import Image
from rasterio.features import MergeAlg, geometry_mask, rasterize
from rasterio.transform import Affine, array_bounds, from_origin
from rasterio.windows import Window
from rasterio.warp import calculate_default_transform, reproject, Resampling, transform_geom
from project_paths import DATA_ROOT

DATA = DATA_ROOT
PROCESSED = DATA / "processed" / "akure-south"
OUT = PROCESSED / "analysis"
PREVIEWS = OUT / "previews"
AOI_PATH = DATA / "boundaries" / "akure-south-boundary.geojson"
LANDCOVER_PATH = PROCESSED / "rasters" / "landcover_esa_worldcover_2021_10m.tif"
POPULATION_PATH = DATA / "population" / "nga_pop_2020_CN_100m_R2025A_v1.tif"
BUILDINGS_PATH = DATA / "osm" / "akure-south-buildings.geojson"
FLOW_ACC_PATH = DATA / "hydrography" / "N00E000" / "N00E000_acc.tif"
FLOW_DIR_PATH = DATA / "hydrography" / "N00E000" / "n00e000_dir.tif"
SRTM_ZIP = DATA / "topography" / "N07E005.SRTMGL1.hgt.zip"
RAINFALL_DIR = DATA / "rainfall" / "CHIRPS_v3_monthly_1991_2020"
CRS = "EPSG:32631"
CELL_SIZE = 100.0
FLOAT_NODATA = -9999.0
UINT32_NODATA = np.uint32(4294967295)
WEIGHTS = {"flow_accumulation": 0.45, "inverse_slope": 0.35, "built_up_fraction": 0.20}


def load_aoi() -> tuple[dict, list[float]]:
    doc = json.loads(AOI_PATH.read_text(encoding="utf-8-sig"))
    features = doc.get("features", [])
    if len(features) != 1 or features[0].get("properties", {}).get("adm2nm") != "Akure South":
        raise ValueError("Expected the canonical single-feature Akure South AOI")
    geom = features[0]["geometry"]
    return geom, [
        min(x for x, _ in _coords(geom["coordinates"])),
        min(y for _, y in _coords(geom["coordinates"])),
        max(x for x, _ in _coords(geom["coordinates"])),
        max(y for _, y in _coords(geom["coordinates"])),
    ]


def _coords(value):
    if isinstance(value, list) and len(value) >= 2 and isinstance(value[0], (int, float)) and isinstance(value[1], (int, float)):
        yield float(value[0]), float(value[1])
    elif isinstance(value, list):
        for item in value:
            yield from _coords(item)


def target_grid(geometry: dict) -> tuple[dict, np.ndarray]:
    projected = transform_geom("EPSG:4326", CRS, geometry, precision=3)
    coordinates = list(_coords(projected["coordinates"]))
    left = math.floor((min(x for x, _ in coordinates)) / CELL_SIZE) * CELL_SIZE
    bottom = math.floor((min(y for _, y in coordinates)) / CELL_SIZE) * CELL_SIZE
    right = math.ceil((max(x for x, _ in coordinates)) / CELL_SIZE) * CELL_SIZE
    top = math.ceil((max(y for _, y in coordinates)) / CELL_SIZE) * CELL_SIZE
    width, height = int((right - left) / CELL_SIZE), int((top - bottom) / CELL_SIZE)
    transform = from_origin(left, top, CELL_SIZE, CELL_SIZE)
    inside = geometry_mask([projected], out_shape=(height, width), transform=transform, invert=True, all_touched=False)
    return {"crs": CRS, "transform": transform, "width": width, "height": height}, inside


def warp_raster(path: Path, grid: dict, *, dtype, src_nodata, dst_nodata, resampling) -> np.ndarray:
    destination = np.full((grid["height"], grid["width"]), dst_nodata, dtype=dtype)
    with rasterio.open(path) as src:
        reproject(
            source=rasterio.band(src, 1), destination=destination,
            src_transform=src.transform, src_crs=src.crs, src_nodata=src_nodata,
            dst_transform=grid["transform"], dst_crs=grid["crs"], dst_nodata=dst_nodata,
            resampling=resampling, init_dest_nodata=True,
        )
    return destination


def make_slope(grid: dict, projected_aoi: dict) -> np.ndarray:
    """Derive slope from the raw HGT tile on a buffered metric grid."""
    points = list(_coords(projected_aoi["coordinates"]))
    buffer_m, pixel = 300.0, 30.0
    left = math.floor((min(x for x, _ in points) - buffer_m) / pixel) * pixel
    bottom = math.floor((min(y for _, y in points) - buffer_m) / pixel) * pixel
    right = math.ceil((max(x for x, _ in points) + buffer_m) / pixel) * pixel
    top = math.ceil((max(y for _, y in points) + buffer_m) / pixel) * pixel
    width, height = int((right - left) / pixel), int((top - bottom) / pixel)
    dem_transform = from_origin(left, top, pixel, pixel)
    dem = np.full((height, width), FLOAT_NODATA, dtype=np.float32)
    vsi = f"/vsizip/{SRTM_ZIP.as_posix()}/N07E005.hgt"
    with rasterio.open(vsi) as src:
        reproject(
            source=rasterio.band(src, 1), destination=dem,
            src_transform=src.transform, src_crs=src.crs, src_nodata=src.nodata,
            dst_transform=dem_transform, dst_crs=CRS, dst_nodata=FLOAT_NODATA,
            resampling=Resampling.bilinear, init_dest_nodata=True,
        )
    valid = dem != FLOAT_NODATA
    safe = np.where(valid, dem, 0.0)
    dy, dx = np.gradient(safe, pixel, pixel)
    invalid_neighborhood = ~valid.copy()
    invalid_neighborhood |= np.roll(~valid, 1, axis=0) | np.roll(~valid, -1, axis=0)
    invalid_neighborhood |= np.roll(~valid, 1, axis=1) | np.roll(~valid, -1, axis=1)
    invalid_neighborhood[[0, -1], :] = True
    invalid_neighborhood[:, [0, -1]] = True
    slope30 = np.degrees(np.arctan(np.hypot(dx, dy))).astype(np.float32)
    slope30[invalid_neighborhood] = FLOAT_NODATA
    slope100 = np.full((grid["height"], grid["width"]), FLOAT_NODATA, dtype=np.float32)
    reproject(
        source=slope30, destination=slope100, src_transform=dem_transform, src_crs=CRS,
        src_nodata=FLOAT_NODATA, dst_transform=grid["transform"], dst_crs=CRS,
        dst_nodata=FLOAT_NODATA, resampling=Resampling.average, init_dest_nodata=True,
    )
    return slope100


def builtup_fraction(grid: dict) -> np.ndarray:
    with rasterio.open(LANDCOVER_PATH) as src:
        classes = src.read(1, masked=True)
        valid = ~np.ma.getmaskarray(classes)
        binary = np.where(valid, (classes.data == 50).astype(np.float32), FLOAT_NODATA)
        result = np.full((grid["height"], grid["width"]), FLOAT_NODATA, dtype=np.float32)
        reproject(
            source=binary, destination=result, src_transform=src.transform, src_crs=src.crs,
            src_nodata=FLOAT_NODATA, dst_transform=grid["transform"], dst_crs=grid["crs"],
            dst_nodata=FLOAT_NODATA, resampling=Resampling.average, init_dest_nodata=True,
        )
        return np.clip(result, 0.0, 1.0, out=result, where=result != FLOAT_NODATA)


def building_footprint_counts(grid: dict, inside: np.ndarray) -> tuple[np.ndarray, int]:
    """Count OSM footprints touching each cell, streaming the large GeoJSON."""
    counts = np.zeros((grid["height"], grid["width"]), dtype=np.int32)
    batch = []
    feature_count = 0
    with BUILDINGS_PATH.open("r", encoding="utf-8-sig") as source:
        for line in source:
            if '"type": "Feature"' not in line[:100]:
                continue
            feature = json.loads(line.rstrip().rstrip(","))
            geometry = feature.get("geometry")
            if not geometry or geometry.get("type") not in ("Polygon", "MultiPolygon"):
                continue
            projected = transform_geom("EPSG:4326", CRS, geometry, precision=-1)
            batch.append((projected, 1))
            feature_count += 1
            if len(batch) >= 5000:
                rasterize(batch, out=counts, transform=grid["transform"], all_touched=True, merge_alg=MergeAlg.add)
                batch.clear()
    if batch:
        rasterize(batch, out=counts, transform=grid["transform"], all_touched=True, merge_alg=MergeAlg.add)
    result = counts.astype(np.float32)
    result[~inside] = FLOAT_NODATA
    return result, feature_count


def empirical_percentile(values: np.ndarray, valid: np.ndarray) -> np.ndarray:
    result = np.full(values.shape, FLOAT_NODATA, dtype=np.float32)
    v = values[valid]
    unique, inverse, counts = np.unique(v, return_inverse=True, return_counts=True)
    if len(v) == 1:
        result[valid] = 0.5
    else:
        cumulative = np.cumsum(counts)
        ranks = (cumulative - (counts + 1) / 2) / (len(v) - 1)
        result[valid] = ranks[inverse].astype(np.float32)
    return result


def write_tif(path: Path, data: np.ndarray, grid: dict, *, nodata=FLOAT_NODATA, tags=None) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    profile = {
        "driver": "GTiff", "height": data.shape[0], "width": data.shape[1], "count": 1,
        "dtype": data.dtype, "crs": grid["crs"], "transform": grid["transform"],
        "nodata": nodata, "compress": "DEFLATE", "predictor": 2 if data.dtype == np.float32 else 1,
        "tiled": True, "blockxsize": 256, "blockysize": 256,
    }
    with rasterio.open(path, "w", **profile) as dst:
        dst.write(data, 1)
        if tags:
            dst.update_tags(**tags)


def rainfall_mean_annual(geometry: dict) -> tuple[Path, dict]:
    files = sorted(RAINFALL_DIR.glob("chirps-v3.0.*.tif"))
    expected = [f"chirps-v3.0.{year}.{month:02d}.tif" for year in range(1991, 2021) for month in range(1, 13)]
    if [p.name for p in files] != expected:
        raise ValueError("The 1991-2020 CHIRPS monthly series is incomplete or out of sequence")
    with rasterio.open(files[0]) as src:
        rainfall_geometry = transform_geom("EPSG:4326", str(src.crs), geometry)
        cropped, transform = rasterio.mask.mask(src, [rainfall_geometry], crop=True, filled=False)
        shape = cropped.shape[1:]
        row, col = src.index(transform.c, transform.f)
        window = Window(col, row, shape[1], shape[0])
        profile = src.profile.copy()
        inside_aoi = geometry_mask(
            [rainfall_geometry], out_shape=shape, transform=transform, invert=True,
        )
    total = np.zeros(shape, dtype=np.float64)
    count = np.zeros(shape, dtype=np.uint16)
    for path in files:
        with rasterio.open(path) as src:
            band = src.read(1, window=window, masked=True)
            if band.shape != shape:
                raise ValueError(f"CHIRPS grid changed at {path.name}")
            valid = ~np.ma.getmaskarray(band) & np.isfinite(band.data)
            total[valid] += band.data[valid]
            count[valid] += 1
    nodata = -9999.0
    annual = np.full(shape, nodata, dtype=np.float32)
    # crop=True trims to the AOI's rectangular bounds; mask the actual polygon too.
    full = (count == 360) & inside_aoi
    annual[full] = (total[full] / 30.0).astype(np.float32)
    path = OUT / "rainfall_mean_annual_mm_1991_2020.tif"
    profile.update(driver="GTiff", height=shape[0], width=shape[1], count=1, dtype="float32", crs="EPSG:4326", transform=transform, nodata=nodata, compress="DEFLATE")
    with rasterio.open(path, "w", **profile) as dst:
        dst.write(annual, 1)
        dst.update_tags(units="mm/year", period="1991-2020", method="mean of annual totals; monthly values summed by year then averaged over 30 years", ERIP_role="historical rainfall context; not storm-event rainfall")
    with rasterio.open(path) as result:
        b = result.bounds
        rain_grid = {"crs": result.crs, "transform": result.transform, "width": result.width, "height": result.height}
    return path, rain_grid


def preview(path: Path, output: Path, kind: str, layer: dict, clip_geometry: dict | None = None) -> list[list[float]]:
    with rasterio.open(path) as src:
        wgs_transform, width, height = calculate_default_transform(src.crs, "EPSG:4326", src.width, src.height, *src.bounds)
        array = np.full((height, width), FLOAT_NODATA, dtype=np.float32)
        reproject(source=rasterio.band(src, 1), destination=array, src_transform=src.transform, src_crs=src.crs, src_nodata=src.nodata, dst_transform=wgs_transform, dst_crs="EPSG:4326", dst_nodata=FLOAT_NODATA, resampling=Resampling.nearest if kind in ("builtup",) else Resampling.bilinear, init_dest_nodata=True)
    valid = np.isfinite(array) & (array != FLOAT_NODATA)
    if kind == "buildings":
        valid &= array > 0
    rgba = np.zeros((height, width, 4), dtype=np.uint8)
    values = array[valid]
    if not values.size:
        raise ValueError(f"No valid preview pixels in {path}")
    if kind == "susceptibility":
        knots = np.array([0.0, 0.5, 1.0]); colors = np.array([[34, 197, 94], [250, 204, 21], [239, 68, 68]])
        for channel in range(3): rgba[:, :, channel][valid] = np.interp(values, knots, colors[:, channel]).astype(np.uint8)
        rgba[:, :, 3][valid] = 175
    elif kind == "builtup":
        t = np.clip(values, 0, 1); rgba[:, :, 0][valid] = 249; rgba[:, :, 1][valid] = 115; rgba[:, :, 2][valid] = 22; rgba[:, :, 3][valid] = (t * 210).astype(np.uint8)
    elif kind == "population":
        t = np.clip(np.log1p(np.maximum(values, 0)) / np.log1p(max(float(np.nanpercentile(values, 98)), 1)), 0, 1)
        rgba[:, :, 0][valid] = 167; rgba[:, :, 1][valid] = 139; rgba[:, :, 2][valid] = 250; rgba[:, :, 3][valid] = (35 + t * 185).astype(np.uint8)
    elif kind == "rainfall":
        t = np.clip(values / max(float(np.nanpercentile(values, 98)), 1), 0, 1)
        # Use a bright cyan-to-ice palette that reads clearly over the dark basemap.
        colors = np.array([[0, 229, 255], [56, 189, 248], [240, 249, 255]])
        knots = np.array([0.0, 0.5, 1.0])
        for channel in range(3): rgba[:, :, channel][valid] = np.interp(t, knots, colors[:, channel]).astype(np.uint8)
        rgba[:, :, 3][valid] = 255
    elif kind == "slope":
        t = np.clip(values / max(float(np.nanpercentile(values, 98)), 1), 0, 1)
        rgba[:, :, 0][valid] = 251; rgba[:, :, 1][valid] = 146; rgba[:, :, 2][valid] = 60; rgba[:, :, 3][valid] = (35 + t * 170).astype(np.uint8)
    elif kind == "buildings":
        t = np.clip(values / max(float(np.nanpercentile(values, 98)), 1), 0, 1)
        rgba[:, :, 0][valid] = 251; rgba[:, :, 1][valid] = 113; rgba[:, :, 2][valid] = 133; rgba[:, :, 3][valid] = (35 + t * 190).astype(np.uint8)
    else:
        t = np.clip(values, 0, 1); rgba[:, :, 0][valid] = 59; rgba[:, :, 1][valid] = 130; rgba[:, :, 2][valid] = 246; rgba[:, :, 3][valid] = (35 + t * 195).astype(np.uint8)
    preview_transform = wgs_transform
    if kind == "rainfall" and clip_geometry is not None:
        # Keep native CHIRPS color cells while supersampling only the polygon edge mask.
        clip_scale = 32
        rgba = np.repeat(np.repeat(rgba, clip_scale, axis=0), clip_scale, axis=1)
        preview_transform = wgs_transform * Affine.scale(1 / clip_scale, 1 / clip_scale)
        height, width = rgba.shape[:2]
        inside_aoi = geometry_mask(
            [clip_geometry], out_shape=(height, width), transform=preview_transform, invert=True,
        )
        rgba[:, :, 3][~inside_aoi] = 0
    output.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgba, "RGBA").save(output, optimize=True)
    left, bottom, right, top = array_bounds(height, width, preview_transform)
    return [[left, top], [right, top], [right, bottom], [left, bottom]]


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True); PREVIEWS.mkdir(parents=True, exist_ok=True)
    aoi, aoi_bounds = load_aoi()
    projected_aoi = transform_geom("EPSG:4326", CRS, aoi, precision=3)
    grid, inside = target_grid(aoi)
    flow = warp_raster(FLOW_ACC_PATH, grid, dtype=np.uint32, src_nodata=UINT32_NODATA, dst_nodata=UINT32_NODATA, resampling=Resampling.nearest)
    flow_valid = inside & (flow != UINT32_NODATA)
    acc_percentile = empirical_percentile(np.log1p(flow.astype(np.float64)), flow_valid)
    slope = make_slope(grid, projected_aoi)
    slope_valid = inside & (slope != FLOAT_NODATA) & np.isfinite(slope)
    inverse_slope = np.full(slope.shape, FLOAT_NODATA, dtype=np.float32)
    inverse_slope[slope_valid] = 1.0 - empirical_percentile(slope, slope_valid)[slope_valid]
    builtup = builtup_fraction(grid)
    built_valid = inside & (builtup != FLOAT_NODATA)
    valid = flow_valid & slope_valid & built_valid
    if not np.any(valid):
        raise ValueError("No common valid cells across susceptibility factors")
    susceptibility = np.full(slope.shape, FLOAT_NODATA, dtype=np.float32)
    susceptibility[valid] = (WEIGHTS["flow_accumulation"] * acc_percentile[valid] + WEIGHTS["inverse_slope"] * inverse_slope[valid] + WEIGHTS["built_up_fraction"] * builtup[valid]).astype(np.float32)
    thresholds = np.quantile(susceptibility[valid], [1/3, 2/3]).tolist()
    base_high = susceptibility > thresholds[1]
    sensitivity = []
    weight_names = list(WEIGHTS)
    for index, name in enumerate(weight_names):
        for delta in (-0.10, 0.10):
            variant = dict(WEIGHTS)
            variant[name] += delta
            other_names = [candidate for candidate in weight_names if candidate != name]
            remaining = 1.0 - variant[name]
            old_other_total = sum(WEIGHTS[candidate] for candidate in other_names)
            for candidate in other_names:
                variant[candidate] = remaining * WEIGHTS[candidate] / old_other_total
            alternate = np.full(slope.shape, FLOAT_NODATA, dtype=np.float32)
            alternate[valid] = (variant["flow_accumulation"] * acc_percentile[valid] + variant["inverse_slope"] * inverse_slope[valid] + variant["built_up_fraction"] * builtup[valid]).astype(np.float32)
            alternate_threshold = float(np.quantile(alternate[valid], 2/3))
            alternate_high = alternate > alternate_threshold
            union = int(np.count_nonzero(base_high | alternate_high))
            intersection = int(np.count_nonzero(base_high & alternate_high))
            sensitivity.append({"changed_weight": name, "delta": delta, "weights": variant, "upper_class_jaccard_vs_base": intersection / union if union else 1.0, "base_upper_cells": int(base_high.sum()), "alternate_upper_cells": int(alternate_high.sum())})
    population = warp_raster(POPULATION_PATH, grid, dtype=np.float32, src_nodata=-99999.0, dst_nodata=FLOAT_NODATA, resampling=Resampling.sum)
    population[~inside] = FLOAT_NODATA
    building_count, osm_building_features = building_footprint_counts(grid, inside)
    flow_out = flow.astype(np.float32)
    flow_out[~flow_valid] = FLOAT_NODATA
    layers = {
        "susceptibility_relative_100m.tif": (susceptibility, "relative susceptibility index 0-1; unvalidated"),
        "slope_degrees_100m.tif": (np.where(slope_valid, slope, FLOAT_NODATA).astype(np.float32), "slope in degrees from buffered SRTMGL1"),
        "flow_accumulation_cells_100m.tif": (flow_out, "nearest HydroSHEDS upstream-cell count sample"),
        "flow_accumulation_percentile_100m.tif": (np.where(flow_valid, acc_percentile, FLOAT_NODATA).astype(np.float32), "within-AOI percentile of log1p(upstream-cell count)"),
        "builtup_fraction_100m.tif": (np.where(built_valid, builtup, FLOAT_NODATA).astype(np.float32), "area-weighted fraction of WorldCover class 50"),
        "population_count_2020_100m.tif": (population, "WorldPop count resampled with GDAL sum to projected grid; interpret as estimated exposure"),
        "osm_buildings_touching_100m.tif": (building_count, "OSM footprint features intersecting the cell; a footprint crossing cells contributes to each"),
    }
    analysis_grid = {**grid, "crs": CRS}
    for filename, (array, method) in layers.items():
        write_tif(OUT / filename, array, analysis_grid, tags={"ERIP_AOI": "Akure South LGA", "ERIP_METHOD_VERSION": "0.1", "ERIP_METHOD": method, "ERIP_STATUS": "screening; unvalidated"})
    rainfall_path, rainfall_grid = rainfall_mean_annual(aoi)
    definitions = [
        {"id":"susceptibility","title":"Flood susceptibility screening","domain":"Flood","path":"susceptibility_relative_100m.tif","preview":"susceptibility.png","kind":"susceptibility","units":"relative index (0-1)","source":"HydroSHEDS v1 flow accumulation; SRTMGL1 slope; ESA WorldCover 2021 v200","source_date":"HydroSHEDS v1; SRTMGL1 source epoch 2000; WorldCover 2021","native_resolution":"3 arc-second drainage; 1 arc-second elevation; 10 m land cover","analysis_resolution":"100 m, EPSG:32631","method":"H = 0.45 × accumulation percentile + 0.35 × inverse slope percentile + 0.20 × built-up fraction","weighting":WEIGHTS,"license_note":"ESA WorldCover CC BY 4.0; HydroSHEDS product-specific license; verify SRTMGL1 terms","source_links":["https://www.hydrosheds.org/products/hydrosheds","https://esa-worldcover.org/en/data-access"],"legend":[{"label":"Lower relative","color":"#22c55e"},{"label":"Middle relative","color":"#facc15"},{"label":"Upper relative","color":"#ef4444"}],"caveat":"Relative and unvalidated. Not flood probability, depth, inundation extent, or forecast."},
        {"id":"drainage","title":"Drainage concentration","domain":"Hydrography","path":"flow_accumulation_percentile_100m.tif","preview":"drainage.png","kind":"drainage","units":"within-AOI relative percentile","source":"HydroSHEDS v1 flow accumulation (N00E000)","source_date":"HydroSHEDS v1","native_resolution":"3 arc-second (~90 m)","analysis_resolution":"100 m, EPSG:32631","method":"Nearest-neighbor sample; log1p then empirical percentile rank","weighting":"45% of susceptibility index","license_note":"Product-specific HydroSHEDS v1 license and attribution apply","source_links":["https://www.hydrosheds.org/products/hydrosheds"],"legend":[{"label":"Lower relative","color":"#1d4ed8"},{"label":"Higher relative","color":"#60a5fa"}],"caveat":"Upstream-cell count is not discharge or channel capacity; local drains/culverts may be absent."},
        {"id":"slope","title":"Terrain slope","domain":"Terrain","path":"slope_degrees_100m.tif","preview":"slope.png","kind":"slope","units":"degrees","source":"SRTMGL1 N07E005 raw HGT tile","source_date":"SRTM mission 2000","native_resolution":"1 arc-second (~30 m)","analysis_resolution":"100 m, EPSG:32631","method":"Metric slope on buffered 30 m UTM elevation; area-average to 100 m","weighting":"35% inverse-slope component of susceptibility index","license_note":"Confirm exact SRTMGL1 download source terms before redistribution","source_links":["https://www.earthdata.nasa.gov/data/instruments/srtm"],"legend":[{"label":"Lower slope","color":"#fb923c"},{"label":"Higher slope","color":"#f97316"}],"caveat":"Terrain model uncertainty; not direct flood depth."},
        {"id":"built-up","title":"Built-up land-cover fraction","domain":"Land cover","path":"builtup_fraction_100m.tif","preview":"built-up.png","kind":"builtup","units":"fraction of cell (0-1)","source":"ESA WorldCover 2021 v200, class 50","source_date":"2021","native_resolution":"10 m","analysis_resolution":"100 m, EPSG:32631","method":"Area-weighted class-50 fraction","weighting":"20% of susceptibility index","license_note":"CC BY 4.0; attribute ESA WorldCover and modified Copernicus Sentinel data","source_links":["https://esa-worldcover.org/en/data-access"],"legend":[{"label":"More built-up cover","color":"#f97316"}],"caveat":"Runoff proxy only; not measured imperviousness or inundation."},
        {"id":"population","title":"Population exposure","domain":"Exposure","path":"population_count_2020_100m.tif","preview":"population.png","kind":"population","units":"estimated persons per target cell","source":"WorldPop Nigeria 2020 population count","source_date":"2020","native_resolution":"nominal 100 m","analysis_resolution":"100 m, EPSG:32631","method":"GDAL sum resampling of source count grid; outside-AOI cells masked","weighting":"Not included in susceptibility score","license_note":"CC BY 4.0; retain exact Nigeria product citation","source_links":["https://www.worldpop.org/faq/"],"legend":[{"label":"More estimated people","color":"#a78bfa"}],"caveat":"Modeled 2020 population estimate; not a current census."},
        {"id":"rainfall","title":"Historical mean annual rainfall","domain":"Rainfall context","path":rainfall_path.name,"preview":"rainfall.png","kind":"rainfall","units":"mm/year","source":"CHIRPS v3 monthly","source_date":"1991-2020","native_resolution":"0.05° (~5 km)","analysis_resolution":"Native CHIRPS grid","method":"Mean of 30 annual totals from the 360 monthly rasters; values outside the Akure South polygon are masked","weighting":"Not included in susceptibility score","license_note":"CHIRPS v3 CC BY 4.0; cite Climate Hazards Center, UCSB","source_links":["https://chc.ucsb.edu/data/chirps3"],"legend":[{"label":"Lower mean annual rainfall","color":"#0284c7"},{"label":"Higher mean annual rainfall","color":"#bae6fd"}],"caveat":"Historical mean annual context; not event-scale rainfall or a local storm forecast."},
        {"id":"buildings","title":"Mapped building footprints","domain":"Exposure","path":"osm_buildings_touching_100m.tif","preview":"buildings.png","kind":"buildings","units":"OSM building footprints touching each 100 m cell","source":"OpenStreetMap contributors; local extract","source_date":"Capture date/provider not recorded","native_resolution":"Building polygons","analysis_resolution":"100 m, EPSG:32631","method":"Streamed GeoJSON; burn one count per footprint per touched cell","weighting":"Not included in susceptibility score","license_note":"ODbL 1.0; attribute OpenStreetMap contributors","source_links":["https://www.openstreetmap.org/copyright"],"legend":[{"label":"More mapped footprints","color":"#fb7185"}],"caveat":"A footprint touching multiple cells contributes to each cell. OSM coverage and capture date are unknown; not a complete building inventory."},
    ]
    for layer in definitions:
        path = rainfall_path if layer["id"] == "rainfall" else OUT / layer["path"]
        image_bounds = preview(
            path, PREVIEWS / layer["preview"], layer["kind"], layer,
            clip_geometry=aoi if layer["id"] == "rainfall" else None,
        )
        layer["image_url"] = f"/api/layers/{layer['id']}/image"
        layer["image_bounds"] = image_bounds
        layer["available"] = True
    sensitivity_overlaps = [item["upper_class_jaccard_vs_base"] for item in sensitivity]
    sensitivity_summary = {"upper_tertile_jaccard_min": min(sensitivity_overlaps), "upper_tertile_jaccard_max": max(sensitivity_overlaps), "perturbation": "each weight plus/minus 0.10, remaining weights renormalized"}
    definitions[0]["caveat"] = f"Relative and unvalidated. In weight runs that varied each weight plus/minus 0.10, upper-tertile Jaccard overlap ranged {sensitivity_summary['upper_tertile_jaccard_min']:.2f}-{sensitivity_summary['upper_tertile_jaccard_max']:.2f}. Not flood probability, depth, inundation extent, or forecast."
    catalog = {
        "api_version":"1.0", "generated_utc":datetime.now(timezone.utc).isoformat(),
        "study_area":"Akure South LGA", "aoi_bounds_wgs84":aoi_bounds,
        "aoi_source":"data/boundaries/akure-south-boundary.geojson",
        "method_version":"0.1", "method_status":"relative screening; unvalidated",
        "class_thresholds_tertiles":thresholds, "weight_sensitivity":sensitivity_summary, "grid":{"crs":CRS,"cell_size_m":CELL_SIZE,"width":grid["width"],"height":grid["height"]},
        "layers":definitions,
        "vector_sources":[
            {"id":"boundary","title":"Akure South administrative boundary","path":"data/boundaries/akure-south-boundary.geojson","format":"GeoJSON","crs":"EPSG:4326","source_date":"Publisher/version not recorded","license":"Unverified; confirm before redistribution","available_via":"/api/boundary","bytes":(DATA / "boundaries" / "akure-south-boundary.geojson").stat().st_size},
            {"id":"osm-buildings","title":"OSM building footprints","path":"data/osm/akure-south-buildings.geojson","format":"GeoJSON","crs":"EPSG:4326","source_date":"Extract date/provider not recorded","license":"Open Database License 1.0","used_in":"osm_buildings_touching_100m.tif","features_processed":osm_building_features,"bytes":BUILDINGS_PATH.stat().st_size},
            {"id":"osm-roads","title":"OSM roads","path":"data/osm/akure-south-roads.geojson","format":"GeoJSON","crs":"EPSG:4326","source_date":"Extract date/provider not recorded","license":"Open Database License 1.0","status":"Source inventoried; not yet part of the screening map","bytes":(DATA / "osm" / "akure-south-roads.geojson").stat().st_size},
            {"id":"osm-infrastructure","title":"OSM infrastructure and points of interest","path":"data/osm/akure-south-infrastructure.geojson","format":"GeoJSON","crs":"EPSG:4326","source_date":"Extract date/provider not recorded","license":"Open Database License 1.0","status":"Source inventoried; not yet part of the screening map","bytes":(DATA / "osm" / "akure-south-infrastructure.geojson").stat().st_size},
        ],
        "not_available":[{"id":"heat","title":"Urban heat exposure","reason":"No land-surface-temperature dataset is in the current inventory."},{"id":"pollution","title":"Environmental pollution","reason":"No measured pollution dataset is in the current inventory."}],
    }
    (OUT / "layer_catalog.json").write_text(json.dumps(catalog, indent=2, allow_nan=False), encoding="utf-8")
    report = {
        "generated_utc":catalog["generated_utc"], "method_version":"0.1", "status":"relative screening; unvalidated",
        "analysis_grid":catalog["grid"], "aoi_valid_cell_count":int(valid.sum()), "weights":WEIGHTS,
        "tertile_thresholds":thresholds, "susceptibility_range":[float(susceptibility[valid].min()),float(susceptibility[valid].max())],
        "inputs":{"flow_accumulation":"HydroSHEDS v1 N00E000, full tile retained","slope":"derived from raw SRTMGL1 HGT zip with 300 m buffer","built_up":"WorldCover 2021 v200 class 50 fraction","population":"WorldPop 2020; separate exposure","rainfall":"CHIRPS v3 monthly 1991-2020; separate context"},
        "layers_written":[x["path"] for x in definitions], "osm_building_features_processed":osm_building_features,
        "weight_sensitivity_plus_minus_0_10":sensitivity,
        "exposure_summary":{
            "population_estimated_count_sum_on_100m_grid":float(np.ma.masked_equal(population,FLOAT_NODATA).sum()),
            "osm_features_processed":osm_building_features,
            "osm_footprint_cell_hits":int(np.sum(building_count[inside])),
            "cells_with_mapped_buildings":int(np.count_nonzero((building_count > 0) & inside)),
            "max_footprints_touching_one_cell":int(np.max(building_count[inside])),
        },
        "known_limits":["Weights are provisional and uncalibrated.","No independent flood inventory is available for validation.","CHIRPS is 0.05-degree monthly rainfall.","OSM building extraction date/provider remain unknown."],
    }
    (OUT / "analysis_report.json").write_text(json.dumps(report, indent=2, allow_nan=False), encoding="utf-8")
    print(f"Built {len(definitions)} map layers on {grid['width']}x{grid['height']} 100 m UTM grid")
    print(f"Susceptibility range: {report['susceptibility_range']}; tertiles: {thresholds}")
    print(f"Catalog: {(OUT / 'layer_catalog.json').relative_to(DATA)}")


if __name__ == "__main__":
    main()
