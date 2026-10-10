"""Shared paths for ERIP geospatial processing scripts."""

from __future__ import annotations

import os
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA_ROOT = Path(os.environ.get("ERIP_DATA_DIR", PROJECT_ROOT / "data")).resolve()
