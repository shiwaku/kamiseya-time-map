import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PMTiles, TileType } from 'pmtiles'
import { aiId, aiPair, comparisons, defaultPair, directId, twoPassId, isEstimate, periods, sceneInfo, places, home } from '../src/catalog.ts'
import { metersPerPixel, setPeriod, tileAt } from '../src/model.ts'

test('same observation, separately selectable estimates, original still the default', () => {
  const [original, ai] = aiPair
  assert.equal(original, defaultPair[1])
  assert.equal(periods[ai].id, aiId)
  assert.equal(periods[ai].credit, sceneInfo.scene)
  assert.equal(periods[ai].kind, 'AI推定')
  assert.equal(periods[ai].provider, periods[original].provider)
  assert.deepEqual(setPeriod(aiPair, 'before', ai), [ai, original])
  assert.match(periods[ai].detail, /10 m.*2.5 m.*約1 m.*補間/)
  assert.ok(Math.abs(metersPerPixel(home[1], periods[ai].max - 1) - .97245) < .001)
})

test('the three estimates have distinct labels and comparison links', () => {
  const [direct, twoPass] = comparisons.get('ai-1m')
  assert.deepEqual(comparisons.get('ai-direct'), [defaultPair[1], direct])
  assert.deepEqual(comparisons.get('ai-two-pass'), [defaultPair[1], twoPass])
  assert.deepEqual(comparisons.get('ai'), aiPair)
  assert.deepEqual(periods.filter(p => isEstimate(p.id)).map(p => p.label), ['AI 2.5m', 'AI 1m 直接', 'AI 1m 2段'])
  assert.deepEqual(setPeriod([direct, twoPass], 'before', twoPass), [twoPass, direct])
  assert.match(periods[direct].detail, /100 m.*10 m/)
  assert.match(periods[twoPass].detail, /2\.5 m.*4 m.*1 m.*実在しない/)
})

for (const [name, id] of [['ai', aiId], ['direct', directId], ['two-pass', twoPassId]]) {
  test(name + ' tiles cover all six places with expected metadata at each zoom', async () => {
    const bytes = readFileSync('src/data/20261222-' + name + '.pmtiles')
    const archive = new PMTiles({
      getKey: () => id,
      getBytes: async (offset, length) => ({data: Uint8Array.from(bytes.subarray(offset, offset + length)).buffer}),
    })
    const p = periods.find(p => p.id === id)
    const header = await archive.getHeader()
    assert.deepEqual([header.minZoom,header.maxZoom,header.tileType], [p.min,p.max,TileType.Webp])
    const metadata = await archive.getMetadata()
    assert.equal(metadata.scene, sceneInfo.scene)
    assert.equal(metadata.attribution, sceneInfo.credit)
    assert.equal(metadata.observation_m, sceneInfo.pixelSize)
    assert.equal(metadata.prediction_m, id === aiId ? 2.5 : 1)
    if(id === aiId) assert.deepEqual(metadata.luma_detail, {gain: .45, sigma: .65, limit: .03})
    else assert.equal(metadata.method, name)
    if(id === directId) assert.equal(metadata.training_steps, 1800)
    if(id === twoPassId) assert.deepEqual(metadata.intermediate_m, [2.5, 4])
    assert.equal(header.numAddressedTiles, 3598)
    for (const place of places) {
      for (let z = p.min; z <= p.max; z++) {
        const { x,y } = tileAt(place.point, z)
        const tile = await archive.getZxy(z,x,y)
        assert.ok(tile?.data.byteLength > 500, place.title + ' z' + z)
        assert.equal(Buffer.from(tile.data).toString('ascii',8,12), 'WEBP')
      }
    }
  })
}
