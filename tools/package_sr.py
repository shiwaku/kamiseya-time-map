"""Project a checked SEN2-SR prediction into a local XYZ WebP pyramid."""
import io
import json
import math
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import write
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject, transform_bounds

from fetch_sr import RELEASE, WINDOW, observations
from infer_sr import OUTPUT, SCALE, check_prediction
from prepare_scene import DEST, SCENE
from sr_display import GAIN, LIMIT, RANGE, SIGMA, cubic, restrained

WEB_HALF = math.pi * 6378137
TILE = 256
UTM_GRID = from_origin(300000 + WINDOW.col_off * 10, 4000020 - WINDOW.row_off * 10,
                       10 / SCALE, 10 / SCALE)
ARCHIVE = DEST / "20261222-ai.pmtiles"


def level(prediction, bounds, z, src_grid=UTM_GRID, average_below=16):
    west, south, east, north = transform_bounds("EPSG:4326", "EPSG:3857", *bounds)
    span = 2 * WEB_HALF / 2**z
    col, row = math.floor((west + WEB_HALF) / span), math.floor((WEB_HALF - north) / span)
    width = math.ceil((east + WEB_HALF) / span) - col
    height = math.ceil((WEB_HALF - south) / span) - row
    grid = from_origin(col * span - WEB_HALF, WEB_HALF - row * span, span / TILE, span / TILE)
    # A single warp per level keeps adjacent tiles on exactly the same grid.
    shape = height * TILE, width * TILE
    pixels = np.empty((3, *shape), dtype=np.uint8)
    warp = dict(src_crs="EPSG:32654", src_transform=src_grid, dst_crs="EPSG:3857",
                dst_transform=grid, num_threads=2, warp_mem_limit=96)
    for channel in range(3):
        # Match the source TCI's display range. This is not a reflectance product.
        reproject(prediction[channel] * (255 / RANGE), pixels[channel], **warp,
                  src_nodata=np.nan, dst_nodata=0,
                  resampling=Resampling.average if z < average_below else Resampling.cubic)
    valid = np.empty(shape, dtype=np.uint8)
    reproject(np.isfinite(prediction[0]).astype("uint8"), valid, **warp,
              resampling=Resampling.nearest)
    pixels[:, valid == 0] = np.array([[228], [235], [231]], dtype=np.uint8)
    return col, row, pixels.transpose(1, 2, 0)


def encode(tile):
    tile_id, rgb = tile
    out = io.BytesIO()
    Image.fromarray(rgb).save(out, "WEBP", quality=85, method=4)
    return tile_id, out.getvalue()


def main():
    scene = json.loads((DEST / "scene.json").read_text(encoding="utf8"))
    prediction = np.load(OUTPUT, mmap_mode="r", allow_pickle=False)
    if scene["scene"] != SCENE:
        raise ValueError("Check the observation date and source")
    raw = observations()
    check_prediction(prediction, raw)
    rgb = (raw[:3].astype(np.float32) - 1000) / 10000
    rgb[:, (raw == 0).any(axis=0)] = np.nan
    display = restrained(cubic(rgb), prediction)
    if not np.array_equal(np.isfinite(display).all(axis=0), np.isfinite(prediction[0])):
        raise ValueError("Display mask differs from prediction mask")
    metadata = {"name": "上瀬谷 2026.12.22 AI推定", "attribution": scene["credit"],
                "scene": SCENE, "model": "OpenSR SEN2-SR v1", "revision": RELEASE,
                "observation_m": 10, "prediction_m": 2.5, "display": "Interpolated XYZ, not measured detail",
                "luma_detail": {"gain": GAIN, "sigma": SIGMA, "limit": LIMIT}}
    write_archive(ARCHIVE, display, scene["bounds"], metadata, UTM_GRID, 16)


def write_archive(path, display, bounds, metadata, src_grid, average_below):
    coords = [round(v * 1e7) for v in bounds]
    header = dict(tile_type=TileType.WEBP, tile_compression=Compression.NONE,
                  min_lon_e7=coords[0], min_lat_e7=coords[1], max_lon_e7=coords[2], max_lat_e7=coords[3],
                  center_lon_e7=1394826000, center_lat_e7=354891000, center_zoom=16)
    temp = path.with_suffix(".part")
    with write(temp) as archive, ThreadPoolExecutor(max_workers=4) as pool:
        for z in range(14, 18):
            col, row, rgb = level(display, bounds, z, src_grid, average_below)
            tiles = [(zxy_to_tileid(z, col + x // TILE, row + y // TILE), rgb[y:y+TILE, x:x+TILE])
                     for y in range(0, rgb.shape[0], TILE) for x in range(0, rgb.shape[1], TILE)]
            for tile_id, data in pool.map(encode, sorted(tiles)):
                archive.write_tile(tile_id, data)
            print("Z", z, len(tiles), "tiles", archive.offset, "bytes total", flush=True)
            del tiles, rgb
        archive.finalize(header, metadata)
    temp.replace(path)
    print(path, path.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
