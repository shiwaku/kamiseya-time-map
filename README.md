# 上瀬谷 今昔マップ

**[上瀬谷 今昔マップを開く](https://shiwaku.github.io/kamiseya-time-map/)**

横浜の旧上瀬谷通信施設と花博会場周辺を、7時期の写真・衛星画像から2枚選んで比較できる非公式のWeb地図です。初期表示は2007年度の空中写真と2026年12月22日の衛星画像を並べた同期2画面です。

## 地図の使い方

公開版はアカウント不要です。手元でビルドした場合は `dist/kamiseya.html` をダブルクリックしても開けます。地理院の空中写真と淡色地図の表示にはインターネット接続が必要です。衛星画像は単独HTMLに同梱されます。

- **見たい場所を選ぶ**　画面上部の一覧か地図上の名前を押します。2つのオレンジの点は同じ場所を指しています。
- **同期2画面で比べる**　PCでは左右、縦長のスマホでは上下に並びます。どちらを動かしても移動・拡大が連動します。日付を押すと各写真を変更できます。
- **スワイプで比べる**　画面下の「スワイプ」を押し、白い丸を左右に動かします。片面だけを大きく表示することもできます。
- **道路や地名を重ねる**　右上の「設定」→「淡色地図を重ねる」をオンにします。最適化ベクトルタイルの地図を両面に重ねます。合成方法は「乗算」「通常」、濃さは10〜100%から選べます。起動時はオフで、有効にすると乗算75%です。
- **会場の工事状況を見る**　地点の解説か出典から、[2026年11月24日の公式空撮（PDFの110ページ以降）](https://expo2027yokohama.or.jp/assets/docs/news/07_dai42kairijikaisiryouissiki.pdf#page=110)を開けます。斜めから撮影した写真なので、地図とは別に表示します。
- **細部を見る**　2026年の衛星画像は地上約10 mが1画素です。建物や畑の細かな形は、2007年度と2019年度の空中写真で比べてください。
- **現在地を見る**　「現在地」を押したときだけ測位します。許可しなくても地図は使えます。現地の通行可否や経路は案内しません。

## 開発と検証

Node.js 24 と npm で検証しています。Windows PowerShell では以下の順に実行します。

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run build
npm.cmd test
npm.cmd run dev
```

開発用のURLは起動時に表示されます。静的配信用は `dist/index.html` と隣接する `assets/`、`licenses.md` です。直接開ける `dist/kamiseya.html` も同時に生成します。`main` ではビルド生成物を管理しません。GitHub Pages は `gh-pages` ブランチのルートから配信しています。更新時はビルド後に `index.html`、`assets/`、`licenses.md` と空の `.nojekyll` を同ブランチに配置します。

```powershell
npm.cmd run test:browser
npm.cmd run test:vector
npm.cmd run test:web
npm.cmd run check:data
```

ブラウザテストはビルド後に実行します。Playwright用Chromiumがない場合はインストール済みのChromeを使います。実行ファイルを指定する場合は環境変数 `KAMI_BROWSER` を設定します。自動テストは試験専用の写真とPMTilesを使います。実資料での手順は[検証記録](docs/verification.md)を参照してください。

## 記録

- [要件定義と受け入れ条件](docs/requirements.md)
- [資料台帳・収録範囲・画像の再生成](docs/data.md)
- [画面と実装の設計](docs/design.md)
- [検証結果](docs/verification.md)

## 出典

[地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)を配信元から読み込み、比較表示と独自の注記を加えています。淡色地図は[国土地理院最適化ベクトルタイル](https://github.com/gsi-cyberjapan/optimal_bvmap)を独自の配色で描きます。衛星画像は [Sentinel-2 Cloud-Optimized GeoTIFFs](https://registry.opendata.aws/sentinel-2-l2a-cogs/) を加工しました。Contains modified Copernicus Sentinel data 2026.

画面構成の参考は [Japan Lakebed Tiles](https://github.com/shiwaku/japan-lakebed-tiles/tree/main/viewer) です。描画には [MapLibre GL JS](https://maplibre.org/) と [PMTiles](https://github.com/protomaps/PMTiles) を使用し、ライセンスを地図内の「出典」に収録しています。
