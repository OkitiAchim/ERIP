import rasterio
import numpy as np
from pathlib import Path
from project_paths import DATA_ROOT

path = DATA_ROOT / "population" / "nga_pop_2020_CN_100m_R2025A_v1.tif"

with rasterio.open(path) as src:

    valid_count = 0
    total_sum = 0.0
    min_value = float("inf")
    max_value = float("-inf")

    for _, window in src.block_windows(1):

        data = src.read(1, window=window)

        valid = data[data != src.nodata]

        if valid.size == 0:
            continue

        valid_count += valid.size
        total_sum += float(valid.sum())

        block_min = float(valid.min())
        block_max = float(valid.max())

        min_value = min(min_value, block_min)
        max_value = max(max_value, block_max)

    mean_value = total_sum / valid_count

    print("=== WORLDPOP VALUE AUDIT ===")
    print(f"Valid pixels : {valid_count:,}")
    print(f"Total people : {total_sum:,.2f}")
    print(f"Minimum      : {min_value:.4f}")
    print(f"Maximum      : {max_value:.4f}")
    print(f"Mean         : {mean_value:.4f}")
