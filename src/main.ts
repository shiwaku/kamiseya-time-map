import { aiPair, comparisons, defaultPair, home, isEstimate, observationDate, places, periods, providers, twoPassId, type Mode, type Point, type Side, type Blend } from './catalog.ts'
import { clamp, distance, inArea, frame, maxZoom, metersPerPixel, minZoom, setPeriod, splitAt, type Pair } from './model.ts'
import { Comparison } from './renderer.ts'
import { info } from './info.ts'
import './style.css'

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const input = (id: string) => el<HTMLInputElement>(id)
const btn = (id: string) => el<HTMLButtonElement>(id)
const selector = (id: string) => el<HTMLSelectElement>(id)
const stage = el('stage')
const grip = el('grip')
const slider = input('split')
const modes = [...document.querySelectorAll<HTMLButtonElement>('#modes [data-mode]')]
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const place = selector('place')
const startAI = comparisons.get(location.hash.slice(1)) ?? (document.body.hasAttribute('data-compare-ai') ? aiPair : undefined)
const aiZoom = periods[aiPair[1]].max - 1 // 256 px XYZ tiles on a 512 px MapLibre grid
let pair: Pair = startAI ?? defaultPair
let mode: Mode = 'sync'
let lastComparison: 'sync' | 'compare' = 'sync'
let comparison: Comparison
let activePlace = 0
let locating = false
let locationFix: { point: Point, accuracy: number } | undefined
let overview = !startAI
let ratio = 54
let dragPointer: number | undefined
let metrics = frame(stage.clientWidth, stage.clientHeight, mode)
let focusPoint = home
const sides: Side[] = ['before', 'after']
const mapMarkers: Record<Side, HTMLButtonElement[]> = { before: [], after: [] }
const within = (side: Side, id: string) => el((side === 'before' ? 'before-' : '') + id)

function panel(id?: 'settings' | 'story') {
  for (const key of ['settings', 'story']) {
    el(key).hidden = key !== id
    el(key + '-open').setAttribute('aria-expanded', String(key === id))
  }
  if (id === 'story') el('story').scrollTop = 0
}

function notice(message = '') {
  el('notice-text').textContent = message
  el('notice').hidden = !message
}

function updateLabels() {
  const rows = metrics.rows && lastComparison === 'sync'
  stage.dataset.direction = rows ? 'rows' : 'columns'
  for (const side of sides) {
    const index = pair[side === 'before' ? 0 : 1]
    const which = side === 'before' ? (rows ? '上' : '左') : (rows ? '下' : '右')
    el(side + '-side').textContent = which
    const period = periods[index]
    const source = providers[period.provider].name
    selector(side).setAttribute('aria-label', which + 'の比較画像')
    const estimate = isEstimate(period.id)
    const name = source + ' ' + (estimate ? observationDate + ' ' : '') + period.label
    selector(side).title = name
    const canvas = comparison?.views[side].map.getCanvas()
    if (canvas) canvas.setAttribute('aria-label', (mode === 'sync' ? which + 'の地図 ' : '上瀬谷の地図 ') + name)
    modes.find(b => b.dataset.mode === side)!.textContent = which + 'だけ'
    selector(side).value = String(index)
    el(side + '-label').toggleAttribute('data-ai', estimate)
    el(side + '-kind').textContent = estimate ? observationDate : period.provider === 'plateau' ? source :
      period.id === 'sentinel' && pair.some(i => isEstimate(periods[i].id)) ? '元の衛星画像' : period.kind
  }
  const active = mode === 'compare' || mode === 'sync' ? pair : [pair[mode === 'before' ? 0 : 1]]
  const visible = active.map(i => periods[i].provider)
  el('sat-credit').hidden = !visible.includes('sentinel')
  el('ai-credit').hidden = !active.some(i => isEstimate(periods[i].id))
  el('ai-credit').textContent = active.some(i => periods[i].id === twoPassId)
    ? 'AI推定・観測は10m。2段推定の細部は参考用' : 'AI推定・元の観測は10m'
  el('plateau-credit').hidden = !visible.includes('plateau')
  el('optimal-credit').hidden = !input('pale').checked
  // PLATEAU-Ortho also contains nationwide GSI imagery.
  el('gsi').hidden = !visible.includes('gsi') && !visible.includes('plateau')
}

function display(retry = false) {
  const position = splitAt(mode, ratio)
  const changed = stage.dataset.mode !== mode || !stage.dataset.direction
  stage.dataset.mode = mode
  if (changed) {
    el('before-map').inert = mode !== 'sync'
    el('before-plane').hidden = mode !== 'sync'
    resize()
  }
  stage.style.setProperty('--ratio', position + '%')
  slider.value = String(ratio)
  slider.setAttribute('aria-valuetext', `左 ${ratio}%、右 ${100-ratio}%`)
  el('divider').hidden = grip.hidden = mode !== 'compare'
  for (const button of modes) button.setAttribute('aria-pressed', String(button.dataset.mode === mode))
  const pale = input('pale').checked
  el('pale-options').hidden = !pale
  el('amount').textContent = input('opacity').value + '%'
  updateLabels()
  comparison?.show(pair, position, pale ? Number(input('opacity').value) / 100 : 0, selector('blend').value as Blend, retry)
}

function selectPlace(index: number) {
  if (activePlace === index && place.value === String(index)) return
  activePlace = index
  el('story').toggleAttribute('data-place', index > 0)
  for (const side of sides) mapMarkers[side].forEach((button, i) => {
    if (i + 1 === index) button.setAttribute('aria-current', 'location')
    else button.removeAttribute('aria-current')
  })
  place.value = String(index)
  el('story-open').hidden = index < 0
  el('coords').hidden = index >= 0
  if (index < 0) {
    if (!el('story').hidden) panel()
    return
  }
  const selected = places[index]
  el('story-hint').textContent = index === 0 ? '上瀬谷の歴史' : 'この場所の解説'
  btn('story-open').setAttribute('aria-label', el('story-hint').textContent)
  btn('story-open').title = el('story-hint').textContent
  el('story-title').textContent = selected.title
  el('story-text').textContent = selected.text
  const source = el<HTMLAnchorElement>('story-source')
  source.textContent = selected.source + ' ↗'
  source.href = selected.href
  el('story-more').hidden = index !== 0
}

// Keep labels clear of the controls and each other. The selector always lists every point.
function positionMarkers() {
  if (!comparison || !input('pins').checked) return
  const { paneW, paneH, shiftX, shiftY, x, y } = metrics
  const root = stage.getBoundingClientRect()
  const showTarget = input('show-target').checked
  const occupied = ['years', 'zoom', 'modes', 'grip', 'settings', 'story', 'fine-print', 'messages',
    ...(mode === 'sync' ? ['before-label', 'after-label'] : [])]
    .map(id => el(id)).filter(node => !node.hidden && node.offsetHeight)
    .map(node => {
      const b = node.getBoundingClientRect()
      return [b.x - root.x, b.y - root.y, b.width, b.height]
    })
  for (const side of sides) {
    if (side === 'before' && mode !== 'sync') continue
    const map = comparison.views[side].map
    const dx = side === 'after' ? shiftX : 0, dy = side === 'after' ? shiftY : 0
    // Give the selected place first choice of space, keeping its tip clear of the center dot.
    const buttons = mapMarkers[side]
    const current = buttons[activePlace - 1]
    const ordered = current ? [current, ...buttons.filter(b => b !== current)] : buttons
    for (const button of ordered) {
      const selected = button === current
      const p = map.project(places[buttons.indexOf(button) + 1].point)
      const width = button.offsetWidth, height = button.offsetHeight
      const gap = selected && showTarget ? 20 : 6
      const shift = width / 2 - 12
      const offsets = selected ? [0, -shift / 2, shift / 2, -shift, shift] : [0]
      const candidates = offsets.map(offset => ({ offset, below: false }))
      if (selected) candidates.push(...offsets.map(offset => ({ offset, below: true })))
      let visible = false
      for (const { offset, below } of candidates) {
        const left = p.x + offset - width / 2
        const anchor = p.y + (below ? gap : -gap)
        const top = below ? anchor - 6 : anchor - height
        const right = left + width, bottom = top + height + 6
        if (left < 5 || right > paneW - 5 || top < 6 || bottom > paneH - 6) continue
        const radius = selected ? 12 : 23
        if (showTarget && left < x + radius && right > x - radius && top < y + radius && bottom > y - radius) continue
        if (occupied.some(([l, t, w, h]) => left + dx < l + w + 5 && right + dx + 5 > l &&
          top + dy < t + h + 5 && bottom + dy + 5 > t)) continue
        button.style.left = (p.x + offset) + 'px'
        button.style.top = anchor + 'px'
        button.style.setProperty('--tip-x', -offset + 'px')
        button.classList.toggle('below', below)
        occupied.push([left + dx, top + dy, width, height + 6])
        visible = true
        break
      }
      button.style.visibility = visible ? 'visible' : 'hidden'
    }
  }
}

function update() {
  if (!comparison) return
  const map = comparison.active
  const zoom = map.getZoom()
  const center = comparison.center()
  const mpp = metersPerPixel(center[1], zoom)
  if (distance(center, focusPoint) > 12) {
    selectPlace(-1)
    overview = false
  }
  if (Math.abs(zoom - metrics.zoom) > .001 && sides.some(side => comparison.views[side].map.isZooming())) overview = false
  btn('zoom-in').disabled = zoom >= maxZoom - .001
  btn('zoom-out').disabled = zoom <= minZoom + .001
  if (activePlace < 0) el('coords').textContent = `北緯 ${center[1].toFixed(5)}°\n東経 ${center[0].toFixed(5)}°`
  const scale = el('scale')
  const step = [1000, 500, 200, 100, 50, 20, 10].find(v => v <= 90 * mpp) ?? 10
  scale.textContent = step === 1000 ? '1 km' : step + ' m'
  scale.style.width = (step / mpp) + 'px'
  if (locationFix) for (const side of sides) {
    const projected = comparison.views[side].map.project(locationFix.point)
    const marker = within(side, 'location')
    marker.style.left = projected.x + 'px'
    marker.style.top = projected.y + 'px'
    const diameter = 2 * locationFix.accuracy / mpp
    marker.style.width = marker.style.height = diameter + 'px'
  }
  positionMarkers()
}

function goTo(index: number) {
  if (!comparison || !places[index]) return
  notice()
  panel()
  const target = places[index]
  comparison.stop()
  focusPoint = target.point
  comparison.active.jumpTo({ center: target.point, zoom: target.zoom || metrics.zoom })
  overview = index === 0
  selectPlace(index)
  if (overview) {
    ratio = 54
    mode = lastComparison
    display()
  }
  update()
}

function resize() {
  if (!stage.clientWidth || !stage.clientHeight) return
  metrics = frame(stage.clientWidth, stage.clientHeight, mode)
  const { paneW, paneH, x, y } = metrics
  const paired = mode === 'sync'
  stage.style.setProperty('--pane-w', paneW + 'px')
  stage.style.setProperty('--pane-h', paneH + 'px')
  stage.style.setProperty('--target-x', x + 'px')
  stage.style.setProperty('--target-y', y + 'px')
  stage.style.setProperty('--focus-x', paired ? '50%' : x + 'px')
  stage.style.setProperty('--focus-y', paired ? '50%' : y + 'px')
  updateLabels()
  stage.style.setProperty('--readout', el('years').offsetHeight + 'px')
  stage.style.setProperty('--settings-right', (stage.clientWidth - btn('settings-open').getBoundingClientRect().right) + 'px')
  stage.style.setProperty('--story-left', el('selection').getBoundingClientRect().left + 'px')
  const compact = stage.clientHeight <= 472 && stage.clientWidth >= 560
  const safeRow = el('years').offsetTop + el('years').offsetHeight + 28
  stage.style.setProperty('--landscape-grip', (compact ? Math.max(safeRow, y + 44) : 0) + 'px')
  if (!comparison) return
  const fit = overview
  comparison.resize(metrics, fit)
  overview = fit
  update()
}

function locate() {
  if (locating || !comparison) return
  panel()
  locationFix = undefined
  for (const side of sides) within(side, 'location').hidden = true
  if (!window.isSecureContext || !navigator.geolocation) {
    notice('この環境では測位できません。見どころから選んでください。')
    return
  }
  locating = true
  btn('locate').disabled = true
  notice('現在地を確認しています…')
  function finish() {
    locating = false
    btn('locate').disabled = false
  }
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    finish()
    const p: Point = [coords.longitude, coords.latitude]
    if (!inArea(p)) return notice('現在地は上瀬谷周辺の表示範囲外です。見どころから選べます。')
    const accuracy = Math.ceil(coords.accuracy)
    locationFix = { point: p, accuracy }
    for (const side of sides) within(side, 'location').hidden = false
    overview = false
    focusPoint = p
    selectPlace(-1)
    comparison.stop()
    comparison.active.jumpTo({ center: p, zoom: Math.max(15, comparison.active.getZoom()) })
    update()
    notice(`青い点が現在地です。精度の目安は約${accuracy} mです。`)
  }, err => {
    finish()
    const reason = err.code === 1 ? '位置情報の利用が許可されていません。' :
                   err.code === 3 ? '現在地の取得が時間切れになりました。' : '現在地を取得できませんでした。'
    notice(reason + '見どころから選べます。')
  }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 })
}

function initControls() {
  info(() => pair)
  for (const side of ['before', 'after'] as const) {
    const select = selector(side)
    // Native selects can match :focus-visible even when opened by pointer.
    select.onpointerdown = () => select.setAttribute('data-pointer', '')
    select.onkeydown = select.onblur = () => select.removeAttribute('data-pointer')
    let group: HTMLOptGroupElement | undefined
    for (const [i, p] of periods.entries()) {
      const provider = providers[p.provider].name + (p.provider === 'sentinel' ? '（' + observationDate + '）' : '')
      if (group?.label !== provider) {
        group = document.createElement('optgroup')
        group.label = provider
        select.append(group)
      }
      group.append(new Option(p.label, String(i)))
    }
    select.onchange = () => {
      pair = setPeriod(pair, side, Number(select.value))
      if (mode !== 'compare' && mode !== 'sync' && mode !== side) mode = lastComparison
      display()
    }
  }
  places.forEach((p, i) => {
    place.add(new Option(p.title, String(i)))
    if (!i) return
    for (const side of sides) {
      const button = document.createElement('button')
      button.textContent = p.title
      button.setAttribute('aria-controls', 'story')
      button.onclick = () => { goTo(i); panel('story'); btn('story-close').focus({ preventScroll: true }); positionMarkers() }
      mapMarkers[side].push(button)
      within(side, 'markers').append(button)
    }
  })
  const manual = new Option('地図の中心', '-1')
  manual.disabled = true
  place.add(manual)
  activePlace = -1
  selectPlace(0)
  place.onchange = () => goTo(Number(place.value))
  btn('home').onclick = () => goTo(0)
  function compareImages(next: Pair) {
    if (!comparison) return
    panel()
    notice()
    comparison.stop()
    pair = next
    mode = lastComparison = 'sync'
    overview = false
    display()
    comparison.active.jumpTo({ zoom: Math.max(aiZoom, comparison.active.getZoom()) })
    btn('settings-open').focus({ preventScroll: true })
    update()
  }
  for (const [key, next] of comparisons) btn('compare-' + key).onclick = () => compareImages(next)
  window.addEventListener('hashchange', () => {
    const next = comparisons.get(location.hash.slice(1))
    if (next) compareImages(next)
  })
  btn('retry').onclick = () => display(true)
  btn('locate').onclick = locate
  btn('dismiss').onclick = () => notice()
  for (const key of ['settings', 'story'] as const) {
    btn(key + '-open').onclick = () => {
      const show = el(key).hidden
      panel(show ? key : undefined)
      if (show) btn(key + '-close').focus({ preventScroll: true })
      positionMarkers()
    }
    btn(key + '-close').onclick = () => {
      panel()
      btn(key + '-open').focus({ preventScroll: true })
      positionMarkers()
    }
  }
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || el<HTMLDialogElement>('about').open) return
    for (const key of ['story', 'settings']) if (!el(key).hidden) btn(key + '-close').click()
  })
  for (const side of sides) el(side + '-map').addEventListener('pointerdown', () => { panel(); positionMarkers() })
  const closeCoveringPanel = () => { if (!el('settings').hidden || !el('story').hidden) panel() }
  grip.addEventListener('pointerdown', closeCoveringPanel)
  input('show-target').onchange = () => {
    for (const side of sides) within(side, 'target').hidden = !input('show-target').checked
    positionMarkers()
  }
  input('pins').onchange = () => {
    for (const side of sides) within(side, 'markers').hidden = !input('pins').checked
    positionMarkers()
  }
  selector('blend').onchange = () => display()
  input('pale').onchange = () => display()
  input('opacity').oninput = () => display()
  for (const button of modes) button.onclick = () => {
    if (!comparison) return
    panel()
    mode = button.dataset.mode as Mode
    if (mode === 'sync' || mode === 'compare') lastComparison = mode
    if (mode === 'compare' && (ratio === 0 || ratio === 100)) ratio = 50
    display()
    positionMarkers()
  }
  btn('zoom-in').onclick = () => comparison.active.zoomIn({ duration: motion.matches ? 0 : 220 })
  btn('zoom-out').onclick = () => comparison.active.zoomOut({ duration: motion.matches ? 0 : 220 })
  slider.oninput = () => { ratio = slider.valueAsNumber; display() }
  grip.onpointerdown = event => {
    if (dragPointer !== undefined || event.button !== 0) return
    event.preventDefault()
    slider.focus({ preventScroll: true })
    dragPointer = event.pointerId
    grip.setPointerCapture(event.pointerId)
  }
  grip.onpointermove = event => {
    if (dragPointer !== event.pointerId) return
    const rect = stage.getBoundingClientRect()
    ratio = clamp(Math.round(100 * (event.clientX - rect.left) / rect.width), 0, 100)
    display()
  }
  grip.onlostpointercapture = () => { dragPointer = undefined }
  display()
}

initControls()
try {
  comparison = new Comparison(stage, pair, update, ({ loading, issue }) => {
    el('loading').hidden = !loading
    el('failure').hidden = !issue
    if (el('error-text').textContent !== issue) el('error-text').textContent = issue
  }, startAI ? aiZoom : undefined)
  const observer = new ResizeObserver(resize)
  observer.observe(stage)
  observer.observe(el('years'))
  // Credit lines wrap by source and viewport. Keep controls above the actual footer.
  const footer = el('fine-print')
  const creditObserver = new ResizeObserver(() => {
    stage.style.setProperty('--credit-space', (footer.offsetHeight + 8) + 'px')
    update()
  })
  creditObserver.observe(footer)
  resize()
  display()
} catch (error) {
  console.error(error)
  el('fatal').hidden = false
  btn('locate').disabled = true
}
