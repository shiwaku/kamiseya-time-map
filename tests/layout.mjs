import {launch,contextFor,screenshot} from './browser-util.mjs'
const browser = await launch()
try{
  const {page,log}=await contextFor(browser,{width:390,height:844},true)
  for(const [width,height] of [[390,844],[320,568],[667,375],[740,360],[568,320],[820,1180],[1280,744]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(280)
    await screenshot(page,'layout-'+width)
    console.log(width, await page.locator('select').evaluateAll(elements=>elements.map(e=>[e.id,e.clientWidth,e.scrollWidth])))
  }
  console.log(log.errors)
}finally{await browser.close()}
