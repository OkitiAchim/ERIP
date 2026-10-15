"""Clip the cached rainfall PNG to the Akure South polygon at API startup."""
from __future__ import annotations

import json
import os
from pathlib import Path

import numpy as np
import rasterio
from rasterio.enums import ColorInterp
from rasterio.features import geometry_mask
from rasterio.transform import Affine, from_bounds


DATA_ROOT = Path(os.environ.get("ERIP_DATA_DIR", "")).resolve()
ANALYSIS = DATA_ROOT / "processed" / "akure-south" / "analysis"
CATALOG_PATH = ANALYSIS / "layer_catalog.json"
BOUNDARY_PATH = DATA_ROOT / "boundaries" / "akure-south-boundary.geojson"
RAINFALL_RASTER_PATH = ANALYSIS / "rainfall_mean_annual_mm_1991_2020.tif"


def main() -> None:
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    boundary = json.loads(BOUNDARY_PATH.read_text(encoding="utf-8"))
    features = boundary.get("features", [])
    if len(features) != 1:
        raise ValueError("Expected exactly one Akure South boundary feature")
    geometry = features[0]["geometry"]
    layer = next((item for item in catalog.get("layers", []) if item.get("id") == "rainfall"), None)
    if layer is None or not layer.get("preview") or not layer.get("image_bounds"):
        raise ValueError("Rainfall preview metadata is missing from the layer catalog")

    preview_path = (ANALYSIS / "previews" / layer["preview"]).resolve()
    if not preview_path.is_relative_to(ANALYSIS.resolve()):
        raise ValueError("Rainfall preview path must stay within the analysis directory")

    bounds = layer["image_bounds"]
    coordinates = [point for point in bounds if isinstance(point, list) and len(point) >= 2]
    if len(coordinates) < 4:
        raise ValueError("Rainfall image bounds are invalid")
    left = min(point[0] for point in coordinates)
    bottom = min(point[1] for point in coordinates)
    right = max(point[0] for point in coordinates)
    top = max(point[1] for point in coordinates)

    with rasterio.open(RAINFALL_RASTER_PATH, "r+") as rainfall:
        values = rainfall.read(1)
        raster_width, raster_height = rainfall.width, rainfall.height
        raster_inside = geometry_mask(
            [geometry],
            out_shape=(rainfall.height, rainfall.width),
            transform=rainfall.transform,
            invert=True,
        )
        values[~raster_inside] = rainfall.nodata
        rainfall.write(values, 1)

    with rasterio.open(preview_path) as source:
        if source.count != 4 or source.dtypes[0] != "uint8":
            raise ValueError("Rainfall preview must be an 8-bit RGBA PNG")
        alpha_band = next(
            (index for index, color in enumerate(source.colorinterp, start=1) if color == ColorInterp.alpha),
            None,
        )
        if alpha_band is None:
            raise ValueError("Rainfall preview has no alpha channel to mask")
        width, height = source.width, source.height
        transform = from_bounds(left, bottom, right, top, width, height)
        pixels = source.read()
        profile = source.profile.copy()
        colorinterp = source.colorinterp

    if width < raster_width * 8 and height < raster_height * 8:
        # Enlarge only the alpha mask grid; nearest-neighbor repeats source cells unchanged.
        clip_scale = 32
        pixels = np.repeat(np.repeat(pixels, clip_scale, axis=1), clip_scale, axis=2)
        width *= clip_scale
        height *= clip_scale
        # Keep the enlarged mask pixels aligned to the same geographic extent.
        transform = transform * Affine.scale(1 / clip_scale, 1 / clip_scale)
    inside = geometry_mask(
        [geometry],
        out_shape=(height, width),
        transform=transform,
        invert=True,
    )
    pixels[alpha_band - 1, ~inside] = 0
    alpha = pixels[alpha_band - 1]
    visible = alpha > 0
    visible_alpha = alpha[visible].astype(np.float32)
    if visible_alpha.size and visible_alpha.max() < 255:
        # Restyle cached low-opacity previews using the high-contrast rainfall ramp.
        spread = float(visible_alpha.max() - visible_alpha.min())
        intensity = (visible_alpha - visible_alpha.min()) / spread if spread else np.zeros_like(visible_alpha)
        knots = np.array([0.0, 0.5, 1.0])
        colors = np.array([[0, 229, 255], [56, 189, 248], [240, 249, 255]])
        for channel in range(3):
            pixels[channel, visible] = np.interp(intensity, knots, colors[:, channel]).astype(np.uint8)
    alpha[visible] = 255
    profile.update(width=width, height=height)

    with rasterio.open(preview_path, "w", **profile) as destination:
        destination.write(pixels)
        destination.colorinterp = colorinterp

    print(
        f"Masked {int((~raster_inside).sum())} rainfall grid cells and "
        f"{int((~inside).sum())} preview pixels outside the Akure South boundary; "
        f"retained {int(visible.sum())} visible pixels inside it."
    )


if __name__ == "__main__":
    main()
