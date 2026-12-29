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

    const rects = (page) =>
      page.evaluate(() =>
        ['.stagehead', '.scene', '#result', '.to-seven'].map((s) => {
          const { x, y, width, height } = document.querySelector(s).getBoundingClientRect()
          return [x, y, width, height]
        }),
      )

    await scenario('C8 지연은 상단에서도 보이고 화면을 밀지 않는다', same, async ({ page, reply, use, title }) => {
      await page.goto(SITE)
      const notice = page.locator('#live-top')
      assert.equal(await notice.isVisible(), false)
      const before = await rects(page)
      await page.clock.fastForward(2_100)
      await title('확인이 늦어지고')
      assert.ok(await notice.isVisible())
      assert.match(await notice.innerText(), /늦어지고[\s\S]*다시 확인/)
      assert.deepEqual(await rects(page), before)
      await notice.click()
      assert.equal(await page.evaluate(() => document.activeElement.dataset.do), 'live-retry')
      await use(reply(same))
      await page.waitForFunction(() => document.getElementById('live-time').textContent.includes('최근 확인'))
      assert.equal(await notice.isVisible(), same.state !== 'ok')
    })

    const checkLayout = async (page) => {
      for (const [width, height] of [
        [320, 568],
        [320, 600],
        [360, 640],
        [390, 844],
        [412, 732],
        [430, 730],
        [479, 840],
        [500, 560],
        [768, 1024],
      ]) {
        await page.setViewportSize({ width, height })
        const problems = await page.evaluate(() => {
          const box = (s) => document.querySelector(s).getBoundingClientRect()
          const scene = box('.scene')
          const parts = ['.scene-source', '#live-top', '.scene .control'].map((s) => [s, box(s)])
          const found = []
          if (!box('.purpose').height) found.push('목적 없음')
          if (document.documentElement.scrollWidth > innerWidth) found.push('가로 넘침')
          for (const [i, [name, a]] of parts.entries()) {
            if (!a.height) found.push(name + ' 없음')
            if (a.left < scene.left - 1 || a.right > scene.right + 1) found.push(name + ' 가로 밖')
            if (a.top < scene.top - 1 || a.bottom > scene.bottom + 1) found.push(name + ' 세로 밖')
            for (const [other, b] of parts.slice(i + 1))
              if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
                found.push(name + ' 겹침 ' + other)
          }
          return found
        })
        assert.deepEqual(problems, [], `${width}×${height}`)
      }
    }
    await scenario('C1·C8 좁은 첫 화면의 목적, 출처, 안내가 겹치지 않는다', same, async ({ page, reply, use, title }) => {
      await page.goto(SITE)
      await use(reply({ ...same, state: 'failed' }))
      await title('자동 수집에 실패')
      await checkLayout(page)
    })
    for (const state of ['failed', 'pending'])
      await scenario(`C1·C8 가장 긴 제안 안내(${state})도 겹치지 않는다`, next, async ({ page, reply, use, title }) => {
        await page.goto(SITE)
        await page.keyboard.press('Shift') // 손댄 화면이라 바로 바꾸지 않고 제안한다
        await use(reply({ ...next, state }))
        await title('새 자료가 도착했어요 ·')
        await checkLayout(page)
      })

    // 화면 자료의 주가 끝나는 토요일 21:17 KST에 ok로 확인했다. 시나리오의 시계는 22:17에서 시작한다.
    const saturday = { ...same, state: 'ok', checked: iso(Date.parse(data.weeks[0] + 'T12:17:00Z') + 6 * 24 * HOUR) }

    await scenario('C8·C10 열린 탭에서 KST 일요일이 되면 문구만 바꾼다', saturday, async ({ page, reply, use, title }) => {
      await page.goto(SITE)
      await use(reply(saturday))
      await title('최신 자료까지')
      await page.locator('.to-seven').click()
      assert.match(await page.locator('.news-text').textContent(), /이번 주/)
      await page.locator('#soldout-title').click()
      await page.locator('[data-do="soldout-example:8"]').click()
      await page.locator('.personal-open').click()
      const heading = page.locator('#panel .weekly-title b')
      assert.equal(await heading.textContent(), '지난주와 비교')
      await page.evaluate(() => {
        const card = document.querySelector('#panel .weekly')
        const service = card.querySelector('.weekly-model')
        card.open = service.open = true
        service.querySelector('summary').focus()
        window.kept = [...card.querySelectorAll('button,a,details,summary'), document.activeElement]
      })
      const state = () =>
        page.evaluate(() => ({
          open: document.getElementById('modal').open,
          kept: window.kept.every((el) => el.isConnected),
          focused: document.activeElement === window.kept.at(-1),
          service: document.querySelector('#panel .weekly-model').open,
          example: document.querySelector('[data-do="soldout-example:8"]').getAttribute('aria-pressed'),
          assumed: document.getElementById('soldout').open,
        }))
      const before = await state()
      assert.deepEqual(before, { open: true, kept: true, focused: true, service: true, example: 'true', assumed: true })
      await page.clock.fastForward(2 * HOUR)
      await title('이번 주 측정을 기다리고')
      assert.deepEqual(await state(), before)
      assert.equal(await heading.textContent(), '저장된 두 주 비교')
      assert.doesNotMatch(await page.locator('#panel .weekly').textContent(), /지난주|이번 주/)
      const news = await page.locator('.news-text').textContent()
      assert.match(news, /측정 대기/)
      assert.doesNotMatch(news, /이번 주/)
    })

    await scenario('C8 지난 주 자료는 응답 전부터 이번 주라고 하지 않는다', saturday, async ({ page, reply, use, title }) => {
      await page.clock.setSystemTime(new Date(Date.parse(saturday.checked) + 3 * HOUR + 14 * 60_000)) // 일 00:31 KST
      await page.goto(SITE)
      await page.locator('.to-seven').click()
      const news = page.locator('.news-text')
      assert.doesNotMatch(await news.textContent(), /이번 주/)
      await use(reply(saturday))
      await title('이번 주 측정을 기다리고')
      assert.match(await news.textContent(), /측정 대기/)
      assert.doesNotMatch(await news.textContent(), /이번 주/)
    })

    await scenario('C10 같은 자료의 실패 상태를 창과 가정을 둔 채 바로 고친다', same, async ({ page, reply, use, title }) => {
      await page.goto(SITE)
      await page.locator('.to-seven').click()
      await page.locator('#soldout-title').click()
      await page.locator('[data-do="soldout-example:8"]').click()
      assert.equal(await page.locator('.soldout-peek').isVisible(), false)
      assert.equal(await page.locator('.soldout-flow').isVisible(), false)
      await page.locator('.personal-open').click()
      const state = () =>
        page.evaluate(() => ({
          open: document.getElementById('modal').open,
          focus: document.activeElement.dataset.do,
          panel: document.getElementById('modal').scrollTop,
          example: document.querySelector('[data-do="soldout-example:8"]').getAttribute('aria-pressed'),
          assumed: document.getElementById('soldout').open,
        }))
      const before = await state()
      assert.deepEqual([before.open, before.example, before.assumed], [true, 'true', true])
      await use(reply({ ...same, state: 'failed' }))
      await title('자동 수집에 실패')
      assert.deepEqual(await state(), before)
      const notes = await page.locator('.refresh-status').evaluateAll((all) => all.map((el) => el.textContent))
      assert.ok(notes.length)
      for (const note of notes) assert.match(note, /갱신 실패.*최근 시도/)
      assert.match(await page.locator('.news-text').textContent(), /갱신 실패/)
    })

    await scenario('C10 울산 출처 링크에 초점이 있어도 실패 표시를 지운다', saturday, async ({ page, reply, use, title }) => {
      await page.goto(SITE)
      await page.locator('.to-seven').click()
      await page.locator('#near-title').click()
      await use(reply({ ...saturday, state: 'failed' }))
      await title('자동 수집에 실패')
      const flag = page.locator('.near-flag')
      assert.match(await flag.innerText(), /갱신 실패/)
      await use(null) // 다음 응답은 초점을 옮길 때까지 붙잡아 둔다
      await page.locator('[data-do=live-retry]').click()
      await page.evaluate(() => {
        window.kept = document.querySelector('.near-source a')
        window.kept.focus()
      })
      assert.ok(await flag.isVisible())
      await use(reply(saturday))
      await title('최신 자료까지')
      assert.equal(await flag.isVisible(), false)
      assert.equal(await flag.textContent(), '')
      assert.ok(await page.evaluate(() => window.kept.isConnected && document.activeElement === window.kept))
    })

    await scenario('C10 수집에 실패한 새 자료도 실패를 함께 알린다', next, async ({ page, reply, use, title, weeks }) => {
      await page.goto(SITE)
      await page.locator('.to-seven').click()
      await use(reply({ ...next, state: 'failed' }))
      await title('새 자료가 도착')
      assert.match(await page.locator('#live-title').textContent(), /자동 수집은 실패/)
      assert.match(await page.locator('#live-top').innerText(), /자동 수집은 실패[\s\S]*적용/)
      assert.match(await page.locator('#answer .refresh-status').textContent(), /갱신 실패.*저장 시각/)
      assert.deepEqual(await weeks(), data.weeks)
      await page.locator('#live-top').click()
      assert.equal(await page.evaluate(() => document.activeElement.dataset.do), 'live-apply')
    })

    await scenario('뒤처진 자료를 최신이라고 하지 않는다', same, async ({ page, reply, use, title, weeks }) => {
      const old = structuredClone(same)
      old.captured = iso(Date.parse(same.captured) - HOUR)
      old.answers.find((r) => r.places.length).places = []
      await page.goto(SITE)
      await use(reply(old))
      await title('화면보다 오래')
      assert.doesNotMatch(await page.locator('#live').textContent(), /최신 자료까지/)
      assert.equal(await page.locator('[data-do=live-apply]').isDisabled(), true)
      assert.deepEqual(await weeks(), data.weeks)
    })

    await scenario('만석 비교는 요약 다음, 울산 카드 앞에 있다', same, async ({ page }) => {
      await page.goto(SITE)
      await page.locator('.to-seven').click()
      for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 844 })
        const [news, soldout, near] = await page.evaluate(() =>
          ['#reveal > .news', '#reveal > .soldout-wrap', '#reveal > .near'].map((s) => {
            const { top, bottom, width } = document.querySelector(s).getBoundingClientRect()
            return { top, bottom, width }
          }),
        )
        assert.ok(news.bottom <= soldout.top + 0.5 && soldout.bottom <= near.top + 0.5, `${width} 순서`)
        assert.ok(Math.abs(soldout.width - near.width) <= 1, `${width} 너비`)
      }
      assert.match(await page.locator('#near-title').innerText(), /다른 지역도 볼까요\? 울산 황방산/)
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
