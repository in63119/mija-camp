import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import camps from '../data/camps.json' with { type: 'json' }

const server = spawn(process.execPath, ['src/serve.mjs'], { env: { ...process.env, PORT: '0' } })
const busan = 'places-campsites--busan'
const gpt = 'openai/gpt-6-luna'
const claude = 'anthropic/claude-haiku-5.5'
const camp = (key) => camps.find((c) => c.key === key)
let browser
try {
  const url = (await once(server.stdout, 'data'))[0].toString().trim()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
  })
  const errors = []
  async function visit() {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      reducedMotion: 'reduce',
    })
    context.setDefaultTimeout(5000)
    await context.route('**/*', (route) => {
      if (new URL(route.request().url()).origin === url) return route.continue()
      errors.push('외부 요청 ' + route.request().url())
      return route.abort()
    })
    const page = await context.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(url)
    await page.locator('.to-seven:not([disabled])').waitFor()
    return page
  }
  const text = async (p, selector) => (await p.locator(selector).innerText()).replace(/\s+/g, ' ').trim()
  const act = (p, name) => p.locator(`#modal [data-do="${name}"]`)
  const closed = (p) => p.locator('#modal[open]').waitFor({ state: 'detached' })
  const inView = (p, selector) =>
    p.locator(selector).evaluate((el) => {
      const { top, right, bottom, left, x, y, width, height } = el.getBoundingClientRect()
      return (
        top >= 0 &&
        left >= 0 &&
        bottom <= innerHeight &&
        right <= innerWidth &&
        el.contains(document.elementFromPoint(x + width / 2, y + height / 2))
      )
    })
  const fits = (p) =>
    p.evaluate(() => {
      const dialog = document.querySelector('dialog')
      return (
        document.documentElement.scrollWidth <= innerWidth &&
        (!dialog.open || dialog.scrollWidth <= dialog.clientWidth)
      )
    })
  async function edit(p, kg, { keep = false, name = '' } = {}) {
    await p.locator('header [data-do="profile"]').click()
    await p.fill('#name0', name)
    await p.fill('#kg0', kg)
    await p.setChecked('#remember', keep)
    await p.locator('#settings .primary').click()
    await closed(p)
  }
  // 주간 카드와 첫 변경 서비스가 펼쳐지고 그 제목에 초점이 있다.
  async function opensComparison(p, model = gpt) {
    await p.locator('.news-open').click()
    const state = await p.evaluate(() => {
      const head = document.activeElement
      const { top, bottom } = head.getBoundingClientRect()
      return {
        tag: head.tagName,
        model: head.parentElement.dataset.weekly,
        open: head.parentElement.open && document.querySelector('details.weekly').open,
        clear: top >= 0 && bottom <= innerHeight,
      }
    })
    assert.deepEqual(state, { tag: 'SUMMARY', model, open: true, clear: true })
    assert.ok(await fits(p))
  }

  // C1: 7번 직후의 요약, 기존 행동 유지, 한 번에 주간 차이.
  const p = await visit()
  assert.equal(await p.locator('.news').count(), 0)
  await p.locator('.to-seven').tap()
  const summary = await text(p, '#reveal .news-text')
  assert.match(summary, /4주 후보가 나온 답변/)
  assert.match(summary, /24건 중 20건 · 부산항 힐링야영장 한 곳/)
  assert.match(summary, /지난주 4건 → 이번 주 6건 \/ 매주 6건/)
  assert.match(summary, /12\.20 → 12\.27 주/)
  for (const selector of ['.return-eight', '.booking a', '.time-trip', '.news-open'])
    assert.ok(await inView(p, selector), selector + '가 첫 화면 밖이에요')
  assert.ok(
    (await p.locator('#reveal .origin a').getAttribute('href')).endsWith('/q/' + busan),
    '질문 원문 링크',
  )
  assert.match(await p.locator('#status').textContent(), /24건 중 20건/)
  await opensComparison(p)
  assert.match(await text(p, '.weekly-score'), /4건 → 6건/)
  assert.ok((await p.locator('.weekly-body a[href*="genrank.com"]').first().getAttribute('href')).includes(busan))
  await act(p, 'weekly-open:serpapi/google-ai-overview').click()
  assert.equal(
    await p.evaluate(() => document.activeElement.parentElement.dataset.weekly),
    'serpapi/google-ai-overview',
  )
  await p.keyboard.press('Escape')
  await closed(p)
  assert.ok(await p.locator('.news-open').evaluate((el) => el === document.activeElement))
  // 같은 자리를 빠르게 두 번 눌러도 열린 창의 버튼이 눌리지 않는다.
  await p.locator('.news-open').dblclick()
  assert.ok(await p.locator('#modal[open]').isVisible())
  await p.keyboard.press('Escape')
  await closed(p)
  for (const [width, height] of [
    [320, 568],
    [479, 721],
    [480, 720],
    [480, 721],
    [499, 800],
    [520, 760],
    [600, 850],
    [639, 889],
    [640, 890],
    [768, 800],
    [768, 1024],
    [851, 530],
    [851, 620],
    [844, 390],
    [1280, 720],
  ]) {
    await p.setViewportSize({ width, height })
    assert.ok(await fits(p), width + ' 가로 넘침')
    if (width <= 479 && height <= 720)
      assert.match(await text(p, '#reveal .personal-open'), /4주 후보 20\/24건 · 1곳.*4건 → 6건 보기/s)
    const clear = await p.evaluate(() => {
      const box = document.querySelector('#reveal .news').getBoundingClientRect()
      const discovery = document.querySelector('#reveal .discovery').getBoundingClientRect()
      const contrast = document.querySelector('#reveal .contrast').getBoundingClientRect()
      const origin = document.querySelector('#reveal .origin a').getBoundingClientRect()
      if (origin.top < contrast.bottom && origin.bottom > contrast.top &&
          origin.left < contrast.right && origin.right > contrast.left) return false
      if (innerWidth <= 479 && box.bottom > contrast.top + 0.5) return false
      if (innerWidth >= 851 && innerHeight >= 621 && box.top < discovery.bottom - 0.5) return false
      return Array.from(
        document.querySelectorAll('#reveal .discovery, #reveal .contrast, #reveal .lookback a, #reveal button'),
      )
        .filter((el) => !el.closest('.news'))
        .every((el) => {
          const r = el.getBoundingClientRect()
          return r.bottom <= box.top + 0.5 || r.top >= box.bottom - 0.5 ||
            r.left >= box.right - 0.5 || r.right <= box.left + 0.5
        })
    })
    assert.ok(clear, width + '에서 요약이 다른 항목과 겹쳐요')
  }
  await p.setViewportSize({ width: 390, height: 844 })
  console.log('PASS C1 8→7 요약, 기존 행동 노출, 주간 차이 바로 열기')

  // C2: 제한·다견·다른 장비·과거 주.
  await edit(p, '15')
  assert.match(await text(p, '.news-text'), /24건 중 0건 · 확인된 캠핑장 없음/)
  assert.equal(await p.locator('#result.pass, .booking, #result a').count(), 0)
  await edit(p, '11')
  await p.locator('main [data-do="gear:tent"]').first().click()
  assert.equal(await p.locator('#reveal').count(), 0)
  assert.match(await text(p, '.news-text'), /24건 중 20건/)
  await p.locator('main [data-do="gear:camper"]').first().click()
  await p.selectOption('#model', claude)
  await p.selectOption('#week', '2026-12-13')
  await p.locator(`.place[data-do="place:${camp('01').id}"]`).click()
  await p.locator('.slot[data-do="pitch:7"]').click()
  assert.match(await text(p, '.news-text'), /12\.20 → 12\.27 주/)
  assert.match(await text(p, '.news-text'), /12\.13 주와 별개로/)
  await p.locator('.slot[data-do="pitch:8"]').click()
  assert.equal(await p.locator('.news').count(), 0)
  console.log('PASS C2 15kg·텐트·과거 주 요약, 제한 시 예약 링크 없음')

  // C4: 대안 없음, 예시 차단, 적용 뒤 실제 답변으로 이동.
  await p.locator('.personal-open').click()
  assert.match(await text(p, '.others summary'), /확인된 대안 없음/)
  await p.locator('.others summary').click()
  assert.match(await text(p, '.others-body'), /확인 필요 구덕야영장/)
  assert.equal(await p.locator('.other-go').count(), 0)
  for (const [kg, names, missing] of [
    ['8.1', ['06'], ['07']],
    ['10', [], ['06', '07']],
    ['8', ['06', '07'], []],
  ]) {
    await act(p, 'example:' + kg).click()
    const line = await text(p, '.others summary')
    for (const key of names) assert.ok(line.includes(camp(key).name), kg + camp(key).name)
    for (const key of missing) assert.ok(!line.includes(camp(key).name), kg + camp(key).name)
    assert.equal(await p.locator('.other-go').count(), 0, '예시에서 이동 버튼')
  }
  await act(p, 'personal-apply').click()
  assert.equal(await p.locator('.other-go').count(), 2)
  await act(p, 'other:' + camp('06').id).dblclick()
  await closed(p)
  assert.equal(await text(p, 'h1'), camp('06').name)
  assert.equal(await p.locator('#question').inputValue(), busan)
  assert.equal(await p.locator('#result.pass').count(), 1)
  assert.equal(await p.evaluate(() => document.activeElement.id), 'right')
  const shown = await p.evaluate(() => {
    const data = JSON.parse(document.getElementById('payload').textContent)
    const [slug, week, model] = ['question', 'week', 'model'].map((id) => document.getElementById(id).value)
    return data.answers
      .find((r) => r.slug === slug && r.week === week && r.model === model)
      .places.map(({ id }) => id)
  })
  assert.ok(shown.includes(camp('06').id))
  await edit(p, '15')
  await p.locator('.personal-open').click()
  await p.locator('.others summary').click()
  assert.match(await text(p, '.others-body'), /부산항도 이 조건에서는 제한돼요/)
  await act(p, 'other-edit').click()
  await p.locator('#kg0').waitFor()
  await act(p, 'personal-back').click()
  assert.equal(await p.locator('.others[open]').count(), 1)
  await p.context().close()
  console.log('PASS C4 대안 없음·예시 차단·적용 후 이동·조건 변경')

  // C5: 저장한 재방문자는 8번과 다른 부산 시설에서도 비교를 본다.
  const back = await visit()
  await edit(back, '11', { keep: true, name: '콩이' })
  assert.equal(await back.locator('.news').count(), 0)
  await back.reload()
  await back.locator('.news.is-return').waitFor()
  assert.equal(await text(back, '.slot[aria-pressed="true"]'), '8')
  assert.ok(await inView(back, '.news-open'))
  const card = await text(back, '.news-text')
  assert.match(card, /지난주와 비교 12\.20 → 12\.27 주/)
  assert.match(card, /지난주 4건 → 이번 주 6건/)
  assert.match(card, /후보 한 곳 그대로 · 부산항 힐링야영장/)
  assert.match(card, /달라진 AI.*GPT/)
  await opensComparison(back)
  assert.match(await text(back, '#personal-condition'), /콩이 11kg/)
  await back.keyboard.press('Escape')
  await closed(back)
  await back.locator('.to-seven').click()
  assert.equal(await back.locator('.news').count(), 1)
  assert.equal(await back.locator('#reveal .news.is-arrival').count(), 1)
  await back.locator(`.place[data-do="place:${camp('02').id}"]`).click()
  assert.equal(await back.locator('.news.is-return').count(), 1)
  await back.selectOption('#week', '2026-12-13')
  assert.match(await text(back, '.news-text'), /12\.20 → 12\.27 주.*12\.13 주와 별개로/)
  await back.selectOption('#question', 'places-campsites--ulsan')
  assert.equal(await back.locator('.news').count(), 0)
  await back.locator('nav [data-do="home"]').click()
  // 저장된 결과가 아니라 현재 조건으로 다시 계산한다.
  await edit(back, '15', { keep: true, name: '콩이' })
  assert.match(await text(back, '.news-text'), /지난주 0건 → 이번 주 0건/)
  await back.locator('header [data-do="profile"]').click()
  await back.locator('[data-do="forget"]').click()
  await back.keyboard.press('Escape')
  await closed(back)
  assert.equal(await back.locator('.news').count(), 0)
  await back.reload()
  await back.locator('.to-seven:not([disabled])').waitFor()
  assert.equal(await back.locator('.news').count(), 0)
  console.log('PASS C5 저장·재방문 비교, 다른 부산 시설, 조건 변경과 삭제')

  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  server.kill()
}
