import geopandas as gpd
import rasterio
from rasterio.mask import mask
from pathlib import Path
from project_paths import DATA_ROOT


# --------------------------------------------------
# ERIP — Clip WorldPop Population to Akure South
# --------------------------------------------------

DATA_DIR = DATA_ROOT

population_file = DATA_DIR / "population" / "nga_pop_2020_CN_100m_R2025A_v1.tif"

boundary_file = DATA_DIR / "boundaries" / "akure-south-boundary.geojson"

output_file = DATA_DIR / "population" / "akure-south-population-2020-100m.tif"


print("=== ERIP WORLDPOP CLIP ===")

# Load Akure South boundary
boundary = gpd.read_file(boundary_file)

print("Boundary features:", len(boundary))
print("Boundary CRS:", boundary.crs)

if len(boundary) != 1:
    raise ValueError("Expected exactly one Akure South boundary.")

# Open WorldPop raster
with rasterio.open(population_file) as src:

    print("Population CRS:", src.crs)
    print("Population resolution:", src.res)
    print("Population NoData:", src.nodata)

    # Make sure boundary and raster use the same CRS
    boundary = boundary.to_crs(src.crs)

    # Extract polygon geometry
    shapes = [boundary.geometry.iloc[0]]

    # Clip raster
    clipped, transform = mask(
        src,
        shapes,
        crop=True,
        nodata=src.nodata
    )

    # Copy source metadata
    metadata = src.meta.copy()

    # Update metadata for clipped raster
    metadata.update({
        "height": clipped.shape[1],
        "width": clipped.shape[2],
        "transform": transform,
        "crs": src.crs,
        "nodata": src.nodata,
        "compress": "lzw"
    })

    # Write clipped raster
    with rasterio.open(output_file, "w", **metadata) as dst:
        dst.write(clipped)


print()
print("=== CLIP COMPLETE ===")
print("Output:", output_file)
print("Rows:", clipped.shape[1])
print("Columns:", clipped.shape[2])
print("Bands:", clipped.shape[0])
print("Resolution:", transform.a, abs(transform.e))
