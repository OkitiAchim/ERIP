"""Prepare source datasets for the ERIP Akure South MVP.

Keeps source files untouched, clips raster inputs to the canonical AOI without
changing native CRS/resolution, and writes a machine-readable audit manifest.
HydroSHEDS flow rasters are validated but intentionally kept whole so upstream
flow context is not cut at the administrative boundary.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import rasterio
from rasterio.mask import mask
from project_paths import DATA_ROOT

DATA = DATA_ROOT
AOI_PATH = DATA / "boundaries" / "akure-south-boundary.geojson"
OUT = DATA / "processed" / "akure-south"
RAINFALL_DIR = DATA / "rainfall" / "CHIRPS_v3_monthly_1991_2020"

SOURCES = {
    "landcover": DATA / "landcover" / "ESA_WorldCover_10m_2021_v200_N06E003_Map.tif",
    "population": DATA / "population" / "nga_pop_2020_CN_100m_R2025A_v1.tif",
    "elevation": DATA / "topography" / "akure-south-srtm-30m.tif",
    "flow_direction": DATA / "hydrography" / "N00E000" / "n00e000_dir.tif",
    "flow_accumulation": DATA / "hydrography" / "N00E000" / "N00E000_acc.tif",
}
OUTPUT_NAMES = {
    "landcover": "landcover_esa_worldcover_2021_10m.tif",
    "population": "population_worldpop_2020_100m.tif",
    "elevation": "elevation_srtm_30m.tif",
}


def coord_bounds(value, acc=None):
    """Return WGS84 minx,miny,maxx,maxy from nested GeoJSON coordinates."""
    if acc is None:
        acc = [float("inf"), float("inf"), float("-inf"), float("-inf")]
    if (isinstance(value, list) and len(value) >= 2
            and isinstance(value[0], (int, float))
            and isinstance(value[1], (int, float))):
        acc[0] = min(acc[0], value[0])
        acc[1] = min(acc[1], value[1])
        acc[2] = max(acc[2], value[0])
        acc[3] = max(acc[3], value[1])
    elif isinstance(value, list):
        for item in value:
            coord_bounds(item, acc)
    return acc


def load_aoi():
    if not AOI_PATH.exists():
        raise FileNotFoundError(f"AOI boundary not found: {AOI_PATH}")
    document = json.loads(AOI_PATH.read_text(encoding="utf-8-sig"))
    features = document.get("features", [])
    if len(features) != 1:
        raise ValueError(f"Expected one Akure South feature, found {len(features)}")
    feature = features[0]
    if feature.get("properties", {}).get("adm2nm") != "Akure South":
        raise ValueError("The configured AOI is not Akure South")
    geometry = feature.get("geometry")
    if not geometry or geometry.get("type") not in ("Polygon", "MultiPolygon"):
        raise ValueError("Akure South AOI must be a Polygon or MultiPolygon")
    bounds = coord_bounds(geometry.get("coordinates"))
    if any(v == float("inf") or v == float("-inf") for v in bounds):
        raise ValueError("Akure South AOI has no valid coordinates")
    return geometry, bounds


def raster_metadata(path: Path) -> dict:
    with rasterio.open(path) as src:
        bounds = src.bounds
        transform = src.transform
        return {
            "path": str(path.relative_to(DATA)),
            "crs": src.crs.to_string() if src.crs else None,
            "epsg": src.crs.to_epsg() if src.crs else None,
            "width": src.width,
            "height": src.height,
            "band_count": src.count,
            "dtype": list(src.dtypes),
            "nodata": src.nodata,
            "resolution": [abs(transform.a), abs(transform.e)],
            "bounds": [bounds.left, bounds.bottom, bounds.right, bounds.top],
            "file_bytes": path.stat().st_size,
        }


def assert_covered(metadata: dict, aoi_bounds) -> None:
    left, bottom, right, top = metadata["bounds"]
    aoi_left, aoi_bottom, aoi_right, aoi_top = aoi_bounds
    tolerance = 1e-7
    if not (left - tolerance <= aoi_left and bottom - tolerance <= aoi_bottom
            and right + tolerance >= aoi_right and top + tolerance >= aoi_top):
        raise ValueError(
            f"AOI bounds {tuple(aoi_bounds)} are not fully covered by "
            f"{metadata['path']} bounds {tuple(metadata['bounds'])}"
        )


def clip_raster(source: Path, output: Path, aoi_geometry: dict, aoi_bounds) -> dict:
    if not source.exists():
        raise FileNotFoundError(f"Input raster not found: {source}")
    output.parent.mkdir(parents=True, exist_ok=True)
    with rasterio.open(source) as src:
        if src.crs is None or src.crs.to_epsg() != 4326:
            raise ValueError(f"Expected EPSG:4326 raster for native-grid clipping: {source}")
        source_metadata = raster_metadata(source)
        assert_covered(source_metadata, aoi_bounds)
        nodata = src.nodata
        if nodata is None:
            nodata = -9999.0 if src.dtypes[0].startswith("float") else 0
        clipped, transform = mask(
            src,
            [aoi_geometry],
            crop=True,
            all_touched=False,
            filled=True,
            nodata=nodata,
        )
        profile = src.profile.copy()
        profile.update(
            driver="GTiff",
            height=clipped.shape[1],
            width=clipped.shape[2],
            transform=transform,
            nodata=nodata,
            compress="DEFLATE",
            zlevel=6,
            tiled=True,
            blockxsize=256,
            blockysize=256,
        )
        with rasterio.open(output, "w", **profile) as dst:
            dst.write(clipped)
            dst.update_tags(
                ERIP_AOI="Akure South LGA",
                ERIP_SOURCE=source.name,
                ERIP_PROCESS="masked to canonical AOI; native CRS and resolution retained",
            )
    result = raster_metadata(output)
    result["source"] = str(source.relative_to(DATA))
    result["clip_method"] = "AOI polygon; native grid retained"
    return result


def rainfall_inputs() -> list[Path]:
    files = sorted(RAINFALL_DIR.glob("chirps-v3.0.*.tif"))
    expected = [
        f"chirps-v3.0.{year}.{month:02d}.tif"
        for year in range(1991, 2021)
        for month in range(1, 13)
    ]
    actual = [path.name for path in files]
    if actual != expected:
        missing = sorted(set(expected) - set(actual))
        extra = sorted(set(actual) - set(expected))
        raise ValueError(
            f"CHIRPS series is incomplete; missing={missing[:5]}, extra={extra[:5]}"
        )
    return files


def main() -> None:
    aoi_geometry, aoi_bounds = load_aoi()
    OUT.mkdir(parents=True, exist_ok=True)

    source_audit = {}
    for key, path in SOURCES.items():
        if not path.exists():
            raise FileNotFoundError(f"Required {key} raster not found: {path}")
        meta = raster_metadata(path)
        if meta["epsg"] != 4326:
            raise ValueError(f"Expected EPSG:4326 source raster: {path}")
        assert_covered(meta, aoi_bounds)
        source_audit[key] = meta

    outputs = []
    rasters_out = OUT / "rasters"
    for key in ("landcover", "population", "elevation"):
        destination = rasters_out / OUTPUT_NAMES[key]
        outputs.append({
            "dataset": key,
            **clip_raster(SOURCES[key], destination, aoi_geometry, aoi_bounds),
        })
        print(f"Prepared {key}: {destination.relative_to(DATA)}")

    months = rainfall_inputs()
    rain_out = OUT / "rainfall"
    for index, source in enumerate(months, start=1):
        destination = rain_out / source.name
        outputs.append({
            "dataset": "rainfall",
            **clip_raster(source, destination, aoi_geometry, aoi_bounds),
        })
        if index % 12 == 0 or index == len(months):
            print(f"Prepared CHIRPS months: {index}/{len(months)}")

    vector_sources = [
        "data/boundaries/akure-south-boundary.geojson",
        "data/osm/akure-south-buildings.geojson",
        "data/osm/akure-south-roads.geojson",
        "data/osm/akure-south-infrastructure.geojson",
    ]
    missing_vectors = [p for p in vector_sources if not (DATA / Path(p).relative_to("data")).exists()]
    if missing_vectors:
        raise FileNotFoundError(f"Missing vector sources: {missing_vectors}")

    manifest = {
        "project": "ERIP",
        "study_area": "Akure South LGA",
        "aoi_source": str(AOI_PATH.relative_to(DATA)),
        "aoi_crs": "EPSG:4326",
        "aoi_bounds_wgs84": aoi_bounds,
        "generated_utc": datetime.now(timezone.utc).isoformat(),
        "preparation_policy": {
            "preserve_source_files": True,
            "preserve_native_crs_and_resolution": True,
            "raster_clip": "Akure South polygon; no resampling",
            "hydrosheds": "validate full tile and keep full tile; do not cut flow context at LGA boundary",
            "web_map_crs": "EPSG:4326 source products; frontend may reproject for display",
            "analysis_crs": "EPSG:32631 for metric area/distance calculations when needed",
        },
        "source_rasters": source_audit,
        "vector_sources": vector_sources,
        "outputs": outputs,
    }
    manifest_path = OUT / "manifest.json"
    manifest_path.write_text(
        json.dumps(manifest, indent=2, allow_nan=False), encoding="utf-8"
    )
    print(f"\nPreparation complete: {len(outputs)} raster outputs")
    print(f"Manifest: {manifest_path.relative_to(DATA)}")


if __name__ == "__main__":
    main()
