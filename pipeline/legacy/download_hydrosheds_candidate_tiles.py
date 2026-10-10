import re
import os
import urllib.request
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[2]
OUTPUT_DIR = Path(os.environ.get("ERIP_DATA_DIR", PROJECT_ROOT / "data")).resolve() / "hydrography"

DOWNLOAD_PAGE = "https://www.hydrosheds.org/hydrosheds-core-downloads"

TILE = "N00E005"


print("=== HYDROSHEDS DOWNLOAD SETUP ===")
print("Study tile:", TILE)
print("Output directory:", OUTPUT_DIR)

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


# ---------------------------------------------------------
# Download the official HydroSHEDS download page
# ---------------------------------------------------------

print()
print("Reading official HydroSHEDS download page...")

request = urllib.request.Request(
    DOWNLOAD_PAGE,
    headers={
        "User-Agent": "ERIP Environmental Risk Intelligence Platform"
    },
)

with urllib.request.urlopen(request, timeout=60) as response:
    html = response.read().decode("utf-8", errors="ignore")


print("HydroSHEDS page loaded.")


# ---------------------------------------------------------
# Find links associated with the N00E005 tile
# ---------------------------------------------------------

print()
print("Searching for N00E005 download links...")


# Look for URLs containing the HydroSHEDS data domain
urls = re.findall(
    r'https?://data\.hydrosheds\.org/[^"\'>\s]+',
    html,
)

urls = list(dict.fromkeys(urls))


print("HydroSHEDS data links found:", len(urls))


tile_links = [
    url for url in urls
    if TILE.lower() in url.lower()
]


print("N00E005 links found:", len(tile_links))


for url in tile_links:
    print(url)


# ---------------------------------------------------------
# Check whether the page exposes the required tile links
# ---------------------------------------------------------

if not tile_links:

    print()
    print("No N00E005 tile links were exposed in the page HTML.")
    print()
    print("The HydroSHEDS website loads the individual tile")
    print("download tree dynamically, so we will not guess")
    print("the download URL.")
    print()
    print("No files were downloaded.")

    raise SystemExit


# ---------------------------------------------------------
# Download matching DIR / ACC products
# ---------------------------------------------------------

required = []

for url in tile_links:

    lower = url.lower()

    if "dir" in lower and "3s" in lower:
        required.append(("flow-direction", url))

    elif "acc" in lower and "3s" in lower:
        required.append(("flow-accumulation", url))


if not required:

    print()
    print("N00E005 was found, but no 3-arc-second DIR/ACC")
    print("links were exposed.")
    print("No files were downloaded.")

    raise SystemExit


print()
print("Required products found:")

for name, url in required:
    print()
    print(name)
    print(url)


# ---------------------------------------------------------
# Download files
# ---------------------------------------------------------

for name, url in required:

    filename = url.split("/")[-1]
    output_path = OUTPUT_DIR / filename

    print()
    print("Downloading:", name)
    print("URL:", url)
    print("Saving to:", output_path)

    urllib.request.urlretrieve(
        url,
        output_path
    )

    print("Download complete:", output_path)


print()
print("=== HYDROSHEDS DOWNLOAD COMPLETE ===")
