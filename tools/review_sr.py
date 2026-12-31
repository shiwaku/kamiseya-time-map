"""Local visual control: identical 10 m RGB data, framing and tone curve in all columns."""
import base64
import io

import numpy as np
from PIL import Image
from rasterio.warp import transform

from fetch_sr import WINDOW, observations
from infer_sr import OUTPUT, SCALE
from prepare_scene import ROOT
from sr_display import cubic, restrained

PLACES = [("上瀬谷中央", 139.4826, 35.4891), ("海軍道路", 139.48026, 35.48857),
          ("北側の建物群", 139.48262, 35.49581), ("円形の区画", 139.48133, 35.48721),
          ("相沢川沿いの農地", 139.485556, 35.493333), ("堀谷戸川周辺", 139.490833, 35.4925)]
WIDTH = 44  # 440 m, rendered at 1 m per screen pixel at natural size


def preview(source, method, caption):
    out = io.BytesIO()
    channels = []
    for channel in source[:3]:
        grid = Image.fromarray(channel).resize((WIDTH * 10,) * 2, method)
        channels.append(np.asarray(grid))
    rgb = np.clip(np.stack(channels, axis=2) * 1020, 0, 255).round().astype(np.uint8)
    Image.fromarray(rgb).save(out, "PNG")
    encoded = base64.b64encode(out.getvalue()).decode("ascii")
    return f'<figure><figcaption>{caption}</figcaption><img alt="{caption}" src="data:image/png;base64,{encoded}"></figure>'


def main():
    raw = observations()
    original = (raw.astype(np.float32) - 1000) / 10000
    original[:, (raw == 0).any(axis=0)] = np.nan
    estimate = np.load(OUTPUT, mmap_mode="r", allow_pickle=False)
    html = """<!doctype html><html lang="ja"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>上瀬谷 | 衛星画像の拡大方法を比較</title>
<style>
body{max-width:1344px;margin:32px auto;padding:0 20px;color:#143541;font:15px/1.6 system-ui,sans-serif}
h1,h2,p,figure{margin:0}h1{font-size:clamp(21px,3vw,30px)}h2{font-size:18px;margin-top:24px}
strong{color:#08645d}p{margin-top:6px}section{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
figcaption{font-weight:600;padding:6px 0}section>figure:last-child figcaption{color:#84420c}
img{display:block;width:100%}footer{margin-top:20px;color:#4e666d}
@media(max-width:720px){section{grid-template-columns:1fr}figure{max-width:440px}}
</style><main><strong>上瀬谷 今昔マップ　／　2026.12.22　Sentinel-2B</strong>
<h1>衛星画像に加えるAIの効果を比べる</h1>
<p>各画像は約440 m四方です。元の観測は10 mごと。地図には、元の色を保ちながら明暗を控えめに加えた案を使いました。細かな道や建物の形は未確認です。</p>
<label><input type="checkbox" onchange="document.body.classList.toggle('pixels',this.checked)"> 通常の拡大を元の10 mの画素に切り替える</label>
<style>.pixels .smooth,body:not(.pixels) .grid{display:none}label{display:inline-block;padding:10px 0;cursor:pointer}</style>"""
    for title, lon, lat in PLACES:
        east, north = transform("EPSG:4326", "EPSG:32654", [lon], [lat])
        x = round((east[0] - 300000) / 10) - WINDOW.col_off - WIDTH // 2
        y = round((4000020 - north[0]) / 10) - WINDOW.row_off - WIDTH // 2
        pad = 4
        ys, xs = slice(y-pad, y+WIDTH+pad), slice(x-pad, x+WIDTH+pad)
        area = original[:, ys, xs]
        sr = estimate[:, ys.start*SCALE:ys.stop*SCALE, xs.start*SCALE:xs.stop*SCALE]
        base = cubic(area)
        edge = pad*SCALE
        region = np.s_[:, edge:-edge, edge:-edge]
        if not np.isfinite(sr[region]).all():
            raise ValueError(f"Review crop contains missing samples: {title}")
        html += f"<h2>{title}</h2><section>"
        html += '<div class="grid">' + preview(area[:, pad:-pad, pad:-pad], Image.Resampling.NEAREST, "元画素の拡大") + '</div>'
        html += '<div class="smooth">' + preview(base[region], Image.Resampling.BICUBIC, "通常の拡大（三次補間）") + '</div>'
        html += preview(sr[region], Image.Resampling.BICUBIC, "初版のAI推定")
        html += preview(restrained(base, sr)[region], Image.Resampling.BICUBIC, "地図で採用した控えめなAI推定")
        html += "</section>"
    html += """</main><footer>表示用に約1 m間隔に補間。3列とも同じ色調、同じ向き（UTM座標）です。<br>
Contains modified Copernicus Sentinel data 2026　／　OpenSR SEN2-SR v1</footer></html>"""
    target = ROOT / "test-results" / "ai-review.html"
    target.parent.mkdir(exist_ok=True)
    target.write_text(html, encoding="utf8")
    print(target)


if __name__ == "__main__":
    main()
