import json
import urllib.request
import urllib.parse
from pathlib import Path

import geopandas as gpd
from project_paths import DATA_ROOT


DATA_DIR = DATA_ROOT
BOUNDARY_PATH = DATA_DIR / "boundaries" / "akure-south-boundary.geojson"
OUTPUT_DIR = DATA_DIR / "osm"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

OVERPASS_URL = "https://overpass-api.de/api/interpreter"


# ---------------------------------------------------------
# 1. Load Akure South boundary
# ---------------------------------------------------------

boundary = gpd.read_file(BOUNDARY_PATH)

if len(boundary) != 1:
    raise ValueError(f"Expected exactly 1 boundary feature, found {len(boundary)}")

boundary = boundary.to_crs("EPSG:4326")

minx, miny, maxx, maxy = boundary.total_bounds

print("=== AKURE SOUTH OSM EXTRACTION ===")
print("Boundary bounds:")
print("West:", minx)
print("South:", miny)
print("East:", maxx)
print("North:", maxy)


# ---------------------------------------------------------
# 2. Build Overpass query
# ---------------------------------------------------------

query = f"""
[out:json][timeout:300];

(
  way["highway"]({miny},{minx},{maxy},{maxx});
  way["building"]({miny},{minx},{maxy},{maxx});

  node["amenity"]({miny},{minx},{maxy},{maxx});
  way["amenity"]({miny},{minx},{maxy},{maxx});
  relation["amenity"]({miny},{minx},{maxy},{maxx});

  node["healthcare"]({miny},{minx},{maxy},{maxx});
  way["healthcare"]({miny},{minx},{maxy},{maxx});
  relation["healthcare"]({miny},{minx},{maxy},{maxx});

  node["public_transport"]({miny},{minx},{maxy},{maxx});
  way["public_transport"]({miny},{minx},{maxy},{maxx});
);

out geom;
"""


# ---------------------------------------------------------
# 3. Send query to Overpass
# ---------------------------------------------------------

print()
print("Querying OpenStreetMap Overpass API...")
print("This may take a few minutes.")

data = urllib.parse.urlencode({"data": query}).encode("utf-8")

request = urllib.request.Request(
    OVERPASS_URL,
    data=data,
    headers={"User-Agent": "ERIP Environmental Risk Intelligence Platform"},
)

with urllib.request.urlopen(request, timeout=360) as response:
    result = json.load(response)

elements = result.get("elements", [])

print("OSM elements returned:", len(elements))


# ---------------------------------------------------------
# 4. Save raw Overpass response
# ---------------------------------------------------------

raw_path = OUTPUT_DIR / "akure-south-osm-raw.json"

with open(raw_path, "w", encoding="utf-8") as f:
    json.dump(result, f)

print("Raw OSM data saved:", raw_path)


# ---------------------------------------------------------
# 5. Convert OSM elements to GeoJSON
# ---------------------------------------------------------

features = []

for element in elements:

    tags = element.get("tags", {})
    geometry = element.get("geometry")

    if not geometry:
        continue

    element_type = element.get("type")
    element_id = element.get("id")

    if element_type == "node":
        lat = element.get("lat")
        lon = element.get("lon")

        if lat is None or lon is None:
            continue

        feature = {
            "type": "Feature",
            "properties": {
                "osm_id": f"node/{element_id}",
                **tags,
            },
            "geometry": {
                "type": "Point",
                "coordinates": [lon, lat],
            },
        }

        features.append(feature)

    elif element_type == "way":

        coordinates = [
            [point["lon"], point["lat"]]
            for point in geometry
            if "lon" in point and "lat" in point
        ]

        if len(coordinates) < 2:
            continue

        highway = tags.get("highway")
        building = tags.get("building")

        if building and coordinates[0] == coordinates[-1]:
            geometry_type = "Polygon"
            geometry_data = [coordinates]
        else:
            geometry_type = "LineString"
            geometry_data = coordinates

        feature = {
            "type": "Feature",
            "properties": {
                "osm_id": f"way/{element_id}",
                **tags,
            },
            "geometry": {
                "type": geometry_type,
                "coordinates": geometry_data,
            },
        }

        features.append(feature)


# ---------------------------------------------------------
# 6. Create GeoDataFrame
# ---------------------------------------------------------

if not features:
    raise RuntimeError("No usable OSM features were returned.")

geojson = {
    "type": "FeatureCollection",
    "features": features,
}

all_gdf = gpd.GeoDataFrame.from_features(
    geojson,
    crs="EPSG:4326",
)


print()
print("Converted features:", len(all_gdf))


# ---------------------------------------------------------
# 7. Clip to actual Akure South polygon
# ---------------------------------------------------------

print("Clipping OSM features to Akure South boundary...")

# Keep only features whose geometry intersects the boundary.
all_gdf = gpd.clip(all_gdf, boundary)


# ---------------------------------------------------------
# 8. Separate infrastructure layers
# ---------------------------------------------------------

roads = all_gdf[
    all_gdf["highway"].notna()
].copy()

buildings = all_gdf[
    all_gdf["building"].notna()
].copy()

infrastructure = all_gdf[
    (
        all_gdf["amenity"].notna()
        | all_gdf["healthcare"].notna()
        | all_gdf["public_transport"].notna()
    )
].copy()


# ---------------------------------------------------------
# 9. Save outputs
# ---------------------------------------------------------

roads_path = OUTPUT_DIR / "akure-south-roads.geojson"
buildings_path = OUTPUT_DIR / "akure-south-buildings.geojson"
infrastructure_path = OUTPUT_DIR / "akure-south-infrastructure.geojson"

roads.to_file(roads_path, driver="GeoJSON")
buildings.to_file(buildings_path, driver="GeoJSON")
infrastructure.to_file(infrastructure_path, driver="GeoJSON")


# ---------------------------------------------------------
# 10. Report results
# ---------------------------------------------------------

print()
print("=== OSM EXTRACTION COMPLETE ===")

print("Road features:", len(roads))
print("Building features:", len(buildings))
print("Infrastructure features:", len(infrastructure))

print()
print("Roads:", roads_path)
print("Buildings:", buildings_path)
print("Infrastructure:", infrastructure_path)
