// 단독 자리 찾기 화면에 직접 진입해 기존 첫 화면의 터치·스크롤 기준을 그대로 검사한다.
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
        const lights = effects.filter(
          (a) => a.transitionProperty === 'opacity' && a.effect.target.matches('[data-light] > span'),
        )
        const starts = new Set(lights.map((a) => a.startTime))
        const delays = new Set(lights.map((a) => a.effect.getTiming().delay))
        await Promise.all(effects.map((a) => a.finished))
        return [lights.length, starts.size, delays.size, effects.length]
      })
      if (mode === 'motion') assert.deepEqual(stats.slice(0, 3), [20, 1, 1], s)
      else assert.equal(stats[3], 0, s + ' 동작 끄기')
      assert.equal((await lights(s)).filter(Boolean).length, 0)
    }
    const noReplay = async (s) => {
      await p.emulateMedia({ reducedMotion: 'reduce' })
      await p.evaluate(() => new Promise(requestAnimationFrame))
      await p.emulateMedia({ reducedMotion: 'no-preference' })
      await p.evaluate(() => new Promise(requestAnimationFrame))
      assert.equal((await lights(s)).filter(Boolean).length, 0)
      assert.equal(await el(s).evaluate((root) => root.getAnimations({ subtree: true }).length), 0)
    }
    await p.goto(url + '#solo')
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
    assert.match(await text(preview), /전체 답변 24건 중 13건/)
    await p.waitForFunction(() => document.querySelector('#status').textContent.includes('빼면 0건'))
    await p.waitForFunction(() =>
      [...document.querySelectorAll('.moonrise')].every((moon) => getComputedStyle(moon).opacity === '1'),
    )
    assert.ok(await el('.moonrise').count())
    if (mode === 'motion') {
      await el('[data-do="motion"]').click()
      await el('[data-do="motion"]').click()
      assert.equal((await lights(preview)).filter(Boolean).length, 0)
      await noReplay(preview)
    }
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
    if (mode === 'motion') await noReplay(board)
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
  // 스크롤을 대신해 주는 locator.tap을 쓰지 않는다. 기기에서 보이는 그대로 첫 버튼을 누른다.
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [375, 667],
    [390, 720],
    [412, 732],
    [430, 730],
    [390, 844],
    [540, 750],
    [600, 720],
    [659, 720],
    [660, 720],
    [768, 800],
    [850, 724],
    [768, 1024],
    [1061, 721],
    [1280, 720],
    [1366, 768],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: true,
      reducedMotion: 'reduce',
    })
    const p = await context.newPage()
    p.setDefaultTimeout(4000)
    const outgoing = []
    const popups = []
    p.on('popup', (tab) => popups.push(tab))
    await context.route('**/*', (r) => {
      if (r.request().url() === url) return r.fulfill({ body: html, contentType: 'text/html' })
      outgoing.push(r.request().url())
      return r.abort()
    })
    await p.goto(url + '#solo')
    const l = (selector) => p.locator(selector)
    const bounds = (selector) => l(selector).boundingBox()
    const { x, y, width: w, height: h } = await bounds('.switch-act')
    for (const phase of ['before', 'after']) {
      const box = await bounds('.switch-grid')
      assert.ok(box.y >= 0 && box.y + box.height <= height, width + ' ' + phase)
      assert.equal(await p.evaluate(() => window.scrollY), 0)
      if (phase === 'before') await p.touchscreen.tap(x + w / 2, y + h / 2)
    }
    assert.equal(await l('.night-switch[open]').count(), 1)
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width)
    if (width >= 1061) {
      await l('.night-switch summary').press('Enter')
      const foot = l('.ticket-foot summary')
      await foot.focus()
      const before = await foot.boundingBox()
      await foot.press('Enter')
      await p.waitForFunction(
        () =>
          document.querySelector('.ticket-foot details[open]')?.getBoundingClientRect().bottom <=
          innerHeight + 1,
      )
      assert.equal((await foot.boundingBox()).x, before.x)
      await foot.press('Enter')
      assert.equal(await l('.ticket-foot summary:focus').count(), 1)
      assert.equal((await foot.boundingBox()).x, before.x)
    }
    if (width === 768 || (width === 390 && height === 844)) {
      const foot = l('.ticket-foot summary')
      await foot.focus()
      await p.keyboard.down('Enter')
      await p.keyboard.down('Enter')
      await p.keyboard.up('Enter')
      assert.equal(await l('.ticket-foot details[open]').count(), 1)
      assert.match(await l('.opening-title').innerText(), /20건.*부산항 한 곳/)
      await foot.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      const rect = await foot.boundingBox()
      const hit = () =>
        p.touchscreen.tap(rect.x + rect.width * (width === 768 ? 0.5 : 0.85), rect.y + rect.height / 2)
      await hit()
      await hit()
      assert.equal(await l('.ticket-foot details[open]').count(), 0)
      await p.evaluate(() => new Promise(requestAnimationFrame))
      assert.deepEqual(outgoing, [])
      assert.equal(popups.length, 0)
      // 같은 링크의 명시적 키보드 선택은 새 탭 하나로 이어진다. 서버로 내보내기 직전 차단한다.
      const link = l('.ticket-foot a')
      const href = await link.getAttribute('href')
      const request = context.waitForEvent('request', (r) => r.url() === href.split('#')[0])
      const tab = p.waitForEvent('popup')
      await link.press('Enter')
      await Promise.all([request, tab])
      assert.deepEqual(outgoing, [href.split('#')[0]])
      assert.equal(popups.length, 1)
    } else assert.deepEqual(outgoing, [])
    await context.close()
    console.log('PASS', width, height, '스크롤 없이 불빛 전체와 전환 확인')
  }
  // 8번 버튼을 누른 자리에 7번의 다른 링크가 놓여도 같은 지점의 뒤늦은 탭으로 이동하지 않는다.
  for (const [width, height, saved] of [
    [412, 732, false],
    [430, 730, false],
    [659, 720, false],
    [850, 720, true],
    [390, 844, false],
    [850, 719, false],
    [851, 720, false],
    [1280, 720, false],
  ]) {
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true })
    const p = await ctx.newPage()
    const external = []
    ctx.setDefaultTimeout(4000)
    await ctx.route('**/*', (r) => {
      if (r.request().url() === url) return r.fulfill({ body: html, contentType: 'text/html' })
      external.push(r.request().url())
      return r.abort()
    })
    await p.goto(url + '#solo')
    if (saved) {
      await p.locator('header [data-do="profile"]').click()
      await p.fill('#name0', '긴이름을가진반려견미자야')
      await p.check('#remember')
      await p.locator('#settings .primary').click()
      await p.reload()
      await p.locator('.news.is-return').waitFor()
    }
    const btn = await p.locator('.to-seven').boundingBox()
    const x = btn.x + btn.width / 2
    const y = btn.y + btn.height - 2
    assert.ok(y < height)
    await p.touchscreen.tap(x, y)
    await p.waitForTimeout(500)
    await p.touchscreen.tap(x, y)
    await p.waitForTimeout(220)
    assert.equal(await p.locator('.slot[aria-pressed=true]').innerText(), '7')
    assert.equal(await p.locator('.near[open]').count(), 0, width + ' 울산')
    assert.deepEqual(external, [], width + ' 예약처')
    assert.equal(ctx.pages().length, 1)
    const link = p.locator('.near-jump')
    await link.tap()
    await p.locator('.near[open]').waitFor()
    assert.equal(await p.locator('#near-title:focus').count(), 1)
    assert.deepEqual(external, [])
    await ctx.close()
    console.log('PASS', width, height, '500ms 재탭 무효·울산 직접 선택 가능')
  }
} finally {
  await browser.close()
}
