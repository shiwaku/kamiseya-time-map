# 上瀬谷 今昔マップ

**[地図を開く](https://shiwaku.github.io/kamiseya-time-map/)**

2027年国際園芸博覧会の会場となる横浜市の旧上瀬谷通信施設周辺を、1960年代から2026年までの空中写真・衛星画像など8種類の資料で比較できる非公式Web地図です。

[収録データと出典](docs/data.md) · [要件定義](docs/requirements.md) · [設計](docs/design.md) · [検証結果](docs/verification.md)

## 2026年12月22日の衛星画像をAI推定と比べる

**[1mの直接推定と2段推定を並べて見る](https://shiwaku.github.io/kamiseya-time-map/#ai-1m)**。地図の選択欄で片側を2.5mや過去の写真に変更できます。「スワイプ」で境界を動かすと、同じ場所で輪郭の違いが分かります。

| 元画像と比較 | 手法 |
| --- | --- |
| [AI 2.5m](https://shiwaku.github.io/kamiseya-time-map/#ai) | OpenSRで明暗を推定し、変化を控えめに表示 |
| [AI 1m 直接](https://shiwaku.github.io/kamiseya-time-map/#ai-direct) | 同日の画像で学習した独自AIで10mから直接推定 |
| [AI 1m 2段](https://shiwaku.github.io/kamiseya-time-map/#ai-two-pass) | OpenSRの2.5m出力を4m間隔に調整し、もう一度OpenSRで推定 |

元の観測は10m/画素です。2.5mと1mは推定の間隔です。特に2段推定では実在しない線や模様が生じやすいため、建物の有無や道幅は判断できません。手法と検証結果は[2.5m版](docs/super-resolution.md)と[1mの2方式](docs/one-meter-trial.md)をご覧ください。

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
