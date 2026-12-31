"""Optional stress test: apply OpenSR a second time on a 4 m intermediate grid.

This input is outside the pretrained model's native domain. Never treat extra texture as evidence.
"""
import argparse
import time

import numpy as np
import torch
from torch.nn import functional as F

from fetch_sr import WINDOW, observations
from infer_sr import MARGIN, OUTPUT, SCALE, check_prediction, load_model, predict_dn, slices
from probe_sr import SIZE, X, Y
from train_1m import DIR, FACTOR

FILE = DIR / "second-pass.npy"
FULL_FILE = DIR / "second-pass-map.npy"
# A 1 m UTM grid registered to the trial's 4 m input phase, with a buffer
# around the published map. Coordinates below are in the 10 m input window.
MARGIN_CELLS = 51
EXTENT = (MARGIN_CELLS, MARGIN_CELLS, int(WINDOW.width) - 2*MARGIN_CELLS,
          int(WINDOW.height) - 2*MARGIN_CELLS)


def main(full=False, device="cpu"):
    DIR.mkdir(exist_ok=True)
    net = load_model().to(device)
    raw = np.load(OUTPUT, mmap_mode="r", allow_pickle=False)
    check_prediction(raw, observations())
    x, y, w, h = EXTENT if full else (X, Y, SIZE, SIZE)
    path = FULL_FILE if full else FILE
    width, height = w*FACTOR//SCALE, h*FACTOR//SCALE
    # 24 x 4 m does not land on a 2.5 m grid. Use a full 120 m halo before cropping.
    halo = 120
    pad = halo // 10
    first = raw[:, (y-pad)*SCALE:(y+h+pad)*SCALE, (x-pad)*SCALE:(x+w+pad)*SCALE]
    values = torch.from_numpy(np.nan_to_num(first))[None]
    valid = torch.from_numpy(np.isfinite(first[:1]).astype("float32"))[None]
    size = height + 2*(halo//4), width + 2*(halo//4)
    def reduce(a):
        return F.interpolate(a, size=size, mode="bilinear", align_corners=False, antialias=True)
    partial = reduce(values) / reduce(valid).clamp_min(.01)
    trim = halo//4 - MARGIN
    padded = partial[0, :, trim:-trim, trim:-trim].numpy() * 10000
    estimate = np.zeros((4, h*FACTOR, w*FACTOR), np.float32)
    rows = list(slices(height))
    cols = list(slices(width))
    print(device, len(rows)*len(cols), "windows", estimate.shape, flush=True)
    started = time.monotonic()
    for n, (ys, yd, wy) in enumerate(rows, 1):
        for xs, xd, wx in cols:
            pred = predict_dn(net, padded[:, ys, xs])
            estimate[:, yd, xd] += pred * (wy[:, None] * wx[None, :])
        print(f"{n}/{len(rows)} strips  {time.monotonic()-started:.1f}s", flush=True)
    estimate /= 10000
    target = padded[:, MARGIN:-MARGIN, MARGIN:-MARGIN] / 10000
    diff = np.abs(estimate.reshape(4, height, SCALE, width, SCALE).mean((2,4))-target)
    if not np.isfinite(estimate).all() or diff.max() > 1e-5:
        raise ValueError("Second pass misaligned with the intermediate grid")
    temp = path.with_suffix(".part.npy")
    np.save(temp, estimate, allow_pickle=False)
    temp.replace(path)
    print(path, "max delta at the 4 m intermediate scale", diff.max())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--map", action="store_true", help="Process the full map instead of the central trial")
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    args = parser.parse_args()
    main(args.map, args.device)
