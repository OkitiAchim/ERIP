import geopandas as gpd
from pathlib import Path
from project_paths import DATA_ROOT

# --------------------------------------------------
# ERIP — Extract Akure South Boundary
# --------------------------------------------------

DATA_DIR = DATA_ROOT
BOUNDARY_DIR = DATA_DIR / "boundaries"

input_file = BOUNDARY_DIR / "nigeria-administrative-boundaries.geojson"

output_file = BOUNDARY_DIR / "akure-south-boundary.geojson"

# Load official UN SALB boundary dataset
gdf = gpd.read_file(input_file)

print("=== NIGERIA BOUNDARY DATASET ===")
print("Features:", len(gdf))
print("CRS:", gdf.crs)
print("Columns:")
print(list(gdf.columns))

# Find Akure South
akure = gdf[
    (gdf["adm1nm"].str.strip().str.lower() == "ondo") &
    (gdf["adm2nm"].str.strip().str.lower() == "akure south")
].copy()

print()
print("=== AKURE SOUTH SEARCH ===")
print("Matching features:", len(akure))

if len(akure) != 1:
    raise ValueError(
        f"Expected exactly 1 Akure South feature, found {len(akure)}"
    )

# Ensure WGS84
if akure.crs is None:
    raise ValueError("Boundary dataset has no CRS.")

akure = akure.to_crs("EPSG:4326")

# Validate geometry
geometry = akure.geometry.iloc[0]

print("Geometry type:", geometry.geom_type)
print("Geometry valid:", geometry.is_valid)

if not geometry.is_valid:
    raise ValueError("Akure South geometry is invalid.")

# Save
akure.to_file(
    output_file,
    driver="GeoJSON"
)

print()
print("=== OUTPUT ===")
print("Saved:", output_file)
print("CRS:", akure.crs)
print("Geometry:", geometry.geom_type)
print("Bounds:", geometry.bounds)
print()
print("Akure South boundary extraction successful.")
