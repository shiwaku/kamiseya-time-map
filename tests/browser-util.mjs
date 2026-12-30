import { serveVector } from './vector-fixture.mjs'
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export async function launch() {
  const executablePath = process.env.KAMI_BROWSER
  const options = executablePath ? { executablePath } :
    existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' }
  return chromium.launch({ ...options, headless: true, args: ['--enable-unsafe-swiftshader'] })
}

export const localURL = pathToFileURL(resolve('dist/kamiseya.html')).href
mkdirSync('test-results', { recursive: true })

// Deterministic tiles for browser tests only. Both dates receive the same grid for alignment checks.
export async function contextFor(browser, size, touch = false, url = localURL) {
  const page = await browser.newPage({viewport: size, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1, reducedMotion: 'reduce'})
  const log = { errors: [], requests: [], warnings: [], ranges: [], fail: 0, vectorFail: 0 }
  page.setDefaultTimeout(9000)
  const png = await page.evaluate(() => {
    const c=document.createElement('canvas')
    c.width=c.height=256
    const g=c.getContext('2d')
    g.fillStyle='#86a399'
    g.fillRect(0,0,256,256)
    g.fillStyle='#537972'
    for(let i=0;i<256;i+=16){
      g.fillRect(i,0,1,256)
      g.fillRect(0,i,256,1)
    }
    g.fillStyle='#dfefe6'
    g.fillRect(0,0,256,2)
    g.fillRect(0,0,2,256)
    return c.toDataURL().split(',')[1]
  })
  const body=Buffer.from(png,'base64')
  page.on('pageerror', e=>log.errors.push(e.message))
  page.on('console',msg=>{
    if(msg.type()==='warning' && msg.text().startsWith('MapLibre')) log.warnings.push(msg.text().slice(0,175))
    if(msg.type()==='error' && !/Failed to load resource/.test(msg.text())) log.errors.push(msg.text().slice(0,250))
  })
  await page.route('https://**/*', route => {
    log.requests.push(route.request().url())
    if (route.request().url().includes('optimal_bvmap')) return serveVector(route,log)
    return route.fulfill({status:log.fail||200, headers:{'access-control-allow-origin':'*'},contentType:'image/png',body})
  })
  await page.addInitScript(() => {
    window.fix='denied'
    window.requestCount=0
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(ok,fail){
        window.requestCount++
        if(window.fix==='denied') return fail({code:1})
        if(window.fix==='timeout') return fail({code:3})
        ok({coords:{latitude:35.49,longitude:window.fix==='inside'?139.483:140.2,accuracy:12}})
      },
    }})
  })
  await page.goto(url)
  await page.waitForSelector('#after-map canvas')
  await page.waitForSelector('#loading',{state:'hidden'})
  return {page,log}
}

export async function screenshot(page, name) {
  await page.screenshot({ path: 'test-results/' + name + '.png', animations: 'disabled' })
}
