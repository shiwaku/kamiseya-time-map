"""Score reduced-resolution reconstructions and sensitivity to input orientation."""
import json

import numpy as np
from scipy.ndimage import gaussian_filter, maximum_filter
from skimage.metrics import structural_similarity

from fetch_sr import observations
from infer_sr import MARGIN, SCALE
from prepare_scene import ROOT, SCENE
from probe_sr import OFFSETS, PROBES, block_mean, controls, window
from sr_display import RANGE, cubic, luma, restrained

RESULT = ROOT / "test-results" / "ai-quality.json"


def display(rgb):
    return (rgb[:3] * (255 / RANGE)).clip(0, 255)


def score(reference, candidate, mask):
    """Score the same valid pixels in each method, before map reprojection or encoding."""
    y, estimate = luma(reference), luma(candidate)
    err = (reference - candidate)[:, mask].astype(np.float64)
    _, similarity = structural_similarity(y, estimate, data_range=255, win_size=7, full=True)
    # Adjacent pairs in both directions. This is an edge diagnostic, not a count of objects.
    flat = added = strong = lost = 0
    for axis in (0, 1):
        ok = mask[1:, :] & mask[:-1, :] if axis == 0 else mask[:, 1:] & mask[:, :-1]
        a, b = np.abs(np.diff(y, axis=axis))[ok], np.abs(np.diff(estimate, axis=axis))[ok]
        flat += int((a <= 5).sum())
        added += int(((a <= 5) & (b >= 20)).sum())
        strong += int((a >= 20).sum())
        lost += int(((a >= 20) & (b <= 5)).sum())
    return {"mae": float(np.abs(err).mean()), "rmse": float(np.sqrt(np.mean(err**2))),
            "ssim": float(similarity[mask].mean()), "extra_pct": 100*added/flat,
            "lost_pct": 100*lost/strong}


def changes(images, mask):
    span = np.ptp(np.stack(images), axis=0)[mask]
    return {"mean": float(span.mean()), "median": float(np.median(span)),
            "p95": float(np.percentile(span, 95)), "over20_pct": 100*float((span > 20).mean())}


def read_estimate(name, i, center):
    result = np.load(PROBES / f"{name}-{i}.npy", allow_pickle=False)
    if not np.allclose(block_mean(result), center, atol=1e-5, rtol=0):
        raise ValueError("Wrong prediction or grid. Rerun tools/probe_sr.py")
    return result


def evaluate(raw):
    missing = (raw == 0).any(axis=0)
    invalid = maximum_filter(missing, size=33)
    dn = np.where(raw == 0, 0, raw.astype(np.float32) - 1000)
    results = {}
    for name, data, count in controls(dn):
        lr = data / 10000
        if name == "native":
            lr[:, window(missing, MARGIN)] = np.nan
        border = MARGIN * SCALE
        base = cubic(lr)[:, border:-border, border:-border]
        center = data[:, MARGIN:-MARGIN, MARGIN:-MARGIN] / 10000
        if name == "native":
            valid = ~window(maximum_filter(missing, size=5)).repeat(SCALE, 0).repeat(SCALE, 1)
            first, limited = [], []
            for i in range(count):
                estimate = read_estimate(name, i, center)
                first.append(luma(display(estimate)))
                limited.append(luma(display(restrained(base, estimate))))
            results[name] = {"pixels": int(valid.sum()), "initial": changes(first, valid),
                             "limited": changes(limited, valid)}
            continue
        site, _ = name.split("-")
        valid = ~window(invalid, site=site)
        valid[:3] = valid[-3:] = False
        valid[:, :3] = valid[:, -3:] = False
        reference = display(window(dn, site=site) / 10000)
        estimate = read_estimate(name, 0, center)
        y = luma(base)
        methods = {"cubic": base, "sharpen": base + .6 * (y - gaussian_filter(y, 1.5)),
                   "initial": estimate, "limited": restrained(base, estimate)}
        results[name] = {"pixels": int(valid.sum()), **{
            key: score(reference, display(candidate), valid) for key, candidate in methods.items()}}
    return results


def main():
    results = evaluate(observations())
    for kind in ("box", "blur"):
        outer = [results[f"{site}-{kind}"] for site in OFFSETS if site != "center"]
        summary = {}
        for key in ("cubic", "sharpen", "initial", "limited"):
            summary[key] = {metric: float(np.mean([item[key][metric] for item in outer]))
                            for metric in outer[0][key]}
        summary["wins_mae"] = {method: sum(r["limited"]["mae"] < r[method]["mae"] for r in outer)
                               for method in ("cubic", "initial", "sharpen")}
        results[f"outer-{kind}"] = summary
    RESULT.parent.mkdir(exist_ok=True)
    RESULT.write_text(json.dumps({"scene": SCENE, **results}, indent=2, allow_nan=False)+"\n", encoding="utf8")
    for key in ("center-box", "center-blur", "outer-box", "outer-blur", "native"):
        print(key, results[key])


if __name__ == "__main__":
    main()
