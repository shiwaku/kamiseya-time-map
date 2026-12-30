import type { LayerSpecification, RasterLayerSpecification, StyleSpecification } from 'maplibre-gl'
import { overlay, type Blend } from './catalog.ts'

// A transparent set of lines and labels for this particular aerial comparison.
// The neutral white base leaves the photo unchanged wherever there are no features.
export function paleLayers(amount: number): LayerSpecification[] {
  const source = 'optimal'
  return [
    {
      id: 'contours', type: 'line', source, 'source-layer': 'Cntr', minzoom: 14,
      paint: { 'line-color': '#987448', 'line-opacity': .48 * amount, 'line-width': .8 },
    },
    {
      id: 'footprints', type: 'line', source, 'source-layer': 'BldA', minzoom: 15,
      paint: { 'line-color': '#6d6157', 'line-opacity': .68 * amount, 'line-width': 1 },
    },
    {
      id: 'river', type: 'line', source, 'source-layer': 'RvrCL',
      paint: { 'line-color': '#2489bf', 'line-opacity': amount, 'line-width': 2 },
    },
    {
      id: 'water-edge', type: 'line', source, 'source-layer': 'WA',
      paint: { 'line-color': '#2489bf', 'line-opacity': amount, 'line-width': 1.4 },
    },
    {
      id: 'roads', type: 'line', source, 'source-layer': 'RdCL',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['match', ['get', 'vt_rdctg'], ['国道','都道府県道','高速自動車国道等'], '#ac7330', '#546d76'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 13, .9, 15, 1.9, 17, 3.4],
        'line-opacity': .82 * amount,
      },
    },
    {
      id: 'road-edge', type: 'line', source, 'source-layer': 'RdEdg', minzoom: 16,
      paint: { 'line-color': '#6b838c', 'line-width': .9, 'line-opacity': .76 * amount },
    },
    {
      id: 'rail', type: 'line', source, 'source-layer': 'RailCL',
      paint: { 'line-color': '#675469', 'line-width': 2, 'line-dasharray': [4, 1.3], 'line-opacity': amount },
    },
    {
      id: 'names', type: 'symbol', source, 'source-layer': 'Anno',
      filter: ['all', ['==', ['geometry-type'], 'Point'], ['has', 'vt_text'],
        ['!=', ['get', 'vt_text'], ''], ['==', ['to-number', ['get', 'vt_text'], -1], -1]],
      layout: {
        'text-field': ['get', 'vt_text'], 'text-font': ['NotoSansJP-Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 12, 16, 15],
        'text-padding': 6, 'text-max-width': 12, 'text-letter-spacing': .035,
      },
      paint: {
        'text-color': '#162f39', 'text-halo-color': '#fffffa', 'text-halo-width': 1.65,
        'text-opacity': Math.min(1, amount * 1.3),
      },
    },
  ]
}

export function withPale(photo: RasterLayerSpecification, amount: number, blend: Blend): StyleSpecification {
  const lines = paleLayers(amount)
  const names = lines.pop()!
  const base = { id: 'blank', type: 'background' as const, paint: { 'background-color': '#fff' } }
  const image = { ...photo, paint: { ...photo.paint, 'raster-layer-blend': blend } }
  const content = blend === 'multiply' ? [...lines, image] : [image, ...lines]
  return {
    version: 8, glyphs: overlay.glyphs,
    sources: {
      optimal: {
        type: 'vector', minzoom: overlay.min, maxzoom: overlay.max,
        tiles: ['kamipm://{z}/{x}/{y}'], attribution: '国土地理院最適化ベクトルタイル',
      },
    },
    layers: [base, ...content, names],
  }
}
