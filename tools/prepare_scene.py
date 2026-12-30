"""Build the local EPSG:3857 map layer from a verified Copernicus Sentinel-2 TCI asset."""
import hashlib
import json
from pathlib import Path

import numpy as np
import rasterio
from rasterio.transform import from_bounds
from rasterio.warp import reproject, transform_bounds, Resampling

ROOT = Path(__file__).resolve().parents[1]
SCENE = "S2B_T54SUE_20261222T013301_L2A"
EXPECTED = "d0b427a8f08f39ca395c8a294df10b0a75fb05d241d4cd039a939e8681df143d"
SOURCE = ROOT / "data" / "raw" / f"{SCENE}.tif"
DEST = ROOT / "src" / "data"


def main():
    with SOURCE.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != EXPECTED:
            raise ValueError("Unexpected input. Check the scene and its provenance before changing the digest.")
    DEST.mkdir(exist_ok=True, parents=True)
    # Extent includes context for landscape monitors. Web Mercator scale factor at 35.49° ≈ 1.23.
    width, height = 1536, 1024
    cx, cy, res = 15527176, 4230398, 12.3
    extent = (cx-width*res/2, cy-height*res/2, cx+width*res/2, cy+height*res/2)
    bounds = transform_bounds("EPSG:3857", "EPSG:4326", *extent)
    pixels = np.zeros((3, height, width), dtype=np.uint8)
    with rasterio.open(SOURCE) as src:
        assert src.crs.to_epsg() == 32654 and src.res == (10, 10) and src.count == 3
        for band in range(3):
            reproject(rasterio.band(src, band+1), pixels[band],
                      dst_transform=from_bounds(*extent, width, height),
                      dst_crs="EPSG:3857", resampling=Resampling.bilinear)
    missing = (pixels == 0).all(axis=0)
    print("Nodata pixels (black):", missing.sum(), "of", missing.size)
    if missing.mean() > 0.001:
        raise ValueError("Missing source coverage in the map extent.")
    output = DEST / "20261222.webp"
    with rasterio.Env(GDAL_PAM_ENABLED="NO"):
        with rasterio.open(output, "w", driver="WEBP", width=width, height=height,
                           count=3, dtype="uint8", quality=92) as dst:
            dst.write(pixels)
    metadata = {
        "scene": SCENE, "date": "2026-12-22", "pixelSize": 10,
        "source": f"https://earth-search.aws.element84.com/v1/collections/sentinel-2-c1-l2a/items/{SCENE}",
        "bounds": [round(v, 9) for v in bounds],
        "credit": "Contains modified Copernicus Sentinel data 2026",
    }
    (DEST / "scene.json").write_text(json.dumps(metadata, indent=2)+"\n", encoding="utf8")
    print(bounds, output.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
