import geopandas as gpd
from pathlib import Path
from project_paths import DATA_ROOT


DATA_DIR = DATA_ROOT
BASE = DATA_DIR / "osm"

FILES = {
    "Roads": BASE / "akure-south-roads.geojson",
    "Buildings": BASE / "akure-south-buildings.geojson",
    "Infrastructure": BASE / "akure-south-infrastructure.geojson",
}

print("=== AKURE SOUTH OSM VALIDATION ===")


for name, path in FILES.items():

    print()
    print(f"--- {name.upper()} ---")

    gdf = gpd.read_file(path)

    print("File:", path)
    print("Features:", len(gdf))
    print("CRS:", gdf.crs)
    print("Geometry types:")
    print(gdf.geometry.geom_type.value_counts().to_string())

    print("Bounds:", gdf.total_bounds)

    valid = gdf.geometry.is_valid
    empty = gdf.geometry.is_empty

    print("Valid geometries:", int(valid.sum()))
    print("Invalid geometries:", int((~valid).sum()))
    print("Empty geometries:", int(empty.sum()))

    print("Columns:")
    print(list(gdf.columns))

    # Show useful OSM categories
    for column in ["highway", "building", "amenity", "healthcare", "public_transport"]:

        if column in gdf.columns:

            values = gdf[column].dropna()

            print()
            print(f"{column} categories:")

            if len(values) == 0:
                print("None")
            else:
                print(values.value_counts().head(20).to_string())


print()
print("=== OSM VALIDATION COMPLETE ===")
