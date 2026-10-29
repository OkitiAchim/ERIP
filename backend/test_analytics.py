"""Numerical regression checks for NoData, AOI masks and exposure denominators."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import analytics
import numpy as np
import rasterio
from rasterio.transform import from_origin


class AnalyticsTests(unittest.TestCase):
    def test_histogram_keeps_zeros_and_excludes_nonfinite(self):
        result = analytics.summarize(np.array([0, 0, 2, 4, np.nan, np.inf]))
        self.assertEqual(result["valid_cells"], 4)
        self.assertEqual(result["sum"], 6)
        self.assertEqual(result["median"], 1)
        self.assertEqual(sum(row["count"] for row in result["histogram"]), 4)
        self.assertAlmostEqual(sum(row["percent"] for row in result["histogram"]), 100)

    def test_empty_and_constant_rasters(self):
        self.assertEqual(analytics.summarize(np.array([np.nan]))["status"], "no_valid_data")
        result = analytics.summarize(np.zeros(5))
        self.assertEqual(result["nonzero_cells"], 0)
        self.assertEqual(result["min"], result["max"])
        self.assertEqual(sum(row["count"] for row in result["histogram"]), 5)

    def test_aoi_mask_and_nodata_coverage(self):
        with tempfile.TemporaryDirectory() as directory:
            with rasterio.open(Path(directory) / "test.tif", "w", driver="GTiff", height=2, width=3, count=1,
                               dtype="float32", crs="EPSG:4326", transform=from_origin(0, 2, 1, 1), nodata=-9999) as dst:
                dst.write(np.array([[0, -9999, 99], [2, 4, 99]], dtype=np.float32), 1)
            boundary = {"type": "Polygon", "coordinates": [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]]}
            with patch.object(analytics, "ANALYSIS", Path(directory)):
                stats, _ = analytics.load_layer({"path": "test.tif"}, [boundary])
            self.assertEqual(stats["aoi_grid_cells"], 4)
            self.assertEqual(stats["valid_cells"], 3)
            self.assertEqual(stats["coverage_percent"], 75)
            self.assertEqual(stats["sum"], 6)

    def test_relative_classes_use_joint_valid_population_and_threshold_ties(self):
        crs = rasterio.crs.CRS.from_epsg(32631)
        transform = from_origin(0, 100, 100, 100)
        score = np.array([[0.2, 0.4, 0.6, 0.8]])
        valid = np.ones_like(score, dtype=bool)
        population = np.array([[10, 0, np.nan, 30]])
        grids = {"susceptibility": (score, valid, crs, transform),
                 "population": (population, np.isfinite(population), crs, transform)}
        result = analytics.relative_classes({"class_thresholds_tertiles": [0.4, 0.6]}, grids)
        self.assertEqual([row["cells"] for row in result["rows"]], [2, 1, 1])
        self.assertEqual([row["population_estimate"] for row in result["rows"]], [10, 0, 30])
        self.assertEqual(result["population_on_common_grid"], 40)
        self.assertEqual(result["population_coverage_percent"], 75)
        self.assertEqual(result["rows"][2]["population_percent"], 75)
        grids["population"] = (population, np.isfinite(population), crs, from_origin(1, 100, 100, 100))
        self.assertIsNone(analytics.relative_classes({"class_thresholds_tertiles": [0.4, 0.6]}, grids)["population_on_common_grid"])


if __name__ == "__main__":
    unittest.main()
