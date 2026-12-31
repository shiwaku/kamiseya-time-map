import assert from 'node:assert/strict'
import { aiPair, comparisons, periods, places, observationDate } from '../src/catalog.ts'
import { contextFor, launch, localURL, screenshot } from './browser-util.mjs'

const browser = await launch()
const settle = async page => {
  await page.waitForTimeout(600)
  await page.waitForSelector('#loading',{state:'hidden'})
  assert.ok(!await page.isVisible('#failure'), await page.textContent('#error-text'))
  assert.ok(!await page.isVisible('#fatal'))
}

// Compare rendered map pixels, excluding controls, labels and the center marker.
// This detects blank tiles, swapped channels and large displacements, not true 1 m detail.
async function sample(page) {
  const clips = []
  const mask = await page.addStyleTag({ content: '#stage>:not(.map),.years label{visibility:hidden!important}' })
  try {
    for (const id of ['before','after']) {
      const clip = await page.locator('#'+id+'-map').boundingBox()
      clips.push((await page.screenshot({clip})).toString('base64'))
    }
  } finally { await mask.evaluate(el => el.remove()) }
  const scores = await page.evaluate(async images => {
    const [left,right] = await Promise.all(images.map(async src => {
      const img = new Image()
      img.src = 'data:image/png;base64,'+src
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const ctx = c.getContext('2d')
      ctx.drawImage(img,0,0)
      const rgba = ctx.getImageData(0,0,c.width,c.height).data
      const pixels = Float32Array.from({length: c.width*c.height}, (_,i) =>
        (rgba[i*4] + 2*rgba[i*4+1] + rgba[i*4+2]) / 4)
      return {pixels, width:c.width, height:c.height}
    }))
    const {pixels:a,width,height} = left
    const b = right.pixels
    // Search for an offset on the same interior samples at every shift.
    function correlation(dx,dy) {
      let n=0,x=0,y=0,xx=0,yy=0,xy=0
      for (let row=4;row<height-4;row+=3) {
        for (let col=4;col<width-4;col+=3) {
          const u=a[row*width+col], v=b[(row+dy)*width+col+dx]
          n++; x+=u; y+=v; xx+=u*u; yy+=v*v; xy+=u*v
        }
      }
      return (n*xy-x*y)/Math.sqrt((n*xx-x*x)*(n*yy-y*y))
    }
    const r=correlation(0,0)
    let peak={dx:0,dy:0,r}
    for (let dy=-4;dy<=4;dy++) for (let dx=-4;dx<=4;dx++) {
      const score=correlation(dx,dy)
      if(score>peak.r) peak={dx,dy,r:score}
    }
    let g0=0,g1=0
    for(let i=1;i<a.length;i++) if(i%width) {
      g0+=Math.abs(a[i]-a[i-1]); g1+=Math.abs(b[i]-b[i-1])
    }
    return {r, dx:peak.dx, dy:peak.dy, edgeRatio:g1/g0}
  },clips)
  assert.ok(scores.r > .8 && scores.r < .999, JSON.stringify(scores))
  assert.ok(Math.max(Math.abs(scores.dx),Math.abs(scores.dy)) <= 1, JSON.stringify(scores))
  assert.ok(scores.edgeRatio > 1.1, JSON.stringify(scores))
  return scores
}

try {
  const {page,log} = await contextFor(browser,{width:1360,height:840},false,
    localURL.replace('kamiseya.html','kamiseya-ai.html'))
  await settle(page)
  assert.deepEqual(log.requests,[], 'Both satellite images should work offline')
  assert.equal(await page.textContent('#before-kind'), '元の衛星画像')
  assert.equal(await page.textContent('#after-kind'), observationDate)
  assert.equal(await page.textContent('#after option:checked'), 'AI 2.5m')
  assert.ok(await page.isVisible('#ai-credit') && await page.isVisible('#sat-credit'))
  assert.equal(await page.textContent('#scale'), '50 m')
  await screenshot(page,'ai-compare')
  console.log('Rendered layers at Z17:',await sample(page))
  await page.click('#info-open')
  assert.match(await page.textContent('#details'), /SEN2-SR.*2.5 m.*約1 m.*補間/)
  await page.click('#info-close')
  await page.click('[data-mode=compare]')
  await page.locator('#split').press('ArrowLeft')
  await settle(page)
  await screenshot(page,'ai-swipe')
  await page.click('[data-mode=before]')
  assert.ok(!await page.isVisible('#ai-credit'))
  await page.click('[data-mode=after]')
  assert.ok(await page.isVisible('#ai-credit'))
  await page.click('[data-mode=sync]')
  await page.selectOption('#before', String(aiPair[1]))
  assert.equal(await page.textContent('#before-kind'), observationDate)
  assert.equal(await page.inputValue('#after'), String(aiPair[0]))
  for (let i=1;i<places.length;i++) {
    await page.selectOption('#place', String(i))
    await page.click('#settings-open')
    await page.click('#compare-ai')
    await settle(page)
    assert.equal(await page.inputValue('#place'), String(i))
    assert.equal(await page.inputValue('#after'), String(aiPair[1]))
    console.log(places[i].title, await sample(page))
    if (places[i].id === 'road') await screenshot(page,'ai-road')
  }
  await page.click('#home')
  await settle(page)
  await screenshot(page,'ai-overview')
  for (const key of ['ai-direct','ai-two-pass','ai-1m']) {
    await page.click('#settings-open')
    if (key === 'ai-1m') await screenshot(page,'ai-map-settings')
    await page.click('#compare-'+key)
    await settle(page)
    const [l,r] = comparisons.get(key)
    assert.equal(await page.textContent('#before option:checked'), periods[l].label)
    assert.equal(await page.textContent('#after option:checked'), periods[r].label)
    assert.equal(await page.textContent('#after-kind'), observationDate)
    assert.equal((await page.textContent('#ai-credit')).includes('2段'), key !== 'ai-direct')
    assert.equal(await page.inputValue('#place'), '0')
    console.log(key, await sample(page))
    await screenshot(page,'map-'+key)
  }
  await page.click('#info-open')
  assert.match(await page.textContent('#details'), /100 m.*2段.*4 m.*想定外/s)
  await page.click('#info-close')
  await page.click('[data-mode=compare]')
  await settle(page)
  await screenshot(page,'map-ai-1m-swipe')
  await page.click('[data-mode=before]')
  assert.ok(await page.isVisible('#ai-credit'))
  assert.doesNotMatch(await page.textContent('#ai-credit'),/2段/)
  await page.click('[data-mode=sync]')
  for (const [width,height] of [[390,844],[320,568],[568,320]]) {
    await page.setViewportSize({width,height})
    await settle(page)
    const credits = await page.locator('#credits').boundingBox()
    const modes = await page.locator('#modes').boundingBox()
    assert.ok(credits.y >= modes.y + modes.height, 'credit overlap')
    assert.ok(await page.isVisible('#ai-credit'))
    await screenshot(page,'ai-'+width)
  }
  assert.deepEqual(log.requests,[])
  assert.deepEqual(log.errors,[])
  assert.deepEqual(log.warnings,[])
  await page.close()
  console.log('F13: local AI comparison, swipe, swap, one-sided and mobile views')
} finally {await browser.close()}
