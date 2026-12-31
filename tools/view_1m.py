"""Assemble the local viewer from registered, losslessly encoded 1 m display rasters."""
import base64
import io
import json
from pathlib import Path

import numpy as np
from PIL import Image
from rasterio.warp import transform

from probe_sr import WEST, NORTH, window
from review_sr import PLACES
from second_pass_1m import FILE
from sr_display import RANGE
from train_1m import DIR, FACTOR, source
from trial_1m import RESULTS, color_limit, second_rgb


def pack(rgb):
    stream = io.BytesIO()
    Image.fromarray(rgb.transpose(1, 2, 0)).save(stream, format="WEBP", lossless=True, method=3)
    return "data:image/webp;base64," + base64.b64encode(stream.getvalue()).decode("ascii")


def main():
    data, missing = source()
    second = np.load(FILE, mmap_mode="r", allow_pickle=False)
    sharp = color_limit(second_rgb(second / RANGE, window(data)))
    mask = window(missing).repeat(FACTOR, 0).repeat(FACTOR, 1)
    rgb = np.rint(sharp.clip(0, 1)*255).astype(np.uint8)
    rgb[:, mask] = np.array([228, 235, 231])[:, None]
    np.save(DIR / "strong.npy", rgb, allow_pickle=False)
    layers = {key: pack(np.load(DIR / (key + ".npy"), allow_pickle=False))
              for key in ("original", "public", "direct", "strong")}
    places = []
    for name, lon, lat in PLACES:
        east, north = transform("EPSG:4326", "EPSG:32654", [lon], [lat])
        places.append([name, round(east[0] - WEST, 2), round(NORTH - north[0], 2)])
    scores = json.loads((RESULTS/"ai-1m-scores.json").read_text(encoding="utf8"))["summary"]
    params = {"layers": layers, "places": places, "metrics": scores}
    html = Path(__file__).with_name("compare-1m.html").read_text(encoding="utf8")
    path = RESULTS / "ai-1m.html"
    path.write_text(html.replace("/*DATA*/null", json.dumps(params, ensure_ascii=False)), encoding="utf8")
    print(path, path.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
