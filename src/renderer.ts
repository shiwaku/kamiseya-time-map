import * as maplibregl from 'maplibre-gl'
import type { Map as GLMap, StyleSpecification, RasterSourceSpecification, RasterLayerSpecification } from 'maplibre-gl'
import worker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { withPale, paleLayers } from './pale.ts'
import { aiTiles, OptimalTiles } from './tiles.ts'
import 'maplibre-gl/dist/maplibre-gl.css'
import satellite from './data/20261222.webp?url'
import { type Point, type Side, type Blend, type Period, sceneInfo, periods, overlay, home, navigation, isEstimate } from './catalog.ts'
import { type Pair, frame, tileURL, tileAt, minZoom, maxZoom, clamp } from './model.ts'

maplibregl.setWorkerUrl(worker)

type Source = Pick<Period, 'id' | 'url' | 'min' | 'max'>
type Trouble = { layer: string, z: number, x: number, y: number, missing: boolean }
type View = { map: GLMap, key: string, imageFailed: boolean }
type Loading = { loading: boolean, issue: string }
const [w, s, e, n] = sceneInfo.bounds
const nav = navigation
const layerById = new Map<string, Source>(periods.map(p => [p.id, p]))
const blank = { type: 'background' as const, id: 'blank', paint: { 'background-color': '#e4ebe7' } }

function source(p: Source): RasterSourceSpecification {
  return {
    type: 'raster', tileSize: 256, minzoom: p.min, maxzoom: p.max,
    ...(isEstimate(p.id) ? { bounds: [w, s, e, n] as [number, number, number, number] } : {}),
    tiles: ['kamiseya://' + p.id + '/{z}/{x}/{y}'],
  }
}

function style(p: Period | undefined, opacity: number, blend: Blend): StyleSpecification {
  const empty: StyleSpecification = { version: 8, sources: {}, layers: [blank] }
  if (!p) return empty
  const photo: RasterLayerSpecification = {
    id: 'photo', type: 'raster', source: 'photo',
    paint: {
      'raster-fade-duration': 0, 'raster-resampling': 'linear',
    },
  }
  const data = opacity ? withPale(photo, opacity, blend) : empty
  if (!opacity) data.layers.push(photo)
  data.sources.photo = p.id === 'sentinel'
    ? { type: 'image', url: satellite, coordinates: [[w, n], [e, n], [e, s], [w, s]] }
    : source(p)
  return data
}

// A failed request gets a visible hatch instead of revealing another date underneath.
function hatch() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#e8eeeb'
  ctx.fillRect(0, 0, 256, 256)
  ctx.strokeStyle = '#c8d4d0'
  ctx.lineWidth = 1.5
  for (let i = -256; i < 256; i += 16) {
    ctx.moveTo(i, 256)
    ctx.lineTo(i + 256, 0)
  }
  ctx.stroke()
  return canvas
}

export class Comparison {
  readonly active: GLMap
  readonly views: Record<Side, View>
  private failures = new Map<string, Trouble>()
  private optimal = new OptimalTiles()
  private estimates = aiTiles()
  private labelError = false
  private syncing = false
  private blend: Blend = 'multiply'
  private pattern = hatch()
  private fallback?: Promise<Blob>
  private timer?: number
  private pair: Pair
  private split = 54
  private opacity = 0
  private frame = 0
  private loaded: (status: Loading) => void
  private root: HTMLElement
  private update: () => void

  constructor(root: HTMLElement, pair: Pair, changed: () => void, onLoad: (status: Loading) => void, initialZoom?: number) {
    this.root = root
    this.pair = pair
    this.update = changed
    this.loaded = onLoad
    const initial = frame(root.clientWidth, root.clientHeight, 'sync')
    maplibregl.addProtocol('kamipm', async ({ url }, abort) => {
      const [z, x, y] = url.slice('kamipm://'.length).split('/').map(Number)
      try {
        const data = await this.optimal.read(z, x, y, abort.signal)
        this.failures.delete(url)
        return { data }
      } catch (error) {
        if (abort.signal.aborted) throw error
        this.failures.set(url, { layer: overlay.id, x, y, z, missing: false })
        if (this.failures.size > 512) this.failures.delete(this.failures.keys().next().value!)
        this.notify()
        return { data: new ArrayBuffer(0) }
      }
    })
    maplibregl.addProtocol('kamiseya', async ({ url }, abort) => {
      const [id, zoom, col, row] = url.slice('kamiseya://'.length).split('/')
      const layer = layerById.get(id)
      if (!layer || layer.id === 'sentinel') throw new Error('Unknown tile source')
      const z = Number(zoom), x = Number(col), y = Number(row)
      const controller = new AbortController()
      const stop = window.setTimeout(() => controller.abort(), 12500)
      const cancel = () => controller.abort()
      abort.signal.addEventListener('abort', cancel, { once: true })
      let missing = false
      try {
        if (isEstimate(id)) {
          const tile = await this.estimates.get(id)?.getZxy(z, x, y, controller.signal)
          if (!tile) throw new Error('Missing AI tile')
          const data = await decode(new Blob([tile.data], { type: 'image/webp' }))
          this.failures.delete(url)
          return { data }
        }
        const res = await fetch(tileURL(layer.url, z, x, y), { signal: controller.signal, referrerPolicy: 'no-referrer' })
        missing = res.status === 204 || res.status === 404 || res.status === 410
        if (missing || !res.ok) throw new Error('HTTP ' + res.status)
        const blob = await res.blob()
        if (!blob.type.startsWith('image/')) throw new Error('Unexpected tile format')
        const data = await decode(blob)
        this.failures.delete(url)
        // Some successful PNGs include an unobserved strip at a survey boundary.
        if (layer.url.endsWith('.png') && typeof ImageBitmap !== 'undefined' && data instanceof ImageBitmap) {
          const mask = document.createElement('canvas')
          mask.width = mask.height = 256
          const c = mask.getContext('2d')!
          c.drawImage(data, 0, 0)
          data.close()
          c.globalCompositeOperation = 'destination-over'
          c.drawImage(this.pattern, 0, 0)
          return { data: await createImageBitmap(mask) }
        }
        return { data }
      } catch (error) {
        if (abort.signal.aborted) throw error
        this.failures.set(url, { layer: id, x, y, z, missing })
        if (this.failures.size > 512) this.failures.delete(this.failures.keys().next().value!)
        this.fallback ??= new Promise<Blob>(resolve => this.pattern.toBlob(blob => resolve(blob!)))
        return { data: await decode(await this.fallback) }
      } finally {
        window.clearTimeout(stop)
        abort.signal.removeEventListener('abort', cancel)
      }
    })

    const make = (side: Side, p: Period) => {
      const map = new maplibregl.Map({
        container: side + '-map', style: style(p, 0, this.blend), center: home, zoom: initialZoom ?? initial.zoom,
        interactive: true, attributionControl: false, maplibreLogo: false,
        minZoom, maxZoom, maxBounds: [[w, s], [e, n]], renderWorldCopies: false,
        pitchWithRotate: false, dragRotate: false, touchPitch: false, maxPitch: 0,
        trackResize: false, maxTileCacheSize: 64, fadeDuration: 0,
        locale: { 'Map.Title': '上瀬谷の写真地図' },
      })
      map.setPadding(initial.padding)
      map.touchZoomRotate.disableRotation()
      map.keyboard.disableRotation()
      const view = { map, key: p.id, imageFailed: false }
      map.on('error', event => {
        if ('sourceId' in event && event.sourceId === 'photo') view.imageFailed = true
        else if (this.opacity) this.labelError = true
        console.warn('MapLibre', event.error.message)
        this.notify()
      })
      map.on('idle', () => this.notify())
      map.on('sourcedata', () => this.notify())
      map.on('sourcedataloading', () => this.notify())
      return view
    }
    this.views = { after: make('after', periods[pair[1]]), before: make('before', periods[pair[0]]) }
    this.active = this.views.after.map
    for (const { map } of Object.values(this.views)) {
      const other = map === this.active ? this.views.before.map : this.active
      const stopOther = () => { if (!this.syncing) other.stop() }
      map.on('mousedown', stopOther)
      map.on('touchstart', stopOther)
      map.on('move', () => {
        if (this.syncing) return
        this.syncing = true
        try {
          other.jumpTo({ center: map.getCenter(), zoom: map.getZoom(), padding: map.getPadding() })
        } finally {
          this.syncing = false
        }
        this.update()
      })
      map.on('moveend', () => {
        if (this.syncing) return
        const [lng, lat] = this.center()
        const x = clamp(lng, nav[0], nav[2]), y = clamp(lat, nav[1], nav[3])
        if (Math.abs(x - lng) + Math.abs(y - lat) > 1e-7) map.jumpTo({ center: [x, y] })
        this.notify()
      })
    }
  }

  center(): Point {
    return this.active.getCenter().toArray()
  }

  stop() {
    this.active.stop()
    this.views.before.map.stop()
  }

  resize(view: ReturnType<typeof frame>, overview: boolean) {
    this.stop()
    const camera = { center: this.active.getCenter(), padding: view.padding, zoom: overview ? view.zoom : this.active.getZoom() }
    this.syncing = true
    try {
      for (const { map } of Object.values(this.views)) {
        map.resize()
        map.jumpTo(camera)
      }
    } finally {
      this.syncing = false
    }
    this.notify()
  }

  show(pair: Pair, split: number, opacity: number, blend: Blend, force = false) {
    const strengthChanged = this.opacity !== opacity
    const blendChanged = this.blend !== blend
    this.split = split
    this.pair = pair
    this.opacity = opacity
    this.blend = blend
    if (!opacity || force) this.labelError = false
    if (force) {
      this.failures.clear()
      this.optimal = new OptimalTiles()
      this.estimates = aiTiles()
    }
    for (const side of ['before', 'after'] as const) {
      const view = this.views[side]
      const before = side === 'before'
      const visible = before ? split > 0 : split < 100
      const comparing = this.root.dataset.mode === 'compare'
      const p = visible || comparing ? periods[pair[before ? 0 : 1]] : undefined
      const key = p ? p.id + (opacity ? '-pale' : '') : ''
      if (force || view.key !== key) {
        view.imageFailed = false
        view.key = key
        view.map.setStyle(style(p, opacity, blend), { diff: false })
      } else if (p && opacity && (blendChanged || strengthChanged)) {
        const map = view.map
        if (!map.getLayer('names')) {
          map.setStyle(style(p, opacity, blend), { diff: false })
          continue
        }
        if (blendChanged) {
          map.moveLayer('photo', blend === 'multiply' ? 'names' : 'contours')
          map.setPaintProperty('photo', 'raster-layer-blend', blend)
        }
        if (strengthChanged) {
          for (const layer of paleLayers(opacity)) {
            for (const [property, value] of Object.entries(layer.paint ?? {})) {
              if (property === 'line-opacity' || property === 'text-opacity') map.setPaintProperty(layer.id, property, value)
            }
          }
        }
      }
    }
    this.notify()
  }

  private notify() {
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      const loading = Object.values(this.views).some(v => v.key && !v.map.loaded())
      const issue = this.issues()
      if (this.timer === undefined && loading) {
        this.timer = window.setTimeout(() => {
          this.loaded({ loading: true, issue: this.issues() })
        }, 550)
      }
      if (!loading || issue) {
        window.clearTimeout(this.timer)
        this.timer = undefined
        this.loaded({ loading: false, issue })
      }
    })
  }

  private issues() {
    if (Object.values(this.views).some(v => v.imageFailed && v.key)) return '画像を表示できません。'
    if (this.opacity && this.labelError) return '淡色地図の一部を読み込めません。'
    if (!this.failures.size) return ''
    const failures = [...this.failures.values()]
    const issues: string[] = []
    let connection = false
    const check = (layer: Source, name: string, start: number, end: number) => {
      if (start >= end) return
      const zoom = this.active.getZoom()
      const z = clamp(layer.id === 'pale' ? Math.floor(zoom) : Math.round(zoom + 1), layer.min, layer.max)
      const { clientWidth: width, clientHeight: height } = this.active.getContainer()
      const nw = tileAt(this.active.unproject([width * start, 0]).toArray(), z)
      const se = tileAt(this.active.unproject([width * end, height]).toArray(), z)
      const visible = failures.filter(t => t.layer === layer.id && t.z === z &&
        t.x >= nw.x && t.x <= se.x && t.y >= nw.y && t.y <= se.y)
      if (visible.length) issues.push(name)
      if (visible.some(t => !t.missing)) connection = true
    }
    const both = this.root.dataset.mode === 'sync'
    const rows = this.root.dataset.direction === 'rows'
    check(periods[this.pair[0]], rows ? '上' : '左', 0, both ? 1 : this.split / 100)
    check(periods[this.pair[1]], rows ? '下' : '右', both ? 0 : this.split / 100, 1)
    if (this.opacity) check(overlay, '淡色地図', 0, 1)
    if (!issues.length) return ''
    return issues.join('・') + (connection ? 'の一部を読み込めません。' : 'に未収録の範囲があります。')
  }
}

async function decode(blob: Blob) {
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob)
  return blob.arrayBuffer()
}
