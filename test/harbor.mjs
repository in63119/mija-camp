// 로컬 정적 페이지에서 실제 터치, 키보드와 브라우저가 그리는 빛을 검사한다.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const html = readFileSync('dist/index.html', 'utf8')
const url = 'http://mija.test/'
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
})
try {
  for (const [width, height, mode] of [
    [390, 844, 'motion'],
    [1366, 840, 'motion'],
    [320, 568, 'reduce'],
    [768, 1024, 'still'],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      hasTouch: true,
      reducedMotion: mode === 'reduce' ? 'reduce' : 'no-preference',
    })
    const errors = []
    const requests = []
    p.setDefaultTimeout(4000)
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('popup', () => errors.push('popup'))
    await p.route('**/*', (r) => {
      requests.push(r.request().method() + ' ' + r.request().url())
      if (r.request().url() !== url) return r.abort()
      return r.fulfill({ contentType: 'text/html', body: html })
    })
    const el = (s) => p.locator(s)
    const text = (s) => el(s).innerText()
    const preview = '.night-switch'
    const board = '#soldout-title'
    // 도형이 실제로 보일 때만 센다. 집계용 속성을 세지 않는다.
    const lights = (s) =>
      el(s).evaluate((root) =>
        Array.from(root.querySelectorAll('i[data-light] > span'), (light) => {
          const rect = light.getBoundingClientRect()
          return rect.width > 0 && rect.height > 0 && getComputedStyle(light).opacity === '1'
        }),
      )
    const finalFrame = async (s) => {
      const stats = await el(s).evaluate(async (root) => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const effects = root.getAnimations({ subtree: true })
        const lights = effects.filter((a) => a.animationName === 'lights-out')
        const starts = new Set(lights.map((a) => a.startTime))
        const delays = new Set(lights.map((a) => a.effect.getTiming().delay))
        await Promise.all(effects.map((a) => a.finished))
        return [lights.length, starts.size, delays.size, effects.length]
      })
      if (mode === 'motion') assert.deepEqual(stats.slice(0, 3), [20, 1, 1], s)
      else assert.equal(stats[3], 0, s + ' 동작 끄기')
      assert.equal((await lights(s)).filter(Boolean).length, 0)
    }
    await p.goto(url)
    if (mode === 'still') await el('[data-do="motion"]').click()
    const before = await lights(preview)
    assert.equal(before.length, 24)
    assert.equal(before.filter(Boolean).length, 20)
    assert.doesNotMatch(await text(preview), /빼면 0건/)
    const active = el(preview + ' summary')
    assert.ok((await active.boundingBox()).height >= 44)
    await active.tap()
    await finalFrame(preview)
    assert.match(await text(preview), /빼면 0건/)
    assert.match(await text(preview), /13건/)
    assert.equal(await text('.slot[aria-pressed=true]'), '8')
    await active.press('Space')
    assert.deepEqual(await lights(preview), before)
    await active.dblclick()
    assert.equal(await el(preview + '[open]').count(), 1)
    await el('.to-seven').click()
    assert.equal(await text('.slot[aria-pressed=true]'), '7')
    assert.deepEqual(await lights(board), before)
    await el('.soldout-jump').click()
    await finalFrame(board)
    assert.match(await el('#soldout-status').textContent(), /20건에서 0건/)
    assert.equal(await el(board + ':focus').count(), 1)
    await el('[data-do="soldout-scope:seat"]').click()
    await el(board).evaluate((root) =>
      Promise.all(root.getAnimations({ subtree: true }).map((a) => a.finished)),
    )
    assert.deepEqual(await lights(board), before)
    assert.match(await text(board), /A7만 마감이면 20건 그대로/)
    await el('[data-do="soldout-scope:port"]').click()
    await el(board).press('Enter')
    assert.equal(await el('#soldout[open]').count(), 0)
    await el(board).evaluate((root) =>
      Promise.all(root.getAnimations({ subtree: true }).map((a) => a.finished)),
    )
    assert.deepEqual(await lights(board), before)
    assert.match(await el('#soldout-status').textContent(), /비교를 닫았어요/)
    await el(board).press('Enter')
    await el('.weight-preview').click()
    assert.equal((await lights(board)).filter(Boolean).length, 17)
    assert.match(await text(board), /8\.1kg/)
    await el('[data-do="soldout-mine"]').click()
    await el('[data-do="soldout-close"]').click()
    assert.match(await text(board), /후보가 있는 답변 20건/)
    await el('.return-eight').click()
    assert.deepEqual(await lights(preview), before)
    await p.reload()
    assert.deepEqual(await lights(preview), before)
    assert.deepEqual(requests, ['GET ' + url, 'GET ' + url])
    assert.equal(await p.evaluate(() => localStorage.length), 0)
    assert.deepEqual(errors, [])
    await p.close()
    console.log('PASS', width, mode, '첫 화면·7번·동시 소실·A7·예시·복구, 외부 요청 0건')
  }
} finally {
  await browser.close()
}
