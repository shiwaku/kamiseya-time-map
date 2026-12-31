"""Local, same-day controls for the super-resolution viewer. No other imagery is used."""
import time

import numpy as np
from scipy.ndimage import gaussian_filter

from fetch_sr import WINDOW, WORK, observations
from infer_sr import MARGIN, SCALE, load_model, predict_dn

# Central 2.56 km square in EPSG:32654, aligned to the original 10 m cells.
WEST, NORTH, SIZE = 361070, 3929630, 256
X = (WEST - 300000) // 10 - WINDOW.col_off
Y = (4000020 - NORTH) // 10 - WINDOW.row_off
PROBES = WORK / "checks"
# The eight outer squares are untouched during display tuning. Their 40 m inputs
# include real margins, but none of the center's scored cells.
OFFSETS = {"center": (0, 0), "nw": (-384, -352), "n": (0, -352), "ne": (384, -352),
           "w": (-384, 0), "e": (384, 0), "sw": (-384, 352), "s": (0, 352), "se": (384, 352)}


def window(array, margin=0, scale=1, site="center"):
    dx, dy = OFFSETS[site]
    x, y = (X+dx)*scale, (Y+dy)*scale
    return array[..., y-margin:y+SIZE*scale+margin, x-margin:x+SIZE*scale+margin]


def block_mean(a):
    c, h, w = a.shape
    return a.reshape(c, h//SCALE, SCALE, w//SCALE, SCALE).mean(axis=(2, 4))


def orient(a, index, inverse=False):
    """Eight exact symmetries of the pixel grid. No interpolation."""
    k = index % 4
    if inverse:
        a = np.rot90(a, -k, axes=(-2, -1))
    if index >= 4:
        a = a[..., ::-1]
    return a if inverse else np.rot90(a, k, axes=(-2, -1))


def controls(dn):
    for site in OFFSETS:
        expanded = window(dn, MARGIN*SCALE, site=site)
        yield f"{site}-box", block_mean(expanded), 1
        yield f"{site}-blur", block_mean(gaussian_filter(expanded, sigma=(0, 1.5, 1.5), radius=6)), 1
    yield "native", window(dn, MARGIN), 8


def main():
    PROBES.mkdir(exist_ok=True)
    raw = observations()
    dn = np.where(raw == 0, 0, raw.astype(np.float32) - 1000)
    model = load_model()
    start = time.monotonic()
    for name, data, count in controls(dn):
        center = data[:, MARGIN:-MARGIN, MARGIN:-MARGIN]
        for i in range(count):
            # Convert back to the original orientation before measuring variation.
            prediction = orient(predict_dn(model, orient(data, i)), i, inverse=True)
            diff = np.max(np.abs(block_mean(prediction) - center))
            if not np.isfinite(diff) or diff > .1:
                raise ValueError(f"Grid alignment or input-scale mismatch: {name} {i} {diff}")
            np.save(PROBES / f"{name}-{i}.npy", prediction / 10000, allow_pickle=False)
            print(f"{name} {i+1}/{count}  max mean delta {diff:g} DN  {time.monotonic()-start:.1f}s", flush=True)


if __name__ == "__main__":
    main()
