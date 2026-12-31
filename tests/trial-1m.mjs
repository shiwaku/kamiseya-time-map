// Run after tools/view_1m.py. The trial is generated locally, outside the web build.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { launch, screenshot } from './browser-util.mjs'

const browser = await launch()
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 840 } })
  const errors = [], requests = []
  page.setDefaultTimeout(10000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()) })
  await page.goto(pathToFileURL('test-results/ai-1m.html').href)
  assert.deepEqual(errors, [])
  await page.locator('#loading').waitFor({ state: 'hidden' })
  assert.equal(await page.inputValue('#a select'), 'public')
  assert.equal(await page.inputValue('#b select'), 'direct')
  await screenshot(page, 'ai-1m')

  await page.click('#info')
  const scores = await page.locator('#scores td:last-child').allTextContents()
  assert.equal(scores.length, 4)
  for (const value of scores) assert.match(value, /^\d+\.\d{2}$/)
  await page.keyboard.press('Escape')

  for (let i = 0; i < 6; i++) {
    await page.selectOption('#place', String(i))
    const hasContrast = await page.locator('canvas').evaluate(canvas => {
      const { width, height } = canvas
      const ctx = canvas.getContext('2d')
      return [width / 4, 3 * width / 4].every(x => {
        const line = ctx.getImageData(x - 120, height / 2 + 20, 240, 1).data
        return new Set(line.filter((v, i) => i % 4 === 0)).size > 10
      })
    })
    assert.ok(hasContrast, 'Expected both maps to render at place ' + i)
  }
  await page.selectOption('#b select', 'strong')
  assert.match(await page.textContent('#caution'), /参考/)
  await page.selectOption('#a select', 'strong')
  assert.equal(await page.inputValue('#b select'), 'public')
  await page.selectOption('#a select', 'original')
  await page.selectOption('#b select', 'direct')
  await page.click('#wipe')
  await page.locator('#move').press('ArrowRight')
  assert.equal(await page.inputValue('#move'), '51')
  await page.click('#plus')
  await page.mouse.move(430, 315)
  await page.mouse.down()
  await page.mouse.move(464, 289, { steps: 6 })
  await page.mouse.up()
  assert.equal(await page.inputValue('#place'), 'free')
  await page.click('#fit')
  assert.equal(await page.inputValue('#place'), 'all')
  await page.click('#pair')
  await page.selectOption('#place', '0')
  await page.selectOption('#a select', 'public')
  for (const [width, height] of [[390, 844], [320, 568], [568, 320], [820, 1180], [620, 550]]) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(() => {
      const canvas = document.querySelector('canvas')
      return canvas.width === canvas.clientWidth && canvas.height === canvas.clientHeight
    })
    const dims = await page.evaluate(() => [
      document.documentElement.scrollWidth, document.documentElement.scrollHeight,
      ...Array.from(document.querySelectorAll('.panel'), p => p.getBoundingClientRect().y),
    ])
    assert.ok(dims[0] <= width && dims[1] <= height)
    assert.equal(dims[2] !== dims[3], width <= 600 && height > width)
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
  console.log('Offline 1 m trial passed: scores, six places, four methods, navigation and layout')
} finally {
  await browser.close()
}
