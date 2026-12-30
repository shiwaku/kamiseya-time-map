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
      assert.deepEqual(log.errors,[])
      assert.deepEqual(log.warnings,[])
      await page.close()
      console.log(mode+' started on loopback, rendered both maps and loaded the vector archive')
    }finally{
      await server.close()
    }
  }
}finally{await browser.close()}
