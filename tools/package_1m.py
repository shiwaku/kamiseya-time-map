"""Build full-map PMTiles for either 1 m estimate on the same registered UTM grid."""
import argparse
import json

import numpy as np
import torch
from rasterio.transform import from_origin

from fetch_sr import RELEASE, WINDOW
from package_sr import write_archive
from prepare_scene import DEST, SCENE
from second_pass_1m import EXTENT, FULL_FILE
from sr_display import RANGE
from train_1m import FACTOR, SEED, STEPS, source
from trial_1m import PAD, color_limit, estimate, load_net, mean10, second_rgb

BLOCK = 160


def render(method):
    direct = method == "direct"
    torch.set_num_threads(4)
    data, missing = source()
    x, y, w, h = EXTENT
    if direct:
        net = load_net()
    else:
        second = np.load(FULL_FILE, mmap_mode="r", allow_pickle=False)
        if second.shape != (4, h * FACTOR, w * FACTOR) or second.dtype != np.float32:
            raise ValueError("Unexpected two-pass image dimensions or type")
    display = np.empty((3, h * FACTOR, w * FACTOR), dtype=np.float32)
    max_error = 0
    # A context margin covers the CNN, interpolation and residual projection.
    # Discard it after each block to avoid visible edges in the map.
    for top in range(0, h, BLOCK):
        bottom = min(h, top + BLOCK)
        u, v = max(0, top - PAD), min(h, bottom + PAD)
        for left in range(0, w, BLOCK):
            right = min(w, left + BLOCK)
            a, b = max(0, left - PAD), min(w, right + PAD)
            inputs = data[:, y+u:y+v, x+a:x+b]
            if direct:
                rgb = estimate(net, inputs)
            else:
                pred = second[:3, u*FACTOR:v*FACTOR, a*FACTOR:b*FACTOR] / RANGE
                rgb = second_rgb(pred, inputs)
            diff = np.abs(mean10(rgb) - inputs[:3])
            if not np.isfinite(diff).all() or diff.max() > 1e-5:
                raise ValueError(f"Invalid prediction at {left}, {top}")
            max_error = max(max_error, float(diff.max()))
            patch = rgb[:, (top-u)*FACTOR:(bottom-u)*FACTOR, (left-a)*FACTOR:(right-a)*FACTOR]
            rgb = color_limit(patch) * RANGE
            mask = missing[y+top:y+bottom, x+left:x+right]
            rgb[:, mask.repeat(FACTOR, 0).repeat(FACTOR, 1)] = np.nan
            display[:, top*FACTOR:bottom*FACTOR, left*FACTOR:right*FACTOR] = rgb
        print(f"{method} {bottom}/{h} rows", flush=True)
    print("Max pre-display reflectance error:", max_error * RANGE, flush=True)
    return display


def main(method):
    scene = json.loads((DEST / "scene.json").read_text(encoding="utf8"))
    if scene["scene"] != SCENE:
        raise ValueError("Check the observation date and source")
    x, y, _, _ = EXTENT
    grid = from_origin(300000 + (WINDOW.col_off + x) * 10, 4000020 - (WINDOW.row_off + y) * 10, 1, 1)
    direct = method == "direct"
    model = ({"model": "Single-scene self-supervised CNN", "seed": SEED, "training_steps": STEPS}
             if direct else {"model": "OpenSR SEN2-SR v1", "revision": RELEASE,
                             "passes": 2, "intermediate_m": [2.5, 4]})
    label = "直接推定" if direct else "2段推定"
    metadata = {"name": f"上瀬谷 2026.12.22 AI 1 m {label}", "attribution": scene["credit"],
                "scene": SCENE, "observation_m": 10, "prediction_m": 1, "method": method, **model,
                "display": "Experimental estimated luminance, interpolated colour. Not observed 1 m detail."}
    path = DEST / f"20261222-{method}.pmtiles"
    write_archive(path, render(method), scene["bounds"], metadata, grid, 17)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("method", choices=["direct", "two-pass"])
    main(parser.parse_args().method)
