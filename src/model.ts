import { home, navigation, periods, type Mode, type Point, type Side } from './catalog.ts'

export type Pair = [number, number]
export const minZoom = 13
// With 256 px XYZ tiles, MapLibre zoom 18 loads PLATEAU-Ortho at Z19.
export const maxZoom = 18
export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))

export function setPeriod(pair: Pair, side: Side, next: number): Pair {
  if (!periods[next]) return pair
  const [l, r] = pair
  if (side === 'before') return [next, r === next ? l : r]
  return [l === next ? r : l, next]
}

export function splitAt(mode: Mode, ratio: number) {
  return mode === 'sync' ? 50 : mode === 'before' ? 100 : mode === 'after' ? 0 : clamp(ratio, 0, 100)
}

export function inArea([lng, lat]: Point) {
  const [west, south, east, north] = navigation
  return lng >= west && lng <= east && lat >= south && lat <= north
}

export function metersPerPixel(latitude: number, zoom: number) {
  return 40075016.68557849 * Math.cos(latitude * Math.PI / 180) / (512 * 2 ** zoom)
}

export function distance(a: Point, b: Point) {
  const east = (a[0] - b[0]) * Math.cos((a[1] + b[1]) * Math.PI / 360)
  return Math.hypot(east, a[1] - b[1]) * 111319.49
}

// Use the same geographic center for both cameras, even when controls shift the visual center.
export function layout(width: number, height: number) {
  const landscape = height <= 472 && width >= 560
  const left = landscape ? Math.round(clamp(width * .25, 100, 245)) : 0
  const top = !landscape && width < 730 ? Math.min(93, height * .18) : 0
  const padding = { top, left, bottom: 0, right: 0 }
  const x = (width + left) / 2, y = (height + top) / 2
  const availableW = Math.max(250, width - left - (width >= 980 ? 320 : 22))
  const availableH = Math.max(200, height - top - (landscape ? 54 : 105))
  // Keep the northern edge of the 2007 survey (35.50°) above the unobstructed viewport.
  const visibleNorth = y - (width < 560 ? 145 : 0)
  const resolution = Math.min(Math.max(1960 / availableW, 1960 / availableH), 1180 / Math.max(100, visibleNorth))
  const zoom = clamp(Math.log2(metersPerPixel(home[1], 0) / resolution), minZoom, 15.25)
  return { padding, zoom, x, y }
}

export function tileAt([lng, lat]: Point, z: number) {
  const n = 2 ** z
  const x = Math.floor(n * (lng + 180) / 360)
  const y = Math.floor(n * (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2)
  return { x, y }
}

export function tileURL(template: string, z: number, x: number, y: number) {
  return template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))
}

// Each map gets the same integer pixel extent. The 2–3 px gap absorbs odd screen sizes.
export function frame(width: number, height: number, mode: Mode) {
  const rows = width < height + 50
  const paired = mode === 'sync'
  const paneW = paired && !rows ? Math.floor((width - 2) / 2) : width
  const paneH = paired && rows ? Math.floor((height - 2) / 2) : height
  const shiftX = width - paneW, shiftY = height - paneH
  if (!paired) return { ...layout(width, height), rows, paneW, paneH, shiftX, shiftY }
  const padding = { top: 0, left: 0, right: 0, bottom: 0 }
  const northLimit = 1175 / (paneH / 2)
  const resolution = Math.min(northLimit, 1960 / Math.max(160, Math.min(paneW - 26, paneH - 45)))
  const zoom = clamp(Math.log2(metersPerPixel(home[1], 0) / resolution), minZoom, 15.25)
  return { rows, paneW, paneH, shiftX, shiftY, padding, x: paneW / 2, y: paneH / 2, zoom }
}
