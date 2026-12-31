"""Experimental single-scene, self-supervised 10x reconstruction. Only the observed bands are training data."""
import time

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from fetch_sr import WORK, observations
from probe_sr import X, Y, SIZE

DIR = WORK / "one-metre"
WEIGHTS = DIR / "internal-10x.pt"
FACTOR = 10
SEED = 20261222
# Never train on the central 2.56 km square, its context or the four extra test squares.
HOLDOUT = [(X+SIZE//2, Y+SIZE//2), (240, 240), (1480, 240), (240, 1000), (1480, 1000)]
RESERVE = 200
PATCH = 120
STEPS = 1800


def luminance(a):
    return a[:, :1] * .299 + a[:, 1:2] * .587 + a[:, 2:3] * .114


class InternalSR(nn.Module):
    """Predict a 10 x 10 field of luminance corrections per observation using all four bands."""
    def __init__(self):
        super().__init__()
        self.body = nn.Sequential(
            nn.Conv2d(4, 48, 3, padding=1), nn.LeakyReLU(.1),
            nn.Conv2d(48, 48, 3, padding=1), nn.LeakyReLU(.1),
            nn.Conv2d(48, 48, 3, padding=1), nn.LeakyReLU(.1),
            nn.Conv2d(48, 4*16, 3, padding=1), nn.PixelShuffle(2), nn.LeakyReLU(.1),
            nn.Conv2d(16, 24, 3, padding=1), nn.LeakyReLU(.1),
            nn.Conv2d(24, 25, 3, padding=1), nn.PixelShuffle(5),
        )

    def forward(self, lr):
        base = F.interpolate(luminance(lr), scale_factor=FACTOR, mode="bicubic", align_corners=False)
        return base + self.body(lr)


def source():
    raw = observations()
    missing = (raw == 0).any(axis=0)
    values = (raw.astype(np.float32) - 1000) / 2500
    values[:, missing] = 0
    return values, missing


def training_locations(missing):
    invalid = missing.copy()
    for x, y in HOLDOUT:
        invalid[y-RESERVE:y+RESERVE, x-RESERVE:x+RESERVE] = True
    # Summed area table: every sampled patch, including the target, must be clear.
    sums = np.pad(invalid.astype(np.int32), ((1, 0), (1, 0))).cumsum(0).cumsum(1)
    count = sums[PATCH:, PATCH:] + sums[:-PATCH, :-PATCH] - sums[PATCH:, :-PATCH] - sums[:-PATCH, PATCH:]
    return np.argwhere(count == 0)


def train():
    torch.manual_seed(SEED)
    torch.set_num_threads(4)
    rng = np.random.default_rng(SEED)
    data, missing = source()
    locations = training_locations(missing)
    print(f"{len(locations):,} valid origins, {len(HOLDOUT)} held-out regions", flush=True)
    net = InternalSR().train()
    optimizer = torch.optim.AdamW(net.parameters(), lr=.0015, weight_decay=.0001)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, STEPS, eta_min=.00006)
    started = time.monotonic()
    DIR.mkdir(parents=True, exist_ok=True)
    for step in range(1, STEPS + 1):
        loc = locations[rng.integers(len(locations), size=12)]
        batch = np.stack([data[:, y:y+PATCH, x:x+PATCH] for y, x in loc])
        batch = np.rot90(batch, int(rng.integers(4)), axes=(-2, -1))
        if rng.integers(2):
            batch = batch[..., ::-1]
        hr = torch.from_numpy(np.ascontiguousarray(batch))
        # Vary the relative amount of blur in the low-resolution observation.
        degraded = hr
        if rng.integers(2):
            degraded = F.avg_pool2d(F.pad(hr, (4,)*4, mode="reflect"), 9, stride=1)
        lr = F.avg_pool2d(degraded, FACTOR)
        predicted = net(lr)[:, :, 20:-20, 20:-20]
        target = luminance(hr)[:, :, 20:-20, 20:-20]
        error = predicted - target
        # Reconstruction, local structure and agreement with the input at the coarser scale.
        loss = (error.square() + .0001).sqrt().mean()
        loss = loss + .6 * F.avg_pool2d(error, 4).abs().mean()
        loss = loss + .15 * (torch.diff(error, dim=2).abs().mean() + torch.diff(error, dim=3).abs().mean())
        optimizer.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 1.)
        optimizer.step()
        schedule.step()
        if step in (1, 100, 300) or step % 600 == 0:
            if not torch.isfinite(loss):
                raise ValueError("Non-finite loss")
            temp = WEIGHTS.with_suffix(".part")
            torch.save({"state": net.state_dict(), "step": step, "seed": SEED}, temp)
            temp.replace(WEIGHTS)
            print(f"{step}/{STEPS}  loss {float(loss.detach()):.5f}   {time.monotonic()-started:.1f}s", flush=True)


if __name__ == "__main__":
    train()
