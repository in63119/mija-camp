import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import raw from '../data/answers.json' with { type: 'json' }
import camps from '../data/camps.json' with { type: 'json' }
const server = spawn(process.execPath, ['src/serve.mjs'], { env: { ...process.env, PORT: '0' } })
let browser
try {
  const url = (await once(server.stdout, 'data'))[0].toString().trim()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  })
  const context = await browser.newContext({ hasTouch: true, reducedMotion: 'reduce' })
  const p = await context.newPage()
  p.setDefaultTimeout(3500)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  context.on('page', () => errors.push('popup'))
  p.on('download', () => errors.push('download'))
  await context.route('**/*', (r) => {
    if (
      r.request().url() === url + '/' &&
      r.request().method() === 'GET' &&
      r.request().isNavigationRequest()
    )
      return r.continue()
    errors.push('unexpected request')
    return r.abort()
  })
  const el = (s) => p.locator(s)
  const click = (s) => el(s).click()
  const read = (s) => el(s).innerText()
  const active = async (s) => assert.ok(await el(s).evaluate((b) => document.activeElement === b), s)
  const visible = async (s) => {
    const rect = await el(s).evaluate((e) => {
      const r = e.getBoundingClientRect()
      return {
        fits: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
        hit: e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
        y: r.top,
        h: r.height,
        w: innerWidth,
        screen: innerHeight,
      }
    })
    assert.ok(rect.fits && rect.hit, s + JSON.stringify(rect))
  }
  const arrival = async () => {
    assert.equal(await el('.slot[aria-pressed=true]').textContent(), '7')
    assert.equal(await el('.scene .land.pass text').textContent(), '7')
    assert.match(await read('#result'), /7번은 미자도 함께/)
    assert.match(await read('#reveal-title'), /첫 번째 캠핑장엔 미자가 못 가요/)
    assert.match(await read('.contrast li:first-child'), /영도마리노 오토캠핑장\s*동반 금지/)
    assert.match(await read('.contrast li:last-child'), /부산항 힐링야영장\s*7번 후보/)
    assert.match(await read('#status'), /첫 번째 캠핑장/)
  }
  const compare = async () => {
    await click('.time-trip')
    assert.match(await read('.pairing div:first-child'), /12.27 주 GPT\s*2번째/)
    assert.match(await read('.pairing div:last-child'), /12.20 주 GPT\s*목록에 없음/)
  }
  const sizes = [
    [390, 844],
    [1280, 720],
    [768, 1024],
    [320, 568],
    [360, 640],
    [375, 667],
    [414, 896],
    [480, 320],
    [568, 320],
    [620, 320],
    [844, 390],
    [851, 550],
    [1024, 768],
    [1440, 960],
  ]
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height })
    await p.goto(url)
    assert.equal(await el('#reveal').count(), 0)
    await el('.to-seven').tap()
    await arrival()
    if ([390, 414, 768, 1024, 1280, 1440].includes(width)) await visible('.time-trip')
    await compare()
    await visible('.pairing')
    await el('.compare-next').tap()
    assert.match(await read('.pairing div:last-child'), /12.27 주 네이버 AI 브리핑\s*1번째/)
    assert.match(await read('.first-rule'), /부산항 힐링야영장/)
    await visible('.pairing')
    await click('.rank-table tr:last-child td:first-of-type button')
    await visible('.pairing')
    await visible('.rank-table [aria-pressed=true]')
    assert.ok(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth === innerWidth &&
          document.querySelector('dialog').scrollWidth === document.querySelector('dialog').clientWidth,
      ),
    )
    await p.keyboard.press('Escape')
    await arrival()
  }
  console.log('PASS 휴대폰·가로·태블릿·PC 14크기 도착, 전주 비교, 동주 타 서비스, 하단 선택과 닫기')
  for (const [width, height] of [
    [320, 568],
    [1280, 720],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height })
    for (const mouse of [true, false]) {
      await p.goto(url)
      await click('.to-seven')
      const trigger = el('.time-trip')
      await trigger.scrollIntoViewIfNeeded()
      const box = await trigger.boundingBox()
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2
      if (mouse) await p.mouse.dblclick(x, y, { delay: 35 })
      else {
        await p.touchscreen.tap(x, y)
        await p.touchscreen.tap(x, y)
      }
      assert.ok(await el('dialog').isVisible(), '두 번째 입력이 창을 닫음 ' + width)
      assert.equal(
        await read('.pairing div:last-child b'),
        '목록에 없음',
        '두 번째 입력이 다른 서비스로 이동 ' + width,
      )
      if (width === 1280) {
        await p.waitForTimeout(450)
        await p.mouse.click(x, y)
        assert.equal(await el('dialog').isVisible(), false)
        await arrival()
      } else {
        await click('.compare-next')
        assert.equal(await read('.pairing div:last-child b'), '1번째')
        await p.keyboard.press('Escape')
      }
    }
  }
  console.log('PASS 3개 화면의 마우스·터치 재탭 차단, 즉시 다른 선택과 이후 별도 닫기')
  await p.goto(url)
  await click('.to-seven')
  await el('.time-trip').tap()
  await p.keyboard.press('Escape')
  assert.equal(await el('dialog').isVisible(), false)
  await el('.time-trip').tap()
  assert.ok(await el('dialog').isVisible(), 'Escape 취소 직후 같은 버튼 재터치')
  await p.keyboard.press('Escape')
  console.log('PASS Escape 취소 직후 같은 위치를 터치해 다시 진입')
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto(url)
  await p.check('#only')
  await click('.to-seven')
  await compare()
  assert.equal(await el('.rank-table button').count(), 24)
  assert.match(await read('.discover'), /4주간 부산 답변 24건/)
  assert.match(await read('.discover'), /17건 중 13건/)
  assert.match(await read('.discover'), /반려견 조건 없이/)
  assert.match(await read('.discover'), /오답률을 뜻하지 않아요/)
  assert.equal(
    await el('.question-line a').getAttribute('href'),
    'https://www.genrank.com/ko-kr/q/places-campsites--busan',
  )
  await click('.audit summary')
  for (const key of ['01', '02', '03', '04', '05']) {
    const src = camps.find((c) => c.key === key).links[0][1]
    assert.ok((await el('.audit a').evaluateAll((as) => as.map((a) => a.href))).includes(src))
  }
  const bus = raw.answers.filter((a) => a.slug === 'places-campsites--busan')
  const services = ['Claude', 'Gemini', 'GPT', '구글 AI 개요', '네이버 AI탭', '네이버 AI 브리핑']
  const expected = [
    [8, 9, 5, 5],
    [1, 1, 2, 2],
    [3, 4, 0, 2],
    [2, 2, 0, 2],
    [0, 0, 1, 6],
    [1, 1, 1, 1],
  ]
  for (const [i, name] of services.entries()) {
    const row = el('.rank-table tbody tr').nth(i)
    assert.equal(await row.locator('th').innerText(), name)
    for (const [j, n] of expected[i].entries()) {
      const btn = row.locator('button').nth(j)
      assert.equal(await btn.innerText(), n ? String(n) : '–')
      await btn.click()
      const date = raw.weeks[3 - j]
      assert.ok((await btn.getAttribute('aria-label')).includes(date + ' 주 ' + name))
      assert.equal(await btn.getAttribute('aria-pressed'), 'true')
      assert.equal(await el('.rank-table [aria-pressed=true]').count(), 1)
      assert.ok((await read('.pairing div:last-child')).includes(name))
      assert.equal(await read('.pairing div:last-child b'), n ? n + '번째' : '목록에 없음')
      assert.equal(await read('.pairing div:first-child b'), '2번째')
      const original = bus.find((a) => a.week === date && a.model === bus[i].model)
      assert.ok((await read('.first-rule')).includes(original.places[0].name))
    }
  }
  console.log('PASS 4주 6개 서비스의 24개 순번·미등장과 실제 첫 장소·출처·제한 통계')
  await click('.back-to-seven')
  await arrival()
  assert.equal(await el('.slot:visible').count(), 7)
  await compare()
  await p.evaluate(() => {
    const b = [...document.querySelectorAll('.rank-table button')]
    for (const i of [0, 2, 23, 23, 10]) b[i].click()
  })
  assert.equal(await read('.pairing div:last-child b'), '목록에 없음')
  await p.keyboard.press('Escape')
  await active('.time-trip')
  await click('.card-open')
  await el('#save-card:enabled').waitFor()
  const card = await el('textarea').inputValue()
  assert.match(card, /2026-12-27 주 · GPT/)
  assert.match(card, /부산항 힐링야영장 7번/)
  assert.doesNotMatch(card, /11kg|12-20|네이버/)
  await p.keyboard.press('Escape')
  await click('nav [data-do=notes]')
  await click('.weekgrid tbody tr:nth-child(3) td:nth-of-type(3) button')
  assert.equal(await el('#week').inputValue(), '2026-12-20')
  assert.match(await read('h1'), /영도마리노/)
  assert.equal(await el('#reveal').count(), 0)
  await click('nav [data-do=notes]')
  await click('.weekgrid tbody tr:last-child td:last-child button')
  await click('.to-seven')
  assert.match(await read('#reveal-title'), /자리마다 달라요/)
  await click('.time-trip')
  assert.deepEqual(await el('.pairing b').allInnerTexts(), ['1번째', '1번째'])
  await p.reload()
  assert.equal(await el('.slot[aria-pressed=true]').textContent(), '8')
  assert.equal(await el('#reveal,dialog[open]').count(), 0)
  console.log('PASS 빠른 선택·재진입·필터·공유 보존, 발견 노트로 명시적 전환, 첫 등장·동순번·새로고침')
  await click('.to-seven')
  await p.keyboard.press('Tab')
  await active('.return-eight')
  await p.keyboard.press('Tab')
  await active('.time-trip')
  await p.keyboard.down('Enter')
  await p.keyboard.down('Enter')
  await p.keyboard.up('Enter')
  await active('.pophead button')
  assert.match(await read('#readout'), /목록에 없음/)
  assert.equal(
    await p.evaluate(
      () => document.getAnimations().filter((a) => a.playState === 'running' && a.animationName).length,
    ),
    0,
  )
  await p.keyboard.press('Tab')
  await p.keyboard.press('Tab')
  await active('.compare-next')
  await p.keyboard.press('Space')
  assert.equal(await read('.pairing div:last-child b'), '1번째')
  for (let i = 0; i < 24; i++) {
    await p.keyboard.press('Tab')
    await visible('.rank-table button:focus')
  }
  await p.keyboard.press('Escape')
  await active('.time-trip')
  await click('.return-eight')
  assert.equal(await el('#reveal').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'PASS 키보드 포커스·Enter 반복·동작 줄이기·8번 복귀, 추가 창·저장·외부 요청·페이지 오류 0건',
  )
} finally {
  await browser?.close()
  server.kill()
}
