# 資料台帳と調査メモ

調査日 2026年12月30日　対象は横浜市の旧上瀬谷通信施設周辺。

## 空中写真と衛星画像

| 選択欄の表示 | 出典・ID | 配信元のズーム | 読み取り方 |
|---|---|---|---|
| 1961–69年 | 国土地理院 `ort_old10` | 10–17 | 白黒。撮影年は期間内 |
| 1974–78年 | 同 `gazo1` | 10–17 | 年代別写真 |
| 1979–83年 | 同 `gazo2` | 10–17 | 年代別写真 |
| 1987–90年 | 同 `gazo4` | 10–17 | 年代別写真 |
| 2007年度 | 同 `nendophoto2007` | 14–18 | 返還前。初期表示の左 |
| 2019年度 | 同 `nendophoto2019` | 14–18 | 返還後。細部の確認に使用 |
| 2023年度提供 | 国土交通省 [PLATEAU-Ortho](https://docs.plateauview.mlit.go.jp/datasets/ortho/) | 10–19 | 横浜市のデータ提供年度。上瀬谷の撮影日は未確認 |
| 2026年12月22日 | Sentinel-2B L2A、下記参照 | 元画素約10 m | 造成・整備中の広域。初期表示の右 |
| 同日 AI 2.5m | Sentinel-2B L2AとOpenSR SEN2-SR v1 | 10 m観測、2.5 m推定、表示用に約1 mまで補間 | [加工方法と注意点](super-resolution.md)。独立した観測には数えない |
| 同日 AI 1m 直接 | 同じ画像で学習した独自モデル | 10 m観測、1 m間隔に推定 | [検証結果](one-meter-trial.md)。実測1 m画像と未照合 |
| 同日 AI 1m 2段 | OpenSR SEN2-SR v1を2回適用 | 10 m観測、2.5 m推定、4 mに調整し1 m間隔に推定 | [検証結果](one-meter-trial.md)。実在しない模様が生じやすい |

撮影時期とデータ提供年度を区別する。写真間の色の差には季節、光、撮影条件、センサーの違いも含まれる。2026年の画像は完成予想図や開幕時の会場図ではない。

### 地理院タイルの収録を確認した範囲

[確認ページ](../tools/coverage.html) をブラウザで開くと、[地理院タイル一覧](https://maps.gsi.go.jp/development/ichiran.html)のURLから画像を直接読み込み、隣接するタイルの不透明画素の割合を表示する。画像を保存せず、座標の確認にも利用できる。

| 範囲 | Z | X（西・東） | Y |
|---|---:|---|---:|
| 広域 | 14 | 14539・14540 | 6462 |
| 北部 | 15 | 29079・29080 | 12924 |
| 南部 | 15 | 29079・29080 | 12925 |
| 中央 | 17 | 116318・116319 | 51699 |

4組とも採用した6時期は左右で表示できた。調べた広域2枚では `ort_USA10`、`gazo3`、2007・2019年度を除く2007〜2026年度の年度別写真はHTTP 404だった。他の場所や将来の配信状況まで示す結果ではない。2007年度は北緯35.50°付近より北で一部に透明な範囲が見える。シームレス空中写真は写真ごとの時期をこの調査で確定できず、比較対象から外した。

地理院の空中写真6時期はブラウザから直接読み込む。地図上に地理院タイルへのリンクを付ける。出典・加工について[コンテンツ利用規約](https://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html)を参照。保存・加工して再配信する場合は[測量成果の利用手続](https://www.gsi.go.jp/LAW/2930-index.html)と各データの条件を再確認する。

### PLATEAU-Ortho

[国土交通省の配信仕様](https://docs.plateauview.mlit.go.jp/datasets/ortho/)に従い、選択したときに必要な範囲のXYZタイル（256 px、PNG）を取得する。試験配信のため継続性は保証されていない。タイルはリポジトリに収録しない。

```text
https://tile.plateauview.mlit.go.jp/tiles/plateau-ortho-2023/{z}/{x}/{y}.png
```

横浜市（14100）の提供年度は2023年度。国土地理院の全国最新写真にPLATEAUのオルソ航空写真を組み合わせた配信で、地点ごとの撮影日は異なり得る。上瀬谷の原画像の撮影時期・解像度は未確認。神奈川県の航空レーザ測量に伴うオルソとは別の資料として扱う。

地図上に「国土交通省 Project PLATEAU」と「地理院タイル」を表示する。資料の比較、注記や淡色地図の重ね合わせについて「出典・使い方」に記載する。[国土交通省のサイトポリシー](https://www.mlit.go.jp/plateau/site-policy/)を参照。

### 淡色地図

[国土地理院最適化ベクトルタイル（試験公開）](https://github.com/gsi-cyberjapan/optimal_bvmap)の[PMTiles版](https://cyberjapandata.gsi.go.jp/xyz/optimal_bvmap-v1/optimal_bvmap-v1.pmtiles)を使用。ファイル全体のダウンロードは不要。利用時にブラウザがHTTP Rangeで必要な部分を取得する。ズームは4〜16。17は16のデータを拡大する。2026年12月30日の調査時点で、提供元の更新情報は2026年10月1日時点。現況とのずれや仕様変更の可能性があり、背景写真とは別の時期の資料として扱う。

| 使用する地物 | レイヤー | 表示方法 |
|---|---|---|
| 道路、道路縁、鉄道 | `RdCL`、`RdEdg`、`RailCL` | 種類別に線色・線幅を指定 |
| 川、水域 | `RvrCL`、`WA` | 中心線・輪郭を青系で表示 |
| 建物、等高線 | `BldA`、`Cntr` | 拡大時のみ輪郭・線を表示 |
| 地名など | `Anno` の `vt_text` | 文字のみの点注記。数値だけのラベルを除く。文字データは[国土地理院の配信先](https://github.com/gsi-cyberjapan/optimal_bvmap/tree/main/glyphs)の NotoSansJP-Regular |

地物の取捨選択と配色はこの地図独自のもの。写真が隠れないよう、行政区画や水面の塗りは使わない。表示時に「国土地理院最適化ベクトルタイル」をリンク付きで明示し、「出典・使い方」に加工内容を記す。タイル、フォント、他リポジトリのスタイルファイルは同梱しない。利用条件は[国土地理院コンテンツ利用規約](https://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html)を参照。

### Sentinel-2B

- [観測レコード（STAC）](https://earth-search.aws.element84.com/v1/collections/sentinel-2-c1-l2a/items/S2B_T54SUE_20261222T013301_L2A)　2026年12月22日 10時37分頃（日本時間）。雲量1.22%はシーン全体の値。上瀬谷中心部を目視確認した。
- [Sentinel-2 Cloud-Optimized GeoTIFFs](https://registry.opendata.aws/sentinel-2-l2a-cogs/) を2026年12月30日に参照。[Copernicusの出典表示条件](https://documentation.dataspace.copernicus.eu/FAQ.html)に従う。**Contains modified Copernicus Sentinel data 2026**.
- 元の[可視光合成GeoTIFF](https://e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com/sentinel-2-c1-l2a/54/S/UE/2026/12/S2B_T54SUE_20261222T013301_L2A/TCI.tif)は353,125,119バイト。Gitには含めない。新しい観測は[検索ページ](../tools/scenes.html)で探せる。
- EPSG:32654からEPSG:3857に双一次補間で再投影。上瀬谷を中心に1536×1024画素を抽出しWebPに圧縮。範囲と資料IDは [scene.json](../src/data/scene.json) に格納する。元画像に由来する黒い欠測画素を他日で補わない。

通常の閲覧・ビルドには次の再生成手順は不要。再生成時は上記のGeoTIFFを `data/raw/S2B_T54SUE_20261222T013301_L2A.tif` として置き、Python 3.12で実行する。元ファイルのSHA-256はスクリプトで検査する。

```powershell
python -m pip install -r tools/requirements.txt
python tools/prepare_scene.py
npm.cmd run build
```

## 見どころ

位置は見比べるための概略点。調査地点の方向や資料の撮影日を、背景写真の撮影日と混同しない。

| ID | 概略位置（緯度、経度） | 根拠 |
|---|---|---|
| area | 35.4891, 139.4826 | 閲覧中心。[横浜市の記録](https://www.city.yokohama.lg.jp/city-info/seisaku/torikumi/kichi/shisetsu/kamiseya.html)と[博覧会の開催概要](https://expo2027yokohama.or.jp/about/overview)で返還日・面積を確認 |
| road | 35.48857, 139.48026 | 2007年度 Z17の道路付近。[横浜市の工事案内](https://www.city.yokohama.lg.jp/kurashi/machizukuri-kankyo/toshiseibi/jokyo/kukakuseiri/kamiseya/pr/kouji_oshirase.files/0007_20241204.pdf) |
| circle | 35.48721, 139.48133 | 2007年度 Z15の円形の区画を目視。用途不明 |
| north | 35.49581, 139.48262 | 同じく北部の建物群を目視。用途不明 |
| aizawa | 35.493333, 139.485556 | [協会の景観調査 No.34](https://expo2027yokohama.or.jp/assets-wp/uploads/2024/08/24_keikan_20240823.pdf#page=5)の撮影地点。2023年6月23日 |
| horiyato | 35.4925, 139.490833 | [同 No.31](https://expo2027yokohama.or.jp/assets-wp/uploads/2024/08/24_keikan_20240823.pdf#page=4)の撮影地点。2022年9月14日 |

[協会の利用規約](https://expo2027yokohama.or.jp/terms/)を考慮し、会場図・ロゴ・景観写真の転載やトレースは行っていない。公式情報はリンクから案内する。[横浜市の航空写真](https://www.city.yokohama.lg.jp/business/bunyabetsu/kenchiku/toshikeikaku/tokeizu/koku.html)は個別の二次利用手続があり、今回は使用していない。

## 神奈川県のオルソと会場の近況（2026年12月30日調査）

神奈川県の令和4年度（2022年度）航空レーザ測量の[横浜北部・川崎の配布一覧](https://search.ckan.jp/datasets/www.geospatial.jp__ckan__dataset:kanagawa-2022-pointcloud)には、配信12「オルソ画像データ（TIF形式）」がある。配信IDは `ba906801-cd34-40de-94ac-ccecb8111859`。掲載の0.5mメッシュは標高データの仕様で、写真の地上解像度は別途確認が必要。カタログ上のライセンスは CC BY。

[配布元](https://www.geospatial.jp/ckan/dataset/kanagawa-2022-pointcloud)は[年末年始の休止](https://aigid.jp/2026/12/3563/)で、2027年1月3日24時まで停止予定。上瀬谷の収録は未確認。再開後は図郭索引で閲覧中心（北緯35.4891度、東経139.4826度）と周辺を照合し、元のTIFの有効画素範囲・撮影日・画素寸法・座標系・利用条件を確認してから採否を決める。索引用のPBFは写真本体とは異なる。収録が確認できれば、返還後から会場整備までの中間時点として扱う。

[博覧会協会の第42回理事会資料（PDF、110ページ以降）](https://expo2027yokohama.or.jp/assets/docs/news/07_dai42kairijikaisiryouissiki.pdf#page=110)には2026年11月24日の会場の斜め空撮がある。建物の様子を見たい人向けに地点の解説と出典からリンクし、正射画像のレイヤーには使用していない。
