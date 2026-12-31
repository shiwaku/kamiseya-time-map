"""Reconstruct a 2.56 km Sentinel-2 square on a 1 metre UTM grid, alongside the public method."""
import numpy as np
import rasterio
import torch
import torch.nn.functional as F
from rasterio.transform import from_origin
from scipy.ndimage import gaussian_filter

from infer_sr import OUTPUT, SCALE
from prepare_scene import ROOT, SCENE
from probe_sr import NORTH, WEST, SIZE, window, orient
from sr_display import cubic, restrained, RANGE, luma
from train_1m import DIR, WEIGHTS, FACTOR, STEPS, InternalSR, source

RESULTS = ROOT / "test-results"
TIFF = RESULTS / "kamiseya-20261222-ai-1m.tif"
PAD = 12
EDGE = PAD * FACTOR
CROP = np.s_[:, EDGE:-EDGE, EDGE:-EDGE]


def load_net():
    torch.set_num_threads(4)
    saved = torch.load(WEIGHTS, map_location="cpu", weights_only=True)
    if saved["step"] != STEPS:
        raise ValueError("Training has not finished")
    net = InternalSR()
    net.load_state_dict(saved["state"], strict=True)
    return net.eval()


def resize(data, size):
    return F.interpolate(torch.from_numpy(np.ascontiguousarray(data))[None], size=size,
                         mode="bicubic", align_corners=False)[0].numpy()


def mean10(image):
    c, h, w = image.shape
    return image.reshape(c, h//FACTOR, FACTOR, w//FACTOR, FACTOR).mean(axis=(2, 4))


@torch.inference_mode()
def estimate(net, inputs):
    """Predict all output luminances through the 10x CNN. Fuse symmetries and preserve coarse color."""
    size = tuple(n * FACTOR for n in inputs.shape[-2:])
    result = np.zeros(size, np.float32)
    for i in range(8):
        tensor = torch.from_numpy(np.ascontiguousarray(orient(inputs, i))).unsqueeze(0)
        result += orient(net(tensor)[0, 0].numpy(), i, inverse=True) / 8
    base = resize(inputs[:3], size)
    difference = result - luma(base)
    # Cap excursions outside the training distribution around shiny roofs.
    rgb = base + gaussian_filter(np.clip(difference, -.32, .32), sigma=1.45)
    return match_means(rgb, inputs[:3])


def match_means(rgb, observed):
    size = rgb.shape[-2:]
    # Smooth residual projection followed by an exact block mean correction.
    for _ in range(4):
        rgb += resize(observed - mean10(rgb), size)
    rgb += (observed - mean10(rgb)).repeat(FACTOR, 1).repeat(FACTOR, 2)
    return rgb


def color_limit(rgb):
    # Bright roof edges in the source have strong purple/green fringes. Limit
    # color deviations in display space only. Do not change the model output.
    y = luma(rgb)
    chroma = rgb - y
    gain = np.minimum(1., .115 / np.maximum(.001, np.max(np.abs(chroma), axis=0)))
    return y + chroma*gain


def second_rgb(second, original):
    """Use two-pass luminance with interpolated observation colour."""
    base = resize(original[:3], second.shape[-2:])
    diff = np.clip(luma(second) - luma(base), -.45, .45)
    return match_means(base + diff, original[:3])


def export_tif(rgb, valid):
    with rasterio.Env(GDAL_TIFF_INTERNAL_MASK=True), rasterio.open(
        TIFF, "w", driver="GTiff", width=SIZE*FACTOR, height=SIZE*FACTOR, count=3, dtype="uint8",
        transform=from_origin(WEST, NORTH, 1, 1), crs="EPSG:32654", tiled=True,
        blockxsize=256, blockysize=256, compress="deflate", predictor=2, photometric="RGB",
    ) as dst:
        dst.write(rgb)
        dst.write_mask(valid)
        dst.update_tags(source_scene=SCENE, observation_m="10", grid_m="1",
                        method="Single-scene self-supervised 10x CNN. Estimated luminance, interpolated colour.",
                        warning="Not measured at 1 m. Do not use to identify structures or measure distances.",
                        attribution="Contains modified Copernicus Sentinel data 2026")


def main():
    RESULTS.mkdir(exist_ok=True)
    net = load_net()
    all_data, missing = source()
    patch = window(all_data, PAD)
    valid = ~window(missing)
    mask = valid.repeat(FACTOR, 0).repeat(FACTOR, 1)
    fine = estimate(net, patch)[CROP]
    error = np.abs(mean10(fine) - window(all_data)[:3])[:, valid].max()
    if not np.isfinite(fine).all() or error > 1e-5:
        raise ValueError(f"Coarse observations changed by {error}")
    print(f"1 m grid {fine.shape} unmasked pixels: {mask.sum()} max pre-display reflectance error: {error*RANGE:g}")
    # Apply the current map recipe to exactly the same footprint, without Web Mercator resampling.
    baseline = window(np.load(OUTPUT, mmap_mode="r", allow_pickle=False), PAD*SCALE, SCALE)
    base = patch.copy() * RANGE
    base[:, window(missing, PAD)] = np.nan
    public = restrained(cubic(base), baseline) / RANGE
    public = resize(np.nan_to_num(public), patch.shape[-1]*FACTOR)[CROP]
    for name, image in (("original", resize(patch[:3], patch.shape[-1]*FACTOR)[CROP]),
                        ("public", public), ("direct", color_limit(fine))):
        rgb = np.rint(image.clip(0, 1)*255).astype(np.uint8)
        rgb[:, ~mask] = np.array([228, 235, 231])[:, None]
        np.save(DIR / (name + ".npy"), rgb, allow_pickle=False)
        if name == "direct":
            export_tif(rgb, mask)
    print(TIFF)


if __name__ == "__main__":
    main()
