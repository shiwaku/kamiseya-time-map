"""Bounded luminance detail for the map. Do not modify the model's reflectance output."""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

from infer_sr import SCALE

GAIN = .45
SIGMA = .65
LIMIT = .03
RANGE = .25


def luma(rgb):
    return .299 * rgb[0] + .587 * rgb[1] + .114 * rgb[2]


def cubic(rgb):
    """Interpolate from pixel centers. Reweight the kernel where inputs are missing."""
    size = (rgb.shape[2] * SCALE, rgb.shape[1] * SCALE)

    def up(channel):
        return np.asarray(Image.fromarray(channel).resize(size, Image.Resampling.BICUBIC))

    valid = np.isfinite(rgb[:3]).all(axis=0)
    if valid.all():
        return np.stack([up(channel) for channel in rgb[:3]])
    weight = up(valid.astype(np.float32))
    out = np.stack([up(np.where(valid, channel, 0)) for channel in rgb[:3]])
    out /= np.maximum(weight, .01)
    out[:, ~valid.repeat(SCALE, 0).repeat(SCALE, 1)] = np.nan
    return out


def restrained(base, estimate):
    """Retain the base color differences and limit AI contributions to light/dark detail."""
    delta = luma(estimate) - luma(base)
    delta[~np.isfinite(delta)] = 0
    detail = gaussian_filter(delta, SIGMA, radius=3)
    return base + np.clip(GAIN * detail, -LIMIT, LIMIT)
