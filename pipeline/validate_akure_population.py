import rasterio
import numpy as np
from pathlib import Path
from project_paths import DATA_ROOT

path = DATA_ROOT / "population" / "akure-south-population-2020-100m.tif"

with rasterio.open(path) as src:

    data = src.read(1)

    valid = data[data != src.nodata]

    print("=== AKURE SOUTH POPULATION VALIDATION ===")
    print("File:", path)
    print("Width:", src.width)
    print("Height:", src.height)
    print("CRS:", src.crs)
    print("Resolution:", src.res)
    print("Bounds:", src.bounds)
    print("NoData:", src.nodata)

    print()
    print("Valid pixels:", valid.size)
    print("Minimum population:", float(valid.min()))
    print("Maximum population:", float(valid.max()))
    print("Mean population per pixel:", float(valid.mean()))
    print("Estimated population:", float(valid.sum()))
