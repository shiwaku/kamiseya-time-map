import assert from 'node:assert/strict'
import {launch,contextFor,screenshot} from './browser-util.mjs'
import {overlay} from '../src/catalog.ts'

const browser=await launch()
const size={width:1140,height:730}
const settle=async page=>{
  await page.waitForFunction(()=>document.getElementById('loading').hidden)
  await page.waitForTimeout(480)
}

// Look at the composited WebGL images, excluding the floating control panels.
async function sample(page) {
  const mask=await page.addStyleTag({content:
    'header,.plane,.panel,#messages,.years label,#loading,#fine-print{opacity:0!important}'})
  try{
    const frames=[]
    for (const side of ['before','after']) {
      const clip=await page.locator('#'+side+'-map').boundingBox()
      const buffer=await page.screenshot({clip,animations:'disabled'})
      frames.push(buffer)
    }
    assert.ok(frames[0].equals(frames[1]),'identical photos with the same vector style should match')
    return frames[0].toString('base64')
  }finally{await mask.evaluate(el=>el.remove())}
}

async function differences(page,pair){
  return page.evaluate(async pair=>{
    const arrays=await Promise.all(pair.map(async data=>{
      const img=new Image()
      img.src='data:image/png;base64,'+data
      await img.decode()
      const c=document.createElement('canvas')
      c.width=img.width
      c.height=img.height
      const ctx=c.getContext('2d')
      ctx.drawImage(img,0,0)
      return ctx.getImageData(0,0,c.width,c.height).data
    }))
    const [a,b]=arrays
    let lighter=0,darker=0
    for(let i=0;i<a.length;i+=4) {
      const d=a[i]+a[i+1]+a[i+2]-b[i]-b[i+1]-b[i+2]
      if(d>6)lighter++
      if(d< -6)darker++
    }
    return {lighter,darker}
  },pair)
}

try {
  const {page,log}=await contextFor(browser,size)
  await page.selectOption('#after',{label:'2023年度提供'})
  await settle(page)
  assert.equal(log.ranges.length,0)
  const off=await sample(page)
  await page.click('#settings-open')
  await page.check('#pale')
  await settle(page)
  assert.equal(await page.inputValue('#blend'),'multiply')
  assert.equal(await page.inputValue('#opacity'),'75')
  assert.equal(await page.getAttribute('#optimal-credit','href'),'https://github.com/gsi-cyberjapan/optimal_bvmap')
  assert.ok(log.requests.includes(overlay.url))
  assert.equal(log.ranges.filter(([start])=>start===0).length,1)
  assert.ok(log.ranges.length>1)
  assert.ok(!await page.locator('#failure').isVisible())
  const count=log.ranges.length
  const mult=await sample(page)
  const result=await differences(page,[mult,off])
  assert.ok(result.darker>200,'multiply must render vector linework')
  if(!process.env.KAMI_VECTOR) assert.equal(result.lighter,0,'on the label-free fixture no multiply pixel can be brighter')
  await page.selectOption('#blend','normal')
  await settle(page)
  const normal=await sample(page)
  const compared=await differences(page,[mult,normal])
  assert.ok(compared.darker>200,'multiply must darken the same linework relative to normal')
  await page.selectOption('#blend','multiply')
  await page.locator('#opacity').press('Home')
  assert.equal(await page.textContent('#amount'),'10%')
  await settle(page)
  const light=await sample(page)
  const faded=await differences(page,[mult,light])
  assert.ok(faded.darker>200)
  assert.equal(log.ranges.length,count,'changing opacity or blend should not reload data')
  await page.click('#settings-close')
  await page.click('#modes [data-mode=compare]')
  await page.click('#modes [data-mode=after]')
  await page.click('#modes [data-mode=sync]')
  await settle(page)
  assert.equal(await page.inputValue('#opacity'),'10')
  await page.selectOption('#after',{label:'2026.12.22'})
  await page.selectOption('#place','1')
  await settle(page)
  assert.equal(await page.inputValue('#blend'),'multiply')
  assert.ok(await page.locator('#optimal-credit').isVisible())
  await screenshot(page,process.env.KAMI_VECTOR?'gsi-pmtiles':'sample-pmtiles')
  assert.deepEqual(log.errors,[])
  assert.deepEqual(log.warnings,[])
  console.log('F09: PMTiles, identical sides, native multiply and strength', {result,compared,faded})
  await page.close()

  const test=await contextFor(browser,{width:360,height:640},true)
  const mobile=test.page
  test.log.vectorFail=503
  await mobile.click('#settings-open')
  await mobile.check('#pale')
  await mobile.click('#settings-close')
  await mobile.waitForSelector('#failure')
  assert.match(await mobile.textContent('#error-text'),/淡色地図/)
  await screenshot(mobile,'vector-outage')
  test.log.vectorFail=0
  await mobile.click('#retry')
  await mobile.waitForSelector('#failure',{state:'hidden'})
  await settle(mobile)
  assert.ok(test.log.ranges.length>1)
  assert.ok(!await mobile.locator('#failure').isVisible())
  await mobile.click('#settings-open')
  await mobile.uncheck('#pale')
  await mobile.click('#settings-close')
  assert.ok(!await mobile.locator('#optimal-credit').isVisible())
  assert.deepEqual(test.log.errors,[])
  console.log('F10: vector service outage, retry, disabling layer')
} finally {await browser.close()}
