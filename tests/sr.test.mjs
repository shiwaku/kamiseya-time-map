import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PMTiles, TileType } from 'pmtiles'
import { aiId, aiPair, defaultPair, periods, sceneInfo, places, home } from '../src/catalog.ts'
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

test('the packaged AI tiles include the date, credit and all six places at each zoom', async () => {
  const bytes = readFileSync('src/data/20261222-ai.pmtiles')
  const archive = new PMTiles({
    getKey: () => aiId,
    getBytes: async (offset, length) => ({data: Uint8Array.from(bytes.subarray(offset, offset + length)).buffer}),
  })
  const p = periods[aiPair[1]]
  const header = await archive.getHeader()
  assert.deepEqual([header.minZoom,header.maxZoom,header.tileType], [p.min,p.max,TileType.Webp])
  const metadata = await archive.getMetadata()
  assert.equal(metadata.scene, sceneInfo.scene)
  assert.equal(metadata.attribution, sceneInfo.credit)
  assert.equal(metadata.observation_m, sceneInfo.pixelSize)
  assert.equal(metadata.prediction_m, 2.5)
  assert.deepEqual(metadata.luma_detail, {gain: .45, sigma: .65, limit: .03})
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
