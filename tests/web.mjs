import { createServer, preview } from 'vite'
import assert from 'node:assert/strict'
import { launch, contextFor } from './browser-util.mjs'

const browser = await launch()
const listen = { host: '127.0.0.1', port: 0, open: false }
try {
  for(const mode of ['preview','dev']){
    const server = mode === 'dev' ? await createServer({server:listen, logLevel:'error'}) :
      await preview({preview:listen,logLevel:'error'})
    try {
      if(mode==='dev') await server.listen()
      const url='http://127.0.0.1:'+server.httpServer.address().port+'/'
      const {page,log}=await contextFor(browser,{width:958,height:737},false,url)
      await page.selectOption('#after',{label:'2023年度提供'})
      await page.click('#settings-open')
      await page.check('#pale')
      await page.waitForFunction(()=>document.getElementById('loading').hidden)
      await page.waitForTimeout(620)
      assert.ok(log.ranges.length>1)
      assert.ok(log.requests.some(url=>url.startsWith('https://tile.plateauview.mlit.go.jp/tiles/plateau-ortho-2023/')))
      assert.ok(await page.locator('#plateau-credit').isVisible())
      assert.ok(!(await page.locator('#failure').isVisible()))
      assert.ok(!(await page.locator('#fatal').isVisible()))
      const archive = /20261222-ai[^/]*\.pmtiles$/
      assert.ok(!await page.evaluate(source => performance.getEntriesByType('resource').some(
        entry => new RegExp(source).test(entry.name)),archive.source), 'AI data should be loaded on request')
      await page.route(archive, route => route.fulfill({status:503}))
      await page.click('#compare-ai')
      await page.waitForSelector('#failure')
      assert.match(await page.textContent('#error-text'), /右の一部を読み込めません/)
      await page.unroute(archive)
      const requests = []
      page.on('response', r => {
        if(archive.test(r.url())) requests.push([r.status(),r.request().headers().range,Number(r.headers()['content-length'])])
      })
      await page.click('#retry')
      await page.waitForFunction(() => !document.querySelector('#ai-credit').hidden)
      await page.waitForTimeout(900)
      await page.waitForSelector('#loading',{state:'hidden'})
      assert.ok(!await page.isVisible('#failure'), await page.textContent('#error-text'))
      assert.ok(requests.length > 1 && requests.every(([code,range]) => code === 206 && /^bytes=/.test(range)),JSON.stringify(requests))
      const bytes = requests.reduce((sum, entry) => sum + entry[2], 0)
      assert.ok(bytes > 0 && bytes < 1_000_000, 'Expected less than 1 MB in this viewport, got '+bytes)
      assert.ok(await page.isVisible('#optimal-credit'))
      assert.ok(!await page.isVisible('#gsi') && !await page.isVisible('#plateau-credit'))
      assert.deepEqual(log.errors,[])
      assert.deepEqual(log.warnings,[])
      await page.close()
      console.log(mode+' rendered the vector layer and recovered AI tiles via '+requests.length+' range requests ('+bytes+' bytes)')
      const mobile = await contextFor(browser,{width:390,height:844},true,url+'#ai')
      try {
        await mobile.page.waitForSelector('#ai-credit')
        assert.equal(await mobile.page.textContent('#scale'),'50 m')
        await mobile.page.waitForFunction(source => performance.getEntriesByType('resource').some(
          entry => new RegExp(source).test(entry.name)),archive.source)
        await mobile.page.waitForTimeout(640)
        await mobile.page.waitForSelector('#loading',{state:'hidden'})
        const sizes = await mobile.page.evaluate(source => performance.getEntriesByType('resource')
          .filter(entry => new RegExp(source).test(entry.name)).map(entry => entry.encodedBodySize),archive.source)
        const total = sizes.reduce((a,b) => a+b,0)
        assert.ok(total>0 && total<1_000_000)
        assert.ok(!await mobile.page.isVisible('#failure'))
        assert.deepEqual(mobile.log.requests,[])
        assert.deepEqual(mobile.log.errors,[])
        assert.deepEqual(mobile.log.warnings,[])
        console.log(mode+' mobile #ai loaded '+total+' bytes of AI tiles')
      } finally { await mobile.page.close() }
    }finally{
      await server.close()
    }
  }
}finally{await browser.close()}
