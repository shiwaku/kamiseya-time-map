# 上瀬谷の1m直接推定と2段推定

## 2026年12月22日の衛星画像

### 1m直接推定と2段推定を見比べる

| 表示名 | 手法 |
|---|---|
| AI 2.5m | OpenSR |
| AI 1m 直接 | 独自AIによる10倍超解像 |
| AI 1m 2段 | OpenSRの2段適用 |

**[今昔マップで2方式を比較](https://shiwaku.github.io/kamiseya-time-map/#ai-1m)**。左（縦長画面では上）が独自モデルの直接推定、右（下）がOpenSRの2段推定です。地図の選択欄で「AI 2.5m」や元の「2026.12.22」に切り替えられます。

白い建物の縁や細い線は推定です。出力の1 mは格子の間隔を表します。実測の1 m画像と照合できていないため、建物の有無や幅の判断には使えません。

公開用の両方式は地図全域をカバーします。学習に使った周辺部も表示範囲に含むため、復元試験は学習から除外した区画だけで行いました。地図では10 mごとの観測に戻したときに平均が合うように明暗を調整し、色のにじみを抑えてから地図座標に変換・圧縮しています。

### 超解像に使用したスクリプト

- **AI 2.5m**　[観測データとOpenSRの取得](../tools/fetch_sr.py) → [OpenSRで推定](../tools/infer_sr.py) → [地図用タイルを生成](../tools/package_sr.py)
- **AI 1m 直接**　[同日の画像で独自AIを学習](../tools/train_1m.py) → [明暗を直接推定](../tools/trial_1m.py) → [地図用タイルを生成](../tools/package_1m.py)
- **AI 1m 2段**　[OpenSRで1段目を推定](../tools/infer_sr.py) → [4m間隔に調整して2段目を推定](../tools/second_pass_1m.py) → [地図用タイルを生成](../tools/package_1m.py)

[復元試験](../tools/check_1m.py)では各方式を同じ条件で比較します。モデルの重みはGit管理外です。OpenSRの重みは取得スクリプトでダウンロードし、独自AIの重みは学習スクリプトで生成します。

## 推定方法と確認結果

2026年12月22日のSentinel-2Bの赤・緑・青・近赤外を使用しました。1 m直接推定では、同じシーンを100 mに粗くして元の10 mの明暗を復元するように小型の畳み込みニューラルネットワークを学習させました。欠測と検証用5区画を除いた372,166か所が切り出し候補です。そこから重複を許して延べ21,600回抽出し、1,800回モデルを更新しました。学習後は10 mの観測を入力して1 m間隔で明暗を推定し、色は元の観測から補間しました。

学習から除外した5区画の中央部で、2通りの方法で粗くした100 m画像から10 m画像を復元しました。下表は計10条件でのRGB平均絶対誤差（0～255）です。数値が小さいほど、この復元試験で元の観測に近づきました。実際の10 m→1 m推定の誤差は分かりません。

| 比較手法 | 平均絶対誤差 |
| --- | ---: |
| 三次補間 | 24.89 |
| 公開版と同じOpenSRの手法 | 24.70 |
| 独自モデルによる直接推定 | 24.37 |
| OpenSRによる2段推定 | 26.87 |

2段推定はOpenSRの2.5 m出力を4 m間隔に調整し、再びOpenSRを適用した参考例です。2回目はモデルが想定する入力条件から外れ、実在を確かめられない模様が強く出ます。

## 地図用の再生成

[公開版の再生成手順](super-resolution.md#再生成する場合)に沿ってPython環境と入力データを準備し、`tools/infer_sr.py` まで実行してから以下を順に実行します。ブラウザ試験にはプロジェクトのNode.js依存関係とChromeまたはChromiumを使います。

```powershell
data/work/sr/env/Scripts/python.exe -B tools/train_1m.py
data/work/sr/env/Scripts/python.exe -B tools/package_1m.py direct
data/work/sr/env/Scripts/python.exe -B tools/second_pass_1m.py --map
data/work/sr/env/Scripts/python.exe -B tools/package_1m.py two-pass
npm.cmd run build
npm.cmd test
npm.cmd run test:sr
npm.cmd run test:web
```

2段目はCPUが既定です。CUDA対応のPyTorch環境では `--map --device cuda` でも実行できます。出力は `src/data/20261222-direct.pmtiles` と `src/data/20261222-two-pass.pmtiles` です。モデルと中間ファイルはGit管理外の `data/work/sr/one-metre/` に保存します。

## 中央部だけで試す場合

学習後に次を実行すると、中央2.56 km四方の比較用HTML（`test-results/ai-1m.html`）と直接推定のGeoTIFF（`test-results/kamiseya-20261222-ai-1m.tif`、EPSG:32654）が得られます。復元試験の数値は `test-results/ai-1m-scores.json` に保存します。

```powershell
data/work/sr/env/Scripts/python.exe -B tools/trial_1m.py
data/work/sr/env/Scripts/python.exe -B tools/second_pass_1m.py
data/work/sr/env/Scripts/python.exe -B tools/check_1m.py
data/work/sr/env/Scripts/python.exe -B tools/view_1m.py
node tests/trial-1m.mjs
```

Contains modified Copernicus Sentinel data 2026
