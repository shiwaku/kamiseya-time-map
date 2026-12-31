import { aiId, twoPassId, periods, places, providers, sceneInfo, sources } from './catalog.ts'
import type { Pair } from './model.ts'
import license from '../node_modules/maplibre-gl/LICENSE.txt?raw'
import pmLicense from './licenses.txt?raw'

const text = (tag: string, content: string) => {
  const element = document.createElement(tag)
  element.textContent = content
  return element
}
function link(label: string, url: string) {
  const a = document.createElement('a')
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  a.href = url
  a.textContent = label + ' ↗'
  return a
}

export function info(read: () => Pair) {
  const byId = (id: string) => document.getElementById(id)!
  const about = byId('about') as HTMLDialogElement
  const details = byId('details')
  byId('license').textContent = 'MapLibre GL JS\n' + license + '\n' + pmLicense
  ;(byId('optimal-credit') as HTMLAnchorElement).href = sources.optimal
  for (const id of ['progress-photo', 'progress-detail']) (byId(id) as HTMLAnchorElement).href = sources.progress
  ;(byId('venue') as HTMLAnchorElement).href = sources.venue
  ;(byId('gsi') as HTMLAnchorElement).href = sources.gsi
  ;(byId('plateau-credit') as HTMLAnchorElement).href = sources.plateauProject
  ;(byId('story-more') as HTMLAnchorElement).href = sources.event
  byId('sat-credit').textContent = sceneInfo.credit
  for (const place of places) {
    const p = text('p', place.title + '　' + place.text + ' ')
    p.append(link(place.source, place.href))
    byId('place-sources').append(p)
  }
  byId('sources').append('画像を比較し、見どころや淡色地図を独自に重ねています。',
    document.createElement('br'), link('国土地理院 地理院タイル', sources.gsi), ' ・ ', link('利用規約', sources.rules),
    document.createElement('br'), link('国土交通省 PLATEAU-Ortho', sources.plateau), ' ・ ', link('利用条件', sources.plateauTerms),
    document.createElement('br'), sceneInfo.credit, '。', link('Earth Search / AWS', sources.aws), ' ・ ', link('利用条件', sources.copernicus))
  byId('info-open').onclick = () => {
    details.replaceChildren()
    read().forEach((index, i) => {
      const period = periods[index]
      const block = document.createElement('section')
      const label = byId(i ? 'after-side' : 'before-side').textContent + '　' + period.label + ' ｜ ' + period.kind
      const credit = link(period.credit, providers[period.provider].href)
      block.append(text('strong', label), text('p', period.detail), credit)
      if (period.id === aiId || period.id === twoPassId) {
        block.append(document.createElement('br'), link('OpenSR SEN2-SR v1 の仕様と限界', sources.openSR))
      }
      details.append(block)
    })
    if ((byId('pale') as HTMLInputElement).checked) details.append(link('淡色地図　国土地理院最適化ベクトルタイル（試験公開）', sources.optimal),
      text('p', '道路・等高線・建物の輪郭や地名を独自の配色で重ねています。写真とは時期が異なります。'))
    about.showModal()
    about.scrollTop = 0
  }
  byId('info-close').onclick = () => about.close()
  about.onclick = event => {
    if (event.target !== about) return
    const r = about.getBoundingClientRect()
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) about.close()
  }
}
