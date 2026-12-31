"""Fetch only the four 10 m windows and the pinned OpenSR inference release."""
import hashlib
import json
import shutil
from urllib.request import urlopen

import certifi
import numpy as np
import rasterio
from rasterio.windows import Window

from prepare_scene import ROOT, SCENE

WORK = ROOT / "data" / "work" / "sr"
WINDOW = Window(5376, 6560, 1728, 1248)  # Map extent, plus inference and reprojection margins
CHANNELS = ("red", "green", "blue", "nir")
BANDS = ("B04", "B03", "B02", "B08")
WINDOW_HASHES = (
    "d4bcc3729b2f2f73ea7baebbee84a2494f8717ad7dabaf44d6c50984d2cbac70",
    "867c2d4b08802dbb38243ca2dd189232347fdf7d0247cbd6791cb27e9c13b508",
    "584c58c0d195f7d2f95c077cc5309760d3fc7f4bedb8ce5e9e1443ddbd9a4621",
    "be40dde4f8d570aee0a14cc5dd77e2afa31245b5fd4df7ef646421989d9032b1",
)
RELEASE = "b31d2728952cfaa022bd1df92d82a54c23cf4f8f"
MODEL_URL = f"https://huggingface.co/simon-donike/SR-GAN/resolve/{RELEASE}"
ASSET_URL = ("https://e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com/"
             f"sentinel-2-c1-l2a/54/S/UE/2026/12/{SCENE}")
MODEL_HASHES = {
    "config.yaml": "dc07e8fa98288a4ca05c80179d94fd8c6cb08ab40e7d0292d1a98cc5157aae53",
    "inference.ckpt": "0d983a7eb8a7249dbb9d92885947f9e7679e003e757462648951f3144fb53a23",
}


def verify_model():
    for filename, expected in MODEL_HASHES.items():
        with (WORK / filename).open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
                raise ValueError(f"Unexpected OpenSR file: {filename}")


def observations():
    arrays = []
    for band, expected in zip(BANDS, WINDOW_HASHES):
        data = np.load(WORK / f"{band}.npy", allow_pickle=False)
        if (data.shape != (WINDOW.height, WINDOW.width) or data.dtype != np.uint16
                or hashlib.sha256(data).hexdigest() != expected):
            raise ValueError(f"Unexpected input window: {band}")
        arrays.append(data)
    return np.stack(arrays)


def download(url, filename):
    target = WORK / filename
    if not target.exists():
        temp = target.with_suffix(".part")
        with urlopen(url, timeout=120) as response, temp.open("wb") as stream:
            shutil.copyfileobj(response, stream)
        temp.replace(target)


def main():
    WORK.mkdir(parents=True, exist_ok=True)
    for filename in ("LICENSE", "NOTICE.md", "models/sen2-sr/v1/config.yaml",
                     "models/sen2-sr/v1/weights/inference.ckpt"):
        download(f"{MODEL_URL}/{filename}", filename.split("/")[-1])
    verify_model()
    download(f"https://earth-search.aws.element84.com/v1/collections/sentinel-2-c1-l2a/items/{SCENE}", "item.json")
    item = json.loads((WORK / "item.json").read_text(encoding="utf8"))
    if item["id"] != SCENE or item["properties"]["proj:epsg"] != 32654:
        raise ValueError("Wrong observation or CRS")
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY="3",
                      GDAL_HTTP_TIMEOUT="60", GDAL_HTTP_CAINFO=certifi.where()):
        for name, band in zip(CHANNELS, BANDS):
            asset = item["assets"][name]
            spec = asset["raster:bands"][0]
            url = f"{ASSET_URL}/{band}.tif"
            if asset["href"] != url or (asset["gsd"], spec["scale"], spec["offset"], spec["nodata"]) != (10, .0001, -.1, 0):
                raise ValueError(f"Unexpected asset or radiometry: {name}")
            dest = WORK / f"{band}.npy"
            if not dest.exists():
                with rasterio.open(url) as src:
                    if (src.crs.to_epsg() != 32654 or tuple(src.transform)[:6] != (10, 0, 300000, 0, -10, 4000020)
                            or src.dtypes != ("uint16",) or src.nodata != 0):
                        raise ValueError(f"Unexpected georeferencing or format: {band}")
                    data = src.read(1, window=WINDOW)
                np.save(dest, data, allow_pickle=False)
            print(band, dest, flush=True)
    observations()


if __name__ == "__main__":
    main()
