# 上瀬谷 今昔マップ

**[地図を開く](https://shiwaku.github.io/kamiseya-time-map/)**

2027年国際園芸博覧会の会場となる横浜市の旧上瀬谷通信施設周辺を、1960年代から2026年までの7時期の空中写真・衛星画像で比較できる非公式Web地図です。

[収録データと出典](docs/data.md) · [要件定義](docs/requirements.md) · [設計](docs/design.md) · [検証結果](docs/verification.md)

<details>
<summary>開発・ビルド</summary>

Node.js 24 で動作確認済みです。

```sh
npm ci --ignore-scripts
npm run build
npm test
npm run dev
```

単独HTMLは `dist/kamiseya.html` です。GitHub Pages では `gh-pages` ブランチのルートに `dist/index.html`、`dist/assets/`、`dist/licenses.md` と空の `.nojekyll` を配置します。

</details>

## 出典

[地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)と[国土地理院の最適化ベクトルタイル](https://github.com/gsi-cyberjapan/optimal_bvmap)を加工して表示しています。衛星画像は [Sentinel-2](https://registry.opendata.aws/sentinel-2-l2a-cogs/) を加工しました。Contains modified Copernicus Sentinel data 2026.

画面構成は [Japan Lakebed Tiles](https://github.com/shiwaku/japan-lakebed-tiles/tree/main/viewer) を参考にしました。
