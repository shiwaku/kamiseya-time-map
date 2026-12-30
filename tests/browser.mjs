import assert from 'node:assert/strict'
import {launch,contextFor,screenshot} from './browser-util.mjs'

const browser=await launch()
const viewport={width:1280,height:808}
const shown=async (page, selector)=>page.locator(selector).isVisible()
const wait=async page=>{
  await page.waitForFunction(()=>document.getElementById('loading').hidden)
  await page.waitForTimeout(250)
}
async function identicalCameras(page) {
  // The two selected photo sources are served the same grid fixture. Compare the actual
  // pixels across the entire viewport, including after movement, with the UI temporarily hidden.
  const style=await page.addStyleTag({content:'header.bar{box-shadow:none!important} .map canvas{outline:none!important} #stage > :not(.map), .years label{opacity:0!important} #before-map{clip-path:none!important}'})
  if(await page.getAttribute('#stage','data-mode')==='sync'){
    const one=await page.locator('#before-map').boundingBox()
    const two=await page.locator('#after-map').boundingBox()
    assert.equal(one.width,two.width)
    assert.equal(one.height,two.height)
    assert(one.x!==two.x||one.y!==two.y)
    const left=await page.screenshot({clip:one,animations:'disabled'})
    const right=await page.screenshot({clip:two,animations:'disabled'})
    await style.evaluate(el=>el.remove())
    assert(left.length>1000 && left.equals(right),'synchronized panes must render identical raster pixels')
    return
  }
  const region=await page.locator('#stage').boundingBox()
  const sample=async()=>page.screenshot({clip:region,animations:'disabled'})
  const left=await sample()
  const rightOnly=await page.addStyleTag({content:'#before-map{visibility:hidden!important}'})
  const right=await sample()
  await rightOnly.evaluate(el=>el.remove())
  await style.evaluate(el=>el.remove())
  assert(left.length>5000 && left.equals(right),'raster pixels must align on both sides')
}

try{
  const {page,log}=await contextFor(browser,viewport)
  await wait(page)
  assert.deepEqual(log.errors,[])
  assert.equal(await page.evaluate(()=>window.requestCount),0)
  assert.equal(await page.inputValue('#before'),'4')
  assert.equal(await page.textContent('#after option:checked'),'2026.12.22')
  assert.ok(!await shown(page,'#plateau-credit'))
  assert.ok(log.requests.length>0 && log.requests.every(url=>url.startsWith('https://cyberjapandata.gsi.go.jp/xyz/nendophoto2007/')))
  assert.ok(await shown(page,'#sat-credit') && await shown(page,'#gsi'))
  assert.equal(await shown(page,'#fatal'),false)
  console.log('F01: dates, source URLs, no startup geolocation')
  await page.selectOption('#after','5')
  await wait(page)
  await identicalCameras(page)
  assert.equal(await page.getAttribute('#stage','data-mode'),'sync')
  assert.equal(await page.getAttribute('#before','aria-label'),'左の比較画像')
  assert.ok(!await shown(page,'#grip'))
  for(const start of [375,1025]) {
    await page.mouse.move(start,460)
    await page.mouse.down()
    await page.mouse.move(start-80,530,{steps:6})
    await page.mouse.up()
    await page.waitForTimeout(650)
    assert.equal(await page.inputValue('#place'),'-1')
    const afterPan=await page.textContent('#coords')
    assert.ok(afterPan.includes('北緯'))
    await identicalCameras(page)
    await page.click('#home')
    await wait(page)
    assert.equal(await page.inputValue('#place'),'0')
  }
  await page.locator('#before-map canvas').press('ArrowLeft')
  await page.waitForTimeout(600)
  assert.equal(await page.inputValue('#place'),'-1')
  await identicalCameras(page)
  await page.click('#home')
  await page.click('#modes [data-mode=compare]')
  await wait(page)
  const thumb=await page.locator('#grip').boundingBox()
  const requests=log.requests.length
  await page.mouse.move(thumb.x+20,thumb.y+20)
  await page.mouse.down()
  await page.mouse.move(220,thumb.y+20,{steps:6})
  await page.mouse.up()
  assert.equal(await page.inputValue('#split'),'17')
  assert.equal(await page.inputValue('#place'),'0')
  await page.locator('#split').press('ArrowRight')
  assert.equal(await page.inputValue('#split'),'18')
  assert.equal(log.requests.length, requests)
  await page.click('#modes [data-mode=before]')
  assert.equal(await shown(page,'#grip'),false)
  await page.click('#modes [data-mode=after]')
  await page.click('#modes [data-mode=compare]')
  assert.equal(await page.inputValue('#split'),'18')
  console.log('F02: drag, keyboard and single-side views retain the split')
  await page.click('#zoom-in')
  await page.mouse.move(720,480)
  await page.mouse.down()
  await page.mouse.move(620,560,{steps:5})
  await page.mouse.up()
  await page.waitForTimeout(700)
  assert.equal(await page.inputValue('#place'),'-1')
  await wait(page)
  await identicalCameras(page)
  await page.click('#home')
  assert.equal(await page.inputValue('#place'),'0')
  assert.equal(await page.inputValue('#split'),'54')
  console.log('F03: matched raster pixels before and after zoom and pan')
  await page.selectOption('#place','1')
  assert.equal(await page.locator('header.bar #settings-open').count(),1)
  const settingsButton=await page.locator('#settings-open').boundingBox()
  assert(settingsButton.x>page.viewportSize().width/2,'settings should be on the right of the header')
  await page.click('#story-open')
  const photoLink=await page.getAttribute('#progress-photo','href')
  assert.match(photoLink,/^https:\/\/expo2027yokohama\.or\.jp\/.+\.pdf#page=110$/)
  assert.equal(await page.textContent('#story-title'),'海軍道路')
  assert.ok((await page.getAttribute('#story-source','href')).includes('city.yokohama'))
  await page.keyboard.press('Escape')
  assert.ok(!await shown(page,'#story'))
  await page.selectOption('#before','5')
  assert.equal(await page.inputValue('#after'),'4')
  await page.click('#settings-open')
  await page.check('#pale')
  await page.uncheck('#show-target')
  await page.uncheck('#pins')
  await wait(page)
  assert.ok(log.requests.some(x=>x.endsWith('optimal_bvmap-v1.pmtiles')))
  assert.ok(log.ranges.length>1)
  assert.ok(!log.requests.some(x=>x.includes('/pale/')))
  assert.equal(await page.inputValue('#blend'),'multiply')
  assert.ok(await shown(page,'#optimal-credit'))
  assert.ok(!await shown(page,'#target') && !await shown(page,'#markers'))
  await page.uncheck('#pale')
  await page.click('#settings-close')
  console.log('F04: places, evidence, swapping dates, overlays')
  for(const [fix,hint] of [['denied','許可'],['timeout','時間切れ'],['outside','範囲外'],['inside','12 m']]){
    await page.evaluate(value=>{window.fix=value},fix)
    await page.click('#locate')
    assert.ok((await page.textContent('#notice-text')).includes(hint))
    assert.equal(await shown(page,'#location'),fix==='inside')
    assert.ok(!page.url().includes('139.48'))
    assert.equal(await page.evaluate(()=>localStorage.length),0)
    await page.click('#dismiss')
  }
  assert.equal(await page.evaluate(()=>window.requestCount),4)
  console.log('F05: simulated consent failure, timeout, outside and inside')
  await page.selectOption('#after',{label:'2026.12.22'})
  const prior=await page.inputValue('#split')
  await page.click('#info-open')
  assert.equal(await page.getAttribute('#progress-detail','href'),photoLink)
  assert.ok((await page.textContent('#details')).includes('2026年12月22日'))
  assert.equal(await page.locator('#details a').count(),2)
  await page.keyboard.press('Escape')
  assert.equal(await page.inputValue('#split'),prior)
  assert.ok(!await shown(page,'#about'))
  console.log('F06: credits, date precision, modal and restore')
  log.fail=404
  await page.selectOption('#before','0')
  await page.waitForSelector('#failure')
  assert.match(await page.textContent('#error-text'),/左.*未収録/)
  await screenshot(page,'missing')
  log.fail=503
  await page.selectOption('#before','2')
  await page.waitForFunction(()=>document.getElementById('error-text').textContent.includes('読み込めません'))
  log.fail=0
  await page.click('#retry')
  await page.waitForSelector('#failure',{state:'hidden'})
  await wait(page)
  assert.ok(!await shown(page,'#failure'))
  assert.deepEqual(log.errors,[])
  await page.close()
  console.log('F07: separate coverage, network and recovery states')
  const mobile=await contextFor(browser,{width:390,height:844},true)
  const p=mobile.page
  await wait(p)
  assert.equal(await p.getAttribute('#before','aria-label'),'上の比較画像')
  assert.equal(await p.getAttribute('#after','aria-label'),'下の比較画像')
  await p.click('#modes [data-mode=compare]')
  await wait(p)
  const session=await p.context().newCDPSession(p)
  const grip=await p.locator('#grip').boundingBox()
  for (const [type,x] of [['touchStart',grip.x+23],['touchMove',103],['touchEnd',0]]){
    await session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y:grip.y+23}]})
  }
  assert.equal(await p.inputValue('#split'),'26')
  assert.equal(await p.inputValue('#place'),'0')
  await p.selectOption('#after',{label:'2023年度提供'})
  await p.selectOption('#place','2')
  for(const [width,height] of [[390,844],[360,640],[320,568],[667,375],[844,390],[568,320],[820,1180]]){
    await p.setViewportSize({width,height})
    await wait(p)
    const layout=await p.evaluate(()=>{
      const rect=id=>document.getElementById(id).getBoundingClientRect()
      return ['selection','zoom','modes','grip','credits','scale','target'].map(id=>{
        const b=rect(id)
        return [id,b.left,b.top,b.right,b.bottom]
      })
    })
    for (const [id,x,y,r,b] of layout) {
      assert(x>=0 && y>=0 && r<=width+.1 && b<=height+.1,`${width}: ${id} outside viewport`)
      for(const [other,l,t,X,Y] of layout) if(other!==id)
        assert(r<=l||X<=x||b<=t||Y<=y,`${width}: ${id} overlaps ${other}`)
    }
    assert.equal(await p.inputValue('#place'),'2')
    assert.equal(await p.inputValue('#split'),'26')
    await identicalCameras(p)
    await p.click('#settings-open')
    await p.click('#settings-close')
    await p.click('#story-open')
    await p.click('#story-close')
    await p.click('#modes [data-mode=sync]')
    await wait(p)
    assert.equal(await p.inputValue('#place'),'2')
    const rows=height>width
    assert.equal(await p.getAttribute('#stage','data-direction'),rows?'rows':'columns')
    assert.equal(await p.textContent('#before-side'),rows?'上':'左')
    const collision=await p.evaluate(()=>{
      const ids=['selection','before-label','after-label','zoom','modes','credits','scale','target','before-target']
      const boxes=ids.map(id=>document.getElementById(id).getBoundingClientRect())
      for(const [i,a] of boxes.entries()){
        if(a.x<0||a.y<0||a.right>innerWidth+.1||a.bottom>innerHeight+.1)return ids[i]+' outside viewport'
        for(const [j,b] of boxes.entries())if(i<j && a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top)
          return ids[i]+' overlaps '+ids[j]
      }
      return ''
    })
    assert.equal(collision,'',width+'x'+height+' '+collision)
    await identicalCameras(p)
    await p.click('#modes [data-mode=compare]')
    await wait(p)
  }
  await p.setViewportSize({width:390,height:844})
  await p.click('#modes [data-mode=sync]')
  await wait(p)
  for(const y of [263,650]) {
    await p.selectOption('#place','1')
    await wait(p)
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:302,y}]})
    for(const x of [288,265,245,226,205]) {
      await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+10}]})
    }
    await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await p.waitForTimeout(800)
    assert.equal(await p.inputValue('#place'),'-1')
    await identicalCameras(p)
  }
  await p.click('#modes [data-mode=before]')
  await p.click('#home')
  assert.equal(await p.getAttribute('#stage','data-mode'),'sync')
  assert.equal(await p.inputValue('#place'),'0')
  assert.deepEqual(mobile.log.errors,[])
  console.log('F08: touch, 7 viewport sizes, rotation and panel operation')

  const ortho='https://tile.plateauview.mlit.go.jp/tiles/plateau-ortho-2023/'
  assert.ok(mobile.log.requests.some(url=>url.startsWith(ortho)))
  assert.equal(await p.textContent('#after-kind'),'PLATEAU-Ortho')
  assert.equal(await p.textContent('#after optgroup[label="PLATEAU-Ortho"] option'),'2023年度提供')
  assert.equal(await p.getAttribute('#plateau-credit','href'),'https://www.mlit.go.jp/plateau/')
  assert.ok(await shown(p,'#plateau-credit') && await shown(p,'#gsi'))
  await p.click('#info-open')
  assert.match(await p.textContent('#details'),/横浜市のデータ提供年度.*撮影日は未確認/)
  assert.equal(await p.getAttribute('#details section:last-child a','href'),'https://docs.plateauview.mlit.go.jp/datasets/ortho/')
  await p.click('#info-close')
  await p.selectOption('#before',{label:'2023年度提供'})
  assert.equal(await p.textContent('#after option:checked'),'2007年度')
  await p.click('#modes [data-mode=after]')
  assert.ok(!await shown(p,'#plateau-credit'))
  await p.click('#modes [data-mode=before]')
  assert.ok(await shown(p,'#plateau-credit'))
  for(let i=0;i<6 && await p.isEnabled('#zoom-in');i++) await p.click('#zoom-in')
  await wait(p)
  assert.ok(mobile.log.requests.some(url=>url.startsWith(ortho+'19/')))
  assert.ok(!mobile.log.requests.some(url=>url.startsWith(ortho+'20/')))
  await p.click('#home')
  await p.selectOption('#after',{label:'2026.12.22'})
  await p.click('#settings-open')
  await p.check('#pale')
  await p.click('#settings-close')
  for(const [width,height] of [[320,568],[390,844],[568,320],[1280,808]]) {
    await p.setViewportSize({width,height})
    await wait(p)
    for(const id of ['gsi','sat-credit','plateau-credit','optimal-credit']) assert.ok(await shown(p,'#'+id))
    const credits=await p.locator('#credits').boundingBox()
    const modes=await p.locator('#modes').boundingBox()
    assert.ok(credits.y>=modes.y+modes.height,'credits overlap controls at '+width)
    await screenshot(p,'ortho-'+width)
  }
  await p.click('#settings-open')
  await p.uncheck('#pale')
  await p.click('#settings-close')
  await p.selectOption('#before',{label:'2019年度'})
  await wait(p)
  mobile.log.fail=503
  await p.selectOption('#before',{label:'2023年度提供'})
  await p.waitForSelector('#failure')
  assert.match(await p.textContent('#error-text'),/左.*読み込めません/)
  mobile.log.fail=0
  await p.click('#retry')
  await p.waitForSelector('#failure',{state:'hidden'})
  await wait(p)
  assert.deepEqual(mobile.log.errors,[])
  console.log('F11: PLATEAU-Ortho XYZ, Z19, source, swap, mobile layout and retry')
  await p.setViewportSize({width:390,height:844})
  await checkPickers(p,true)
  await p.close()

  const ui=await contextFor(browser,viewport)
  const map=ui.page
  await checkPickers(map,false)
  await map.keyboard.press('Shift+Tab')
  for(const id of ['before','after']) {
    if(id==='after') await map.keyboard.press('Tab')
    assert.equal(await map.evaluate(()=>document.activeElement.id),id)
    assert.match(await map.locator('#'+id).evaluate(e=>getComputedStyle(e).boxShadow),/inset/)
  }
  await map.keyboard.press('ArrowUp')
  assert.equal(await map.textContent('#after-kind'),'PLATEAU-Ortho')
  await map.click('#zoom-in')
  await map.locator('#markers button',{hasText:'円形の区画'}).click()
  assert.equal(await map.textContent('#story-title'),'円形の区画')
  for(const [width,height] of [[1280,808],[390,844],[320,568],[568,320]]) {
    await map.setViewportSize({width,height})
    await wait(map)
    await checkLabels(map,'円形の区画',2)
  }
  await map.click('#story-close')
  await checkLabels(map,'円形の区画',2)
  await map.selectOption('#place',{label:'相沢川沿いの農地'})
  for(const mode of ['sync','compare','before','after']) {
    await map.click('#modes [data-mode='+mode+']')
    await map.click('#story-open')
    await checkLabels(map,'相沢川沿いの農地',mode==='sync'?2:1)
    await map.click('#story-close')
  }
  await map.click('#home')
  assert.equal(await map.locator('.markers [aria-current]').count(),0)
  assert.deepEqual(ui.log.errors,[])
  console.log('F12: selected labels, panels, pointer, touch and keyboard focus')
}finally{await browser.close()}

async function checkPickers(page,touch) {
  for(const id of ['#before','#after']) {
    if(touch) await page.tap(id)
    else await page.click(id)
    const styles=await page.locator(id).evaluate(e=>{
      const s=getComputedStyle(e)
      return [e===document.activeElement,s.outlineStyle,s.boxShadow]
    })
    assert.deepEqual(styles,[true,'none','none'],id)
    await page.keyboard.press('Escape')
  }
}

async function checkLabels(page,title,count) {
  const selected=page.locator('.markers [aria-current="location"]:visible')
  assert.deepEqual(await selected.allTextContents(),Array(count).fill(title))
  const overlaps=await selected.evaluateAll(labels=>{
    const controls=document.querySelectorAll('.target,#story,#modes,#zoom,#grip,.markers button')
    return labels.some(label=>{
      const r=label.getBoundingClientRect(), pane=label.parentElement.getBoundingClientRect()
      if(r.left<pane.left||r.right>pane.right||r.top<pane.top||r.bottom>pane.bottom) return true
      return [...controls].some(e=>{
        if(e===label||!e.offsetWidth||getComputedStyle(e).visibility==='hidden') return false
        const b=e.getBoundingClientRect()
        return r.left<b.right&&r.right>b.left&&r.top<b.bottom&&r.bottom>b.top
      })
    })
  })
  assert.ok(!overlaps,'selected label overlaps a control at '+page.viewportSize().width)
}
