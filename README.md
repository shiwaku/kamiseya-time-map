# 上瀬谷 今昔マップ

**[地図を開く](https://shiwaku.github.io/kamiseya-time-map/)**

2027年国際園芸博覧会の会場となる横浜市の旧上瀬谷通信施設周辺を、1960年代から2026年までの空中写真・衛星画像など8種類の資料で比較できる非公式Web地図です。

[収録データと出典](docs/data.md) · [要件定義](docs/requirements.md) · [設計](docs/design.md) · [検証結果](docs/verification.md)

## 2026年12月22日の衛星画像をAI推定と比べる（ローカル試作）

ビルド後に `dist/kamiseya-ai.html` をブラウザで開くと、同じ日の元画像とAI推定が並びます。通常版でも「設定」→「元画像とAI推定を比較」で切り替えられます。「スワイプ」を選ぶと、境界線を動かして輪郭の違いを確認できます。

元の観測は10 m/画素です。AIで2.5 m間隔に推定し、表示用に約1 m間隔まで補間しました。細かな建物や道は実際と異なる場合があります。[手法・制約と再生成手順](docs/super-resolution.md)

<details>
<summary>開発・ビルド</summary>

Node.js 24 で動作確認済みです。

```sh
npm ci --ignore-scripts
npm run build
npm test
npm run dev
```

通常の単独HTMLは `dist/kamiseya.html` です。GitHub Pages では `gh-pages` ブランチのルートに `dist/index.html`、`dist/assets/`、`dist/licenses.md` と空の `.nojekyll` を配置します。

</details>

## 出典

国土地理院の[地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)・[最適化ベクトルタイル](https://github.com/gsi-cyberjapan/optimal_bvmap)と、国土交通省の[PLATEAU-Ortho](https://docs.plateauview.mlit.go.jp/datasets/ortho/)を比較・重ね合わせ用に加工しています。衛星画像は [Sentinel-2](https://registry.opendata.aws/sentinel-2-l2a-cogs/) を加工しました。Contains modified Copernicus Sentinel data 2026.

画面構成は [Japan Lakebed Tiles](https://github.com/shiwaku/japan-lakebed-tiles/tree/main/viewer) を参考にしました。
