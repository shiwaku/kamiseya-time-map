"""Compare four predictors on the same withheld data at 100 m -> 10 m, not against fictitious 1 m truth."""
import json

import numpy as np
import torch
import torch.nn.functional as F
from scipy.ndimage import maximum_filter, uniform_filter

from infer_sr import MARGIN, load_model, predict_dn
from score_sr import score
from sr_display import RANGE, cubic, restrained
from train_1m import HOLDOUT, RESERVE, source
from trial_1m import RESULTS, estimate, load_net, resize, mean10, second_rgb, color_limit


def standard(net, inputs):
    padded = np.pad(inputs, ((0, 0), (MARGIN,)*2, (MARGIN,)*2), mode="reflect")
    return predict_dn(net, padded*2500) / 2500


def main():
    direct, sr = load_net(), load_model()
    data, missing = source()
    rows = []
    # Hold out the full 4 km squares, score only the inner 2 km. Exclude a
    # generous guard around nodata, including the SSIM neighborhood.
    valid = ~maximum_filter(missing, size=51)
    core = np.s_[..., 100:-100, 100:-100]
    for index,(x,y) in enumerate(HOLDOUT):
        area = np.s_[..., y-RESERVE:y+RESERVE, x-RESERVE:x+RESERVE]
        observed = data[area]
        for blur in (False, True):
            lr = mean10(uniform_filter(observed, size=(1,9,9)) if blur else observed)
            first = standard(sr, lr)
            reduced = F.interpolate(torch.from_numpy(first)[None], size=(100,100), mode="bilinear",
                                    align_corners=False, antialias=True)[0].numpy()
            second = standard(sr, reduced)
            images = {
                "cubic": resize(lr[:3], 400),
                "public": resize(restrained(cubic(lr)*RANGE, first*RANGE)/RANGE, 400),
                "direct": color_limit(estimate(direct, lr)),
                "strong": color_limit(second_rgb(second, lr)),
            }
            reference = observed[:3][core].clip(0,1)*255
            mask = valid[area][core]
            row = {k:score(reference, v[core].clip(0,1)*255, mask) for k,v in images.items()}
            row.update(site=index, blur=blur, pixels=int(mask.sum()))
            rows.append(row)
            print(index, blur, row["pixels"], {k:round(row[k]["mae"], 3) for k in images}, flush=True)
    summary = {}
    for k in images:
        summary[k] = {metric:float(np.mean([r[k][metric] for r in rows])) for metric in rows[0][k]}
        print(k, summary[k])
    RESULTS.mkdir(exist_ok=True)
    (RESULTS/"ai-1m-scores.json").write_text(json.dumps(
        {"input_m":100, "reference_m":10, "summary":summary, "cases":rows},
        indent=2, allow_nan=False)+"\n", encoding="utf8")


if __name__ == "__main__":
    main()
