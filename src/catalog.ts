import scene from './data/scene.json' with { type: 'json' }

export type Point = [longitude: number, latitude: number]
export type Side = 'before' | 'after'
export type Mode = 'before' | 'compare' | 'after' | 'sync'
export type Blend = 'multiply' | 'normal'

export const sources = {
  optimal: 'https://github.com/gsi-cyberjapan/optimal_bvmap',
  gsi: 'https://maps.gsi.go.jp/development/ichiran.html',
  plateau: 'https://docs.plateauview.mlit.go.jp/datasets/ortho/',
  plateauProject: 'https://www.mlit.go.jp/plateau/',
  plateauTerms: 'https://www.mlit.go.jp/plateau/site-policy/',
  rules: 'https://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html',
  city: 'https://www.city.yokohama.lg.jp/city-info/seisaku/torikumi/kichi/shisetsu/kamiseya.html',
  road: 'https://www.city.yokohama.lg.jp/kurashi/machizukuri-kankyo/toshiseibi/jokyo/kukakuseiri/kamiseya/pr/kouji_oshirase.files/0007_20241204.pdf',
  survey: 'https://expo2027yokohama.or.jp/assets-wp/uploads/2024/08/24_keikan_20240823.pdf',
  event: 'https://expo2027yokohama.or.jp/about/overview',
  progress: 'https://expo2027yokohama.or.jp/assets/docs/news/07_dai42kairijikaisiryouissiki.pdf#page=110',
  venue: 'https://expo2027yokohama.or.jp/news/detail/001585.html',
  sentinel: scene.source,
  openSR: 'https://huggingface.co/simon-donike/SR-GAN/blob/b31d2728952cfaa022bd1df92d82a54c23cf4f8f/models/sen2-sr/v1/README.md',
  copernicus: 'https://cds.climate.copernicus.eu/licences/ec-sentinel',
  aws: 'https://registry.opendata.aws/sentinel-2-l2a-cogs/',
}

export const providers = {
  gsi: { name: '国土地理院', href: sources.gsi },
  plateau: { name: 'PLATEAU-Ortho', href: sources.plateau },
  sentinel: { name: 'Sentinel-2B', href: scene.source },
}

export type Period = {
  id: string
  label: string
  provider: keyof typeof providers
  credit: string
  kind: '空中写真' | 'オルソ画像' | '衛星画像' | 'AI推定'
  url: string
  min: number
  max: number
  detail: string
}

function aerial(id: string, label: string, ext: 'jpg' | 'png', annual = false): Period {
  return {
    id, label, kind: '空中写真', provider: 'gsi', credit: '国土地理院 ・ ' + id,
    url: `https://cyberjapandata.gsi.go.jp/xyz/${id}/{z}/{x}/{y}.${ext}`,
    min: annual ? 14 : 10, max: annual ? 18 : 17,
    detail: annual
      ? '国土地理院の年度別空中写真。撮影年度を示し、撮影日は場所により異なります。'
      : '国土地理院の年代別写真。表示期間内に撮影された写真をつないだもので、地点ごとの撮影日は未確認です。',
  }
}

export const aiId = 'sentinel-ai'
export const directId = 'sentinel-direct'
export const twoPassId = 'sentinel-two-pass'
export const observationDate = scene.date.replaceAll('-', '.')
export function isEstimate(id: string) {
  return id === aiId || id === directId || id === twoPassId
}
export const periods: Period[] = [
  aerial('ort_old10', '1961–69年', 'png'),
  aerial('gazo1', '1974–78年', 'jpg'),
  aerial('gazo2', '1979–83年', 'jpg'),
  aerial('gazo4', '1987–90年', 'jpg'),
  aerial('nendophoto2007', '2007年度', 'png', true),
  aerial('nendophoto2019', '2019年度', 'png', true),
  {
    id: 'plateau-ortho-2023', label: '2023年度提供', kind: 'オルソ画像',
    provider: 'plateau', credit: '国土交通省 PLATEAU-Ortho',
    url: 'https://tile.plateauview.mlit.go.jp/tiles/plateau-ortho-2023/{z}/{x}/{y}.png',
    min: 10, max: 19,
    detail: '2023年度は横浜市のデータ提供年度です。上瀬谷の撮影日は未確認です。国土地理院の全国最新写真に、国土交通省が整備したオルソ航空写真を組み合わせた画像です。',
  },
  {
    provider: 'sentinel', credit: scene.scene,
    id: 'sentinel', label: observationDate, kind: '衛星画像', url: scene.source,
    min: 0, max: 18,
    detail: '2026年12月22日、Sentinel-2B が観測。地上約10 mを1画素で表します。上瀬谷周辺を切り出し、地図の座標に合わせて再投影・圧縮しました。',
  },
  {
    provider: 'sentinel', credit: scene.scene,
    id: aiId, label: 'AI 2.5m', kind: 'AI推定', url: scene.source,
    min: 14, max: 17,
    detail: '2026年12月22日のSentinel-2Bの観測（10 m/画素）から、OpenSRのSEN2-SRで2.5 m間隔の画像を推定しました。色は元の観測を使い、AIによる明暗の変化を抑えています。約1 mは表示用に補間した画素の間隔です。細かな道や建物の形は実際と異なる場合があります。',
  },
  {
    provider: 'sentinel', credit: scene.scene,
    id: directId, label: 'AI 1m 直接', kind: 'AI推定', url: scene.source,
    min: 14, max: 17,
    detail: '2026年12月22日のSentinel-2Bの観測（10 m/画素）から、独自のAIで明暗を直接1 m間隔に推定しました。同じ日の画像を100 mに粗くし、元の10 mに戻す練習をしたモデルです。色は観測から補間しています。実測の1 m画像との照合はできていません。',
  },
  {
    provider: 'sentinel', credit: scene.scene,
    id: twoPassId, label: 'AI 1m 2段', kind: 'AI推定', url: scene.source,
    min: 14, max: 17,
    detail: '2026年12月22日のSentinel-2Bの観測（10 m/画素）をOpenSRのSEN2-SRで2.5 m間隔に推定し、4 m間隔に縮小してから再び同じモデルで1 m間隔に推定しました。2回目はモデルの想定外の使い方で、実在しない線や模様が現れやすい参考画像です。',
  },
]
export const overlay = {
  id: 'pale', url: 'https://cyberjapandata.gsi.go.jp/xyz/optimal_bvmap-v1/optimal_bvmap-v1.pmtiles',
  glyphs: 'https://gsi-cyberjapan.github.io/optimal_bvmap/glyphs/{fontstack}/{range}.pbf',
  min: 4, max: 16,
}
export const sceneInfo = scene
export const defaultPair: [number, number] = [
  periods.findIndex(p => p.id === 'nendophoto2007'),
  periods.findIndex(p => p.id === 'sentinel'),
]
export const aiPair: [number, number] = [defaultPair[1], periods.findIndex(p => p.id === aiId)]
const direct = periods.findIndex(p => p.id === directId)
const twoPass = periods.findIndex(p => p.id === twoPassId)
export const comparisons = new Map<string, [number, number]>([
  ['ai', aiPair],
  ['ai-direct', [defaultPair[1], direct]],
  ['ai-two-pass', [defaultPair[1], twoPass]],
  ['ai-1m', [direct, twoPass]],
])
export const home: Point = [139.4826, 35.4891]
// A rectangular navigation limit. This is neither a legal boundary nor a visitor access area.
export const navigation = [139.462, 35.471, 139.506, 35.508] as const

export interface Place {
  id: string
  title: string
  point: Point
  zoom: number
  text: string
  source: string
  href: string
}

export const places: Place[] = [
  {
    id: 'area', title: '上瀬谷全体', point: home, zoom: 0,
    text: '2015年6月30日に返還された旧通信施設は約242 ha。うち約100 haが花博の区域です。南北を貫く海軍道路を手がかりに、周辺の畑や建物の変化を探してみてください。',
    source: '横浜市｜旧上瀬谷通信施設', href: sources.city,
  },
  {
    id: 'road', title: '海軍道路', point: [139.48026, 35.48857], zoom: 15.15,
    text: '返還前から市民も通行できた幹線道路です。2007年度の写真で南北に続く並木をたどり、2026年の画像と道幅や沿道の変化を比べてみましょう。横浜市は2024年に拡幅工事に伴う交通の切り替えを案内しました。',
    source: '横浜市｜環状4号線の工事案内（PDF）', href: sources.road,
  },
  {
    id: 'circle', title: '円形の区画', point: [139.48133, 35.48721], zoom: 15.4,
    text: '海軍道路の東側に注目。2007年度の写真では、草地に丸い輪郭が見えます。2019年度に切り替えると、同じ場所に何が残っているでしょうか。元の用途は未確認です。',
    source: '地理院地図｜2007年度の空中写真', href: 'https://maps.gsi.go.jp/#17/35.48721/139.48133/&base=nendophoto2007&ls=nendophoto2007&disp=1',
  },
  {
    id: 'north', title: '北側の建物群', point: [139.48262, 35.49581], zoom: 15.2,
    text: '2007年度の写真には細長い建物が並んでいます。周りの畑と比べながら、2019年度の写真で屋根の輪郭がどう変わったか確かめられます。建物の個別の名称や用途は未確認です。',
    source: '地理院地図｜2007年度の空中写真', href: 'https://maps.gsi.go.jp/#17/35.49581/139.48262/&base=nendophoto2007&ls=nendophoto2007&disp=1',
  },
  {
    id: 'aizawa', title: '相沢川沿いの農地', point: [139.485556, 35.493333], zoom: 15,
    text: '2023年6月の景観調査で、通路から農地とその脇の樹林が記録された辺りです。畑の細かな区切りと、低地に沿う緑の形を見比べてみましょう。',
    source: '博覧会協会｜景観調査 No.34（PDF）', href: sources.survey + '#page=5',
  },
  {
    id: 'horiyato', title: '堀谷戸川周辺', point: [139.490833, 35.4925], zoom: 15,
    text: '2022年9月に、旧施設北東側の通路から川の両側に広がる耕作地が記録されました。空中写真で見える農地がどこまで続いていたか、時期を変えてたどれます。',
    source: '博覧会協会｜景観調査 No.31（PDF）', href: sources.survey + '#page=4',
  },
]
