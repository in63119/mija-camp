// 빌드한 dist를 그대로 검사한다. 모든 요청을 가로채므로 외부 네트워크를 쓰지 않는다.
//   MIJA_LIVE=1 npm run build && node test/live-browser.mjs   (C8~C11)
//   npm run build && node test/live-browser.mjs               (C12)
// 설치된 Chrome을 쓰려면 CHROME_PATH에 실행 파일 경로를 넣는다.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FEED_URL, kstSunday } from '../src/live-feed.mjs'

const { chromium } = await import('playwright').catch(() => import('playwright-core'))
const HOUR = 3_600_000
const SITE = 'http://mija.test/'
const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8')
const data = JSON.parse(html.match(/<script id="payload" type="application\/json">(.*?)<\/script>/s)[1])
const isLive = html.includes('id="live"')
const iso = (ms) => new Date(ms).toISOString()

function sameFeed() {
  const checked = Date.parse(data.captured) + HOUR
  const state = kstSunday(new Date(checked)) === data.weeks[0] ? 'ok' : 'pending'
  const { weeks, captured, answers } = data
  return { version: 1, state, checked: iso(checked), captured, weeks, answers }
}
// 최신 주의 답변을 한 주 뒤로 옮겨 새 주를 만든다.
function nextFeed() {
  const week = iso(Date.parse(data.weeks[0]) + 7 * 24 * HOUR).slice(0, 10)
  const fresh = data.answers
    .filter((r) => r.week === data.weeks[0])
    .map((r) => ({ ...r, week, at: iso(Date.parse(r.at) + 7 * 24 * HOUR) }))
  const noon = Date.parse(week + 'T03:00:00Z')
  return {
    version: 1,
    state: 'ok',
    checked: iso(noon + HOUR),
    captured: iso(noon),
    weeks: [week, ...data.weeks.slice(0, 3)],
    answers: [...fresh, ...data.answers.filter((r) => r.week !== data.weeks[3])],
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
async function scenario(name, feed, body) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  const requests = []
  const errors = []
  const control = { respond: null } // 없으면 응답하지 않고 기다린다
  const waiting = []
  const answer = (route) => control.respond(route).catch(() => {}) // 이미 취소된 요청
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', async (route) => {
    const url = route.request().url()
    if (url === SITE) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    if (url.startsWith(SITE)) return route.fulfill({ status: 404 })
    requests.push(route.request())
    if (url !== FEED_URL) return route.abort()
    if (control.respond) return answer(route)
    waiting.push(route)
  })
  const reply = (value) => (route) =>
    route.fulfill({
      contentType: 'text/plain',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(value),
    })
  const use = async (respond) => {
    control.respond = respond
    await Promise.all(waiting.splice(0).map(answer))
  }
  await page.clock.install({ time: new Date(Date.parse(feed.checked) + HOUR) })
  const title = (text) =>
    page.waitForFunction((t) => document.getElementById('live-title').textContent.includes(t), text)
  const weeks = () => page.locator('#week option').evaluateAll((all) => all.map((o) => o.value))
  try {
    await body({ page, context, requests, reply, use, title, weeks })
    assert.deepEqual(errors, [])
    console.log('통과 · ' + name)
  } finally {
    await context.close()
  }
}

try {
  if (!isLive) {
    await scenario('C12 기본 빌드는 외부에 요청하지 않는다', sameFeed(), async ({ page, requests }) => {
      await page.goto(SITE)
      await page.locator('.to-seven').click()
      await page.clock.fastForward(7 * HOUR)
      assert.equal(requests.length, 0)
      assert.equal(await page.locator('#live').count(), 0)
      assert.ok(!html.includes(FEED_URL))
    })
  } else {
    const same = sameFeed()
    const next = nextFeed()

    await scenario('처음 연 홈은 새 주로 바뀐다', next, async ({ page, requests, reply, use, title, weeks }) => {
      await page.goto(SITE)
      await use(reply(next))
      await title('최신 자료까지')
      assert.deepEqual(await weeks(), next.weeks)
      assert.equal(await page.evaluate(() => scrollY), 0)
      assert.equal(requests.length, 1)
      assert.equal(requests[0].method(), 'GET')
      assert.equal(requests[0].headers().referer, undefined)
      assert.equal(requests[0].postData(), null)
    })

    await scenario('같은 자료면 다시 그리지 않는다', same, async ({ page, reply, use }) => {
      await page.goto(SITE)
      await page.evaluate(() => (document.querySelector('#right').dataset.kept = 'yes'))
      const height = () => page.locator('#live').evaluate((el) => el.offsetHeight)
      const before = await height()
      await use(reply(same))
      await page.waitForFunction(() => document.getElementById('live-time').textContent.includes('최근 확인'))
      assert.equal(await page.locator('#right').getAttribute('data-kept'), 'yes')
      assert.equal(await height(), before)
    })

    await scenario('C10 늦은 자료가 편집을 건드리지 않는다', next, async ({ page, reply, use, title, weeks }) => {
      await page.goto(SITE)
      await page.locator('header [data-do=profile]').click()
      await page.locator('#name0').fill('두부')
      const state = () =>
        page.evaluate(() => ({
          open: document.getElementById('modal').open,
          name: document.getElementById('name0').value,
          focus: document.activeElement.id,
          page: scrollY,
          panel: document.getElementById('modal').scrollTop,
          stored: JSON.stringify(localStorage),
        }))
      const before = await state()
      await use(reply(next))
      await title('새 자료가 도착')
      assert.deepEqual(await state(), before)
      assert.equal(before.focus, 'name0')
      assert.deepEqual(await weeks(), data.weeks)
    })

    await scenario('C10 보던 자리를 지키고, 고르면 적용한다', next, async ({ page, reply, use, title, weeks }) => {
      await page.goto(SITE)
      await page.locator('.to-seven').click()
      await page.evaluate(() => scrollTo(0, 300))
      const before = await page.evaluate(() => scrollY)
      await use(reply(next))
      await title('새 자료가 도착')
      assert.equal(await page.evaluate(() => scrollY), before)
      assert.deepEqual(await weeks(), data.weeks)
      const seven = page.locator('.slots [data-do="pitch:7"]')
      assert.equal(await seven.getAttribute('aria-pressed'), 'true')
      await page.locator('[data-do=live-apply]').click()
      assert.deepEqual(await weeks(), next.weeks)
      assert.equal(await seven.getAttribute('aria-pressed'), 'true')
      assert.equal(await page.evaluate(() => document.activeElement.id), 'right')
      assert.equal(await page.locator('[data-do=live-apply]').isDisabled(), true)
    })

    await scenario('C8 지연, 시간 초과, 다시 확인', same, async ({ page, reply, use, title, requests }) => {
      await page.goto(SITE)
      await page.clock.fastForward(2_100)
      await title('확인이 늦어지고')
      await page.clock.fastForward(10_000)
      await title('응답이 없어')
      await use(reply(same))
      await page.locator('[data-do=live-retry]').click()
      await page.waitForFunction(() => document.getElementById('live-time').textContent.includes('최근 확인'))
      assert.equal(requests.length, 2)
      assert.equal(await page.evaluate(() => document.activeElement.dataset.do), 'live-retry')
    })

    await scenario('C9 조회 실패와 오프라인', same, async ({ page, context, use, title, requests }) => {
      await use((route) => route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } }))
      await page.goto(SITE)
      await title('불러오지 못했어요')
      assert.ok(await page.locator('.to-seven').isVisible())
      await context.setOffline(true)
      await page.locator('[data-do=live-retry]').click()
      await title('오프라인')
      assert.equal(requests.length, 1)
    })

    await scenario('수집 실패 안내', same, async ({ page, reply, use, title }) => {
      await use(reply({ ...same, state: 'failed' }))
      await page.goto(SITE)
      await title('자동 수집에 실패')
    })

    await scenario('C11 멈춘 자동 수집 안내', same, async ({ page, reply, use, title }) => {
      await use(reply(same))
      await page.clock.setSystemTime(new Date(Date.parse(same.checked) + 9 * HOUR))
      await page.goto(SITE)
      await title('자동 수집이 늦어지고')
    })
  }
} finally {
  await browser.close()
}
