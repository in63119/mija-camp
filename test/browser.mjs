import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import camps from '../data/camps.json' with { type: 'json' }
import raw from '../data/answers.json' with { type: 'json' }
fs.mkdirSync('.qa', { recursive: true })
const server = spawn(process.execPath, ['src/serve.mjs'], { env: { ...process.env, PORT: '0' } })
let b
try {
  const url = (await once(server.stdout, 'data'))[0].toString().trim()
  b = await chromium.launch({
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
  })
  const ctx = await b.newContext({ permissions: ['clipboard-read', 'clipboard-write'] })
  const p = await ctx.newPage()
  p.setDefaultTimeout(3500)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    if (!r.url().startsWith(url)) errors.push(r.url())
  })
  const click = (label) => p.locator(`[data-do="${label}"]`).first().click()
  const text = async (sel) => (await p.locator(sel).first().innerText()).trim()
  const check = async (sel, match) => assert.match(await text(sel), match)
  const fit = async () => {
    const dims = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    if (dims[0] !== dims[1]) {
      console.log(
        dims,
        await p.evaluate(() =>
          [...document.querySelectorAll('*')]
            .filter((el) => el.getBoundingClientRect().right > innerWidth)
            .slice(0, 10)
            .map((el) => [
              el.tagName,
              el.className,
              el.getBoundingClientRect().right,
              el.textContent.slice(0, 45),
            ]),
        ),
      )
      await p.screenshot({ path: '.qa/overflow.png' })
    }
    assert.equal(dims[0], dims[1])
  }
  const count = async (n) => assert.equal(await p.locator('.slot.pass').count(), n)
  const result = async (state, n) => {
    assert.ok(await p.locator('#result.' + state).count())
    await check('#result .eyebrow', new RegExp(n + '번'))
  }
  const apply = () => p.locator('form .primary').click()
  for (const [width, height] of [
    [1440, 1000],
    [390, 844],
    [768, 1024],
    [320, 720],
    [1024, 800],
  ]) {
    await p.setViewportSize({ width, height })
    await p.goto(url)
    await fit()
    await p.screenshot({ path: '.qa/app-' + width + '.png' })
    await check('h1', /부산항/)
    await count(7)
    await p.check('#only')
    assert.equal(await p.locator('.slot:visible').count(), 7)
    await p.uncheck('#only')
    assert.equal(await p.locator('.slot:visible').count(), 40)
    await result('block', 8)
    await p.locator('#result button').click()
    await result('pass', 7)
    await click('share')
    await fit()
    const card = await p.locator('textarea').inputValue()
    assert.match(card, /7번/)
    assert.ok(!card.includes('11kg'))
    assert.match(card, /15kg 미만/)
    await p.check('#show-weight')
    assert.match(await p.locator('textarea').inputValue(), /11kg/)
    await p.uncheck('#show-weight')
    assert.equal(await p.locator('textarea').inputValue(), card)
    await click('copy')
    await p.locator('#copy-status').filter({ hasText: '복사했어요' }).waitFor()
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), card)
    await p.keyboard.press('Escape')
    await click('pitch:17')
    await result('block', 17)
    await p.locator('#result button').click()
    await result('pass', 17)
    await count(9)
    await click('gear:camper')
    await count(7)
    await result('block', 17)
    await click('share')
    assert.match(await p.locator('textarea').inputValue(), /17번 · 제한/)
    await click('dismiss')
    await click('profile')
    await p.fill('#kg0', '0')
    await apply()
    await check('#validation', /숫자/)
    await p.fill('#kg0', '0000000000015')
    assert.equal(await p.inputValue('#kg0'), '0000000000015')
    await apply()
    await count(0)
    await click('profile')
    await click('count:4')
    await fit()
    await click('count:2')
    await fit()
    await p.fill('#kg0', '11')
    await p.fill('#kg1', '15')
    await apply()
    await count(0)
    await click('profile')
    await click('reset')
    await click('dismiss')
    await count(0)
    await click('profile')
    await click('reset')
    await apply()
    await count(7)
    await p.selectOption('#week', '2026-12-20')
    assert.ok(!(await text('.places')).includes('부산항'))
    await check('#answer', /이 답변의 추출 목록에는 부산항이 없어요/)
    await p.selectOption('#week', '2026-12-27')
    await check('h1', /영도/)
    await p.locator('#result .primary').click()
    await check('h1', /부산항/)
    await click('notes')
    await check('.discover', /17건 중 13건/)
    await fit()
    await p.locator('.weekgrid button').first().click()
    await click('directory')
    await p.fill('#query', '의성')
    await fit()
    await click('dir:09')
    await result('block', 9)
    await click('pitch:11')
    await result('check', 11)
    await click('profile')
    await p.fill('#cm', '40')
    await apply()
    await check('#result', /40cm/)
    await fit()
    console.log('PASS 핵심 흐름', width)
  }
  await p.goto(url)
  assert.equal(camps.length, 32)
  assert.equal(camps.flatMap((c) => c.links).length, 70)
  await check('nav [data-do="directory"]', /^캠핑장 32곳$/)
  await check('footer', /규정 확인 2026\.12\.28~29/)
  await click('directory')
  assert.equal(await p.locator('.dirrow').count(), 32)
  await click('dismiss')
  for (const c of camps) {
    await click('directory')
    await click('dir:' + c.key)
    assert.equal(await text('h1'), c.name)
    assert.deepEqual(
      await p.locator('.links a').evaluateAll((els) => els.map((e) => e.getAttribute('href'))),
      c.links.map((l) => l[1]),
    )
    await fit()
  }
  console.log('PASS 32곳 및 70개 링크')
  for (const row of raw.answers) {
    await p.selectOption('#question', row.slug)
    await p.selectOption('#week', row.week)
    await p.selectOption('#model', row.model)
    const places = await p
      .locator('.place')
      .evaluateAll((els) =>
        els.map((el) => [
          Number(el.querySelector('.rank').textContent),
          el.querySelector('.cname').textContent,
        ]),
      )
    assert.deepEqual(
      places,
      row.places.map((e) => [e.rank, e.name]),
    )
  }
  console.log('PASS 168개 응답 전체 순서')
  await p.goto(url)
  await click('pitch:7')
  await click('share')
  await p.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => new Promise((r) => (window.release = r)) },
    }),
  )
  await click('copy')
  await click('dismiss')
  await click('pitch:8')
  await click('share')
  await click('copy')
  await check('#copy-status', /끝난 뒤/)
  await p.evaluate(() => window.release())
  assert.ok(!(await text('#copy-status')).includes('복사했어요'))
  await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await click('copy')
  await check('#copy-status', /직접 복사/)
  await p.keyboard.press('Escape')
  await click('pitch:7')
  await click('profile')
  await p.fill('#kg0', '15')
  await apply()
  await count(0)
  await result('block', 7)
  await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  await result('block', 8)
  await count(7)
  await p.goto(url + '/camp/17/')
  await click('pitch:101')
  await click('profile')
  await p.selectOption('#vehicle', 'small')
  await p.fill('#length', '5.' + '0'.repeat(33))
  await p.click('#settings [data-do="gear:tent"]')
  await apply()
  await click('gear:camper')
  await result('check', 101)
  await click('profile')
  assert.equal(await p.inputValue('#length'), '')
  await p.selectOption('#vehicle', 'small')
  await p.fill('#length', '5.4')
  await apply()
  await result('pass', 101)
  console.log('PASS 화면 복원과 차량 전장 수정·취소·재적용')
  for (const path of [
    '/camp/01',
    '/camp/01/',
    '/camping',
    '/camping/',
    '/q/places-campsites--busan',
    '/q/places-campsites--busan/',
  ]) {
    const res = await p.goto(url + path)
    assert.equal(res.status(), 200)
    await fit()
  }
  assert.deepEqual(errors, [])
  console.log('PASS 늦은 복사 완료와 권한 거부, 브라우저 예외 및 외부 요청 없음')
} finally {
  await b?.close()
  server.kill()
}
