import shutil
import urllib.request
from pathlib import Path
from project_paths import DATA_ROOT


OUTPUT_DIR = DATA_ROOT / "hydrography"
TILE = "N00E000"  # 0-10°N, 0-10°E; includes Akure South
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128 Safari/537.36"

DOWNLOADS = [
    (
        "flow-direction",
        "https://data.hydrosheds.org/file/"
        "hydrosheds-v1-dir/af_dir_3s/n00e000_dir.zip",
    ),
    (
        "flow-accumulation",
        "https://data.hydrosheds.org/file/"
        "hydrosheds-v1-acc/af_acc_3s/N00E000_acc.zip",
    ),
]

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
print("=== HYDROSHEDS AKURE DOWNLOAD ===")
print("Tile:", TILE)
print("Output:", OUTPUT_DIR)

for product, url in DOWNLOADS:
    destination = OUTPUT_DIR / url.rsplit("/", 1)[-1]
    partial = destination.with_name(destination.name + ".part")
    request = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "*/*"},
    )

    print(f"\nDownloading: {product}")
    print("URL:", url)
    print("Destination:", destination)

    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            with partial.open("wb") as output:
                shutil.copyfileobj(response, output)
        partial.replace(destination)
        print("Download complete:", destination.stat().st_size, "bytes")
    except Exception as error:
        if partial.exists():
            partial.unlink()
        print("DOWNLOAD FAILED:", error)
        raise

print("\n=== DOWNLOAD COMPLETE ===")
for product, url in DOWNLOADS:
    path = OUTPUT_DIR / url.rsplit("/", 1)[-1]
    print(f"{product}: {path.stat().st_size} bytes")
