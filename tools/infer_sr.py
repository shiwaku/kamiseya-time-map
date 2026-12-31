"""Run OpenSR on the native UTM grid. The float predictions stay outside Git."""
import os
import time

import numpy as np

from fetch_sr import WORK, observations, verify_model

SCALE = 4
CORE = 192
MARGIN = 24
BLEND = 12
OUTPUT = WORK / "sen2-sr.npy"


def slices(length):
    """Each model call has context beyond its output and a shared strip at seams."""
    for start in range(0, length, CORE):
        end = min(length, start + CORE)
        lo, hi = max(0, start - BLEND), min(length, end + BLEND)
        weight = np.ones(hi - lo, dtype=np.float32)
        ramp = (np.arange(2 * BLEND, dtype=np.float32) + .5) / (2 * BLEND)
        if lo:
            weight[:len(ramp)] = ramp
        if hi < length:
            weight[-len(ramp):] = ramp[::-1]
        # A single weight per 10 m cell preserves its mean under blending.
        src = slice(lo, hi + 2 * MARGIN)
        dst = slice(lo * SCALE, hi * SCALE)
        yield src, dst, weight.repeat(SCALE)


def check_prediction(estimate, raw):
    """Catch bad masks, stale cached predictions and grid/scale mistakes before export."""
    _, height, width = raw.shape
    if estimate.shape != (4, height * SCALE, width * SCALE) or estimate.dtype != np.float32:
        raise ValueError("Wrong shape or format for OpenSR predictions")
    missing = (raw == 0).any(axis=0)
    blocks = estimate.reshape(4, height, SCALE, width, SCALE)
    means = blocks.mean(axis=(2, 4))
    if not np.isnan(blocks.transpose(1, 3, 0, 2, 4)[missing]).all():
        raise ValueError("Predictions cover missing observations")
    observed = (raw[:, ~missing].astype(np.float32) - 1000) / 10000
    errors = np.abs(means[:, ~missing] - observed)
    print("Valid 10 m cells:", (~missing).sum(), "masked:", missing.sum())
    print("Reflectance |error|, mean / max:", errors.mean(), errors.max())
    if not np.isfinite(errors).all() or errors.max() > 1e-5:
        raise ValueError("Predictions are inconsistent with the 10 m measurements")


def load_model():
    verify_model()
    os.environ.setdefault("MPLCONFIGDIR", str(WORK / "mpl"))
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    os.environ.setdefault("WANDB_MODE", "disabled")
    import torch
    from opensr_srgan import load_from_config

    torch.set_num_threads(min(6, os.cpu_count() or 1))
    return load_from_config(WORK / "config.yaml", WORK / "inference.ckpt",
                            map_location="cpu", mode="eval", strict=True)


def predict_dn(model, patch):
    import torch

    border = MARGIN * SCALE
    with torch.inference_mode():
        tensor = torch.from_numpy(np.ascontiguousarray(patch)).unsqueeze(0)
        return model.predict_step(tensor)[0, :, border:-border, border:-border].numpy()


def main():
    model = load_model()
    raw = observations()
    missing = (raw == 0).any(axis=0)
    # OpenSR predict_step accepts reflectance scaled by 10000. The AWS collection
    # still contains the +1000 offset. Never feed a nodata code as reflectance.
    dn = np.where(raw == 0, 0, raw.astype(np.float32) - 1000)
    _, height, width = dn.shape
    padded = np.pad(dn, [(0, 0), (MARGIN, MARGIN), (MARGIN, MARGIN)], mode="reflect")
    estimate = np.zeros((4, height * SCALE, width * SCALE), np.float32)
    patches = [(y, x) for y in slices(height) for x in slices(width)]
    started = time.monotonic()
    for i, ((ys, yd, wy), (xs, xd, wx)) in enumerate(patches, 1):
        pred = predict_dn(model, padded[:, ys, xs])
        estimate[:, yd, xd] += pred * (wy[:, None] * wx[None, :])
        print(f"{i}/{len(patches)} windows, {time.monotonic() - started:.1f}s", flush=True)

    estimate /= 10000
    estimate[:, missing.repeat(SCALE, 0).repeat(SCALE, 1)] = np.nan
    check_prediction(estimate, raw)
    np.save(OUTPUT, estimate, allow_pickle=False)


if __name__ == "__main__":
    main()
