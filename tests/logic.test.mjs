import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { withPale } from '../src/pale.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { periods, home, places, sceneInfo, navigation, defaultPair } from '../src/catalog.ts'
import { setPeriod, inArea, metersPerPixel, tileAt, tileURL, layout, distance, splitAt, frame, maxZoom } from '../src/model.ts'

test('date selectors preserve distinct dates and swap on collision', () => {
  const [left,right] = defaultPair
  assert.deepEqual(setPeriod(defaultPair, 'before', right), [right,left])
  assert.deepEqual(setPeriod(defaultPair, 'after', left), [right,left])
  assert.deepEqual(setPeriod(defaultPair, 'before', 5), [5,right])
  assert.deepEqual(setPeriod(defaultPair, 'before', periods.length), defaultPair)
  assert.equal(periods[defaultPair[0]].id,'nendophoto2007')
  assert.equal(periods[defaultPair[1]].id,'sentinel')
})
test('all curated places inside the navigation area and the local scene', () => {
  const [w,s,e,n]=sceneInfo.bounds
  assert.equal(places.length,new Set(places.map(p=>p.id)).size)
  for (const p of places){
    assert.ok(inArea(p.point))
    assert.ok(p.point[0]>w && p.point[0]<e && p.point[1]>s && p.point[1]<n)
    assert.equal(new URL(p.href).protocol,'https:')
  }
  assert.ok(inArea(navigation.slice(0,2)))
  assert.ok(!inArea([140,35.49]) && !inArea([NaN,35.49]))
  assert.ok(distance(home,home)===0)
  assert.ok(Math.abs(distance(home,[home[0],home[1]+.001])-111.32)<.01)
})
test('tile addresses match observed GSI photos, using XYZ rather than TMS', () => {
  assert.deepEqual(tileAt(places[1].point,17),{x:116319,y:51699})
  assert.deepEqual(tileAt(places[2].point,15),{x:29079,y:12925})
  assert.deepEqual(tileAt(places[3].point,15),{x:29080,y:12924})
  assert.equal(tileURL(periods[4].url,17,116319,51699),'https://cyberjapandata.gsi.go.jp/xyz/nendophoto2007/17/116319/51699.png')
  assert.ok(periods.every(p=>p.id!=='gazo3' && p.id!=='ort_USA10'))
  assert.ok(new Set(periods.map(p=>p.id)).size===periods.length)
})
test('PLATEAU-Ortho uses XYZ tiles and distinguishes delivery year from capture date', () => {
  const i=periods.findIndex(p=>p.provider==='plateau')
  const p=periods[i]
  assert.equal(periods[i-1].id,'nendophoto2019')
  assert.equal(periods[i+1].id,'sentinel')
  assert.equal(p.label,'2023年度提供')
  assert.match(p.detail,/撮影日は未確認/)
  assert.deepEqual([p.min,p.max],[10,19])
  assert.equal(maxZoom+1,p.max)
  const {x,y}=tileAt(home,15)
  assert.equal(tileURL(p.url,15,x,y),'https://tile.plateauview.mlit.go.jp/tiles/plateau-ortho-2023/15/29080/12924.png')
  assert.deepEqual(setPeriod([4,i],'before',i),[i,4])
})
test('zoom changes ground resolution, split is independent of the camera',()=>{
  const m=metersPerPixel(35.49,14)
  assert.ok(m>3.88&&m<3.90)
  assert.equal(metersPerPixel(35.49,15),m/2)
  assert.equal(splitAt('before',35),100)
  assert.equal(splitAt('after',35),0)
  assert.equal(splitAt('compare',35),35)
  assert.equal(splitAt('compare',115),100)
  assert.equal(splitAt('compare',-9),0)
})
test('an overview fits the main controls and the 2007 northern limit',()=>{
  for(const [w,h] of [[360,586],[390,790],[844,342],[1360,760],[1920,1018]]){
    const {x,y,zoom,padding}=layout(w,h)
    assert.ok(y>0&&x>0&&y<h&&x<w)
    assert.equal(x,w/2 + padding.left/2)
    assert.equal(y,h/2 + padding.top/2)
    assert.ok(zoom>=13&&zoom<17)
    assert.ok((y-(w<560?145:0))*metersPerPixel(home[1],zoom)<1210)
  }
})

test('paired cameras have equal integer dimensions and a narrow seam in every orientation',()=>{
  for (const [w,h] of [[1280,744],[1249,763],[360,586],[391,789],[568,272],[844,342],[820,1118]]){
    const view=frame(w,h,'sync')
    const {paneW,paneH,shiftX,shiftY,rows}=view
    assert.equal(rows,w<h)
    assert.ok(Number.isInteger(paneW)&&Number.isInteger(paneH))
    assert.equal(paneW+shiftX,w)
    assert.equal(paneH+shiftY,h)
    const gap=rows?shiftY-paneH:shiftX-paneW
    assert.ok(gap===2||gap===3)
    assert.equal(view.x,paneW/2)
    assert.equal(view.y,paneH/2)
  }
  assert.equal(splitAt('sync',0),50)
  assert.ok(Math.abs(metersPerPixel(35.49,16-1) - 1.945)<.003)
})

test('the MapLibre style blends the photo with lines and keeps labels on top',()=>{
  const photo={id:'photo', type:'raster',source:'photo'}
  for(const blend of ['normal','multiply']){
    const style=withPale(photo,.75,blend)
    style.sources.photo={type:'raster',tiles:[periods[4].url], tileSize:256}
    assert.deepEqual(validateStyleMin(style).map(e=>e.message),[])
    const ids=style.layers.map(layer=>layer.id)
    assert.equal(ids.at(-1),'names')
    assert.equal(ids.indexOf('roads')<ids.indexOf('photo'),blend==='multiply')
    assert.equal(style.layers[ids.indexOf('photo')].paint['raster-layer-blend'],blend)
    assert.equal(style.sources.optimal.maxzoom,16)
  }
})
