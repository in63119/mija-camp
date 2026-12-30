// 빌드한 dist/index.html의 첫 화면(100g 경계)을 검사한다. 모든 요청을 가로채므로 외부 네트워크를 쓰지 않는다.
// 정적 빌드는 C1·C3·C8·C10, MIJA_LIVE=1 빌드는 여기에 C9(지연·실패·새 주)를 더해 본다.
// Chrome 경로는 CHROME_PATH나 CHROME에 넣는다. 없으면 Mac 기본 위치를 찾는다.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { boundary } from '../src/boundary.mjs'
import { FEED_URL, kstSunday } from '../src/live-feed.mjs'
import { KEY } from '../src/remember.mjs'
import { readings } from '../src/trail-view.mjs'

const { chromium } = await import('playwright').catch(() => import('playwright-core'))
const HOUR = 3_600_000
const WEEK = 7 * 24 * HOUR
const SITE = 'http://mija.test/'
const RESULT = '#duo=1_c_11___u_t_8___u'
const NAME = '비밀이름'
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const html = read('../dist/index.html')
const data = JSON.parse(html.match(/<script id="payload" type="application\/json">(.*?)<\/script>/s)[1])
const camps = JSON.parse(read('../data/camps.json'))
const isLive = html.includes('id="live"')
const iso = (ms) => new Date(ms).toISOString()
const profile = {
  names: [NAME],
  weights: ['9.3'],
  gear: 'camper',
  height: '',
  length: '',
  vehicle: 'unknown',
}
const saved = JSON.stringify({ version: 1, profile })

function sameFeed() {
  const { weeks, captured, answers } = data
  const checked = Date.parse(captured) + HOUR
  const state = kstSunday(new Date(checked)) === weeks[0] ? 'ok' : 'pending'
  return { version: 1, state, checked: iso(checked), captured, weeks, answers }
}
// 최신 주의 답변을 한 주 뒤로 옮기고, 울산 한 서비스의 model id만 바꾼다.
function nextFeed() {
  const [latest, , , oldest] = data.weeks
  const week = iso(Date.parse(latest) + WEEK).slice(0, 10)
  const noon = Date.parse(week + 'T03:00:00Z')
  const fresh = data.answers
    .filter((row) => row.week === latest)
    .map((row) => ({ ...row, week, at: iso(Date.parse(row.at) + WEEK) }))
  fresh.find(({ slug }) => slug === 'places-campsites--ulsan').model = 'test/replaced-model'
  return {
    version: 1,
    state: 'ok',
    checked: iso(noon + HOUR),
    captured: iso(noon),
    weeks: [week, ...data.weeks.slice(0, 3)],
    answers: [...fresh, ...data.answers.filter((row) => row.week !== oldest)],
  }
}
const same = sameFeed()
const next = nextFeed()
const cors = { 'access-control-allow-origin': '*' }
const reply = (value) => (route) =>
  route.fulfill({ contentType: 'text/plain', headers: cors, body: JSON.stringify(value) })

const squash = (text) => text.replace(/\s+/g, ' ').trim()
const plain = (markup) => squash(markup.replace(/<[^>]+>/g, ''))
// 화면에 보여야 할 값. 판정 자체는 단위 테스트가 본다.
function expected(weight, feed = data) {
  const source = { ...feed, camps }
  const view = readings(source, weight)
  return {
    weight,
    spoken: weight + 'kg',
    mood: Number(weight) < 15 ? 'together' : 'apart',
    count: plain(view.verdict),
    seats: plain(view.seats),
    note: squash(view.note),
    change: squash(view.change),
    stamp: squash(view.stamp),
    lights: boundary(source, weight).rows.map(({ state }) => state),
  }
}

const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || process.env.CHROME || (existsSync(macChrome) ? macChrome : undefined),
})

async function visitor({
  stored = false,
  feed = same,
  hold = false,
  viewport = { width: 390, height: 844 },
} = {}) {
  const context = await browser.newContext({
    hasTouch: true,
    viewport,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    storageState: stored
      ? { cookies: [], origins: [{ origin: SITE.slice(0, -1), localStorage: [{ name: KEY, value: saved }] }] }
      : undefined,
  })
  context.setDefaultTimeout(10_000)
  const errors = []
  const requests = []
  const waiting = []
  let loads = 0
  let respond = hold ? null : reply(feed)
  const answer = (route) => respond(route).catch(() => {}) // 이미 취소된 요청
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin + '/' === SITE) {
      if (!['/', '/index.html'].includes(url.pathname)) return route.fulfill({ status: 404 })
      loads++
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    }
    requests.push(route.request())
    if (url.href !== FEED_URL) return route.abort()
    if (respond) return answer(route)
    waiting.push(route)
  })
  await context.addInitScript(() => {
    window.copies = []
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text) => window.copies.push(text) },
    })
    // 불빛을 뺀 그림의 모양. 미자와 친구의 표정·자세가 바뀌면 달라진다.
    window.testFace = () =>
      [...document.querySelectorAll('.trail-bay svg *')]
        .filter((el) => !el.closest('[data-light]'))
        .map((el) => {
          const { display, visibility, opacity, transform, d } = getComputedStyle(el)
          return [display, visibility, opacity, transform, d, el.getAttribute('d')].join()
        })
        .join('|')
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.clock.install({ time: new Date(Date.parse(feed.checked) + HOUR) })

  const press = async (selector) => {
    const el = page.locator(selector) // 같은 버튼이 둘이면 실패한다
    await el.waitFor()
    await el.focus()
    await page.keyboard.press('Enter')
  }
  async function settled() {
    if (isLive && respond)
      await page.locator('#live-time').filter({ hasText: '최근 확인' }).waitFor({ state: 'attached' })
  }
  return {
    context,
    page,
    press,
    async use(value) {
      respond = value
      await Promise.all(waiting.splice(0).map(answer))
    },
    async visit(url = SITE) {
      await page.goto(url)
      await page.locator('#trail').waitFor({ state: 'attached' })
      await settled()
    },
    async reload() {
      await page.reload()
      await settled()
    },
    async close() {
      await page.keyboard.press('Escape')
      await page.waitForFunction(() => !document.getElementById('modal').open && !location.hash)
    },
    async shows(weight, label = weight, feed = data) {
      const actual = await page.evaluate(() => {
        const text = (id) =>
          document
            .getElementById('trail-' + id)
            .textContent.replace(/\s+/g, ' ')
            .trim()
        return {
          weight: text('output'),
          spoken: document.getElementById('trail-kg').getAttribute('aria-valuetext'),
          mood: document.getElementById('trail').dataset.mood,
          ...Object.fromEntries(['count', 'seats', 'note', 'change', 'stamp'].map((id) => [id, text(id)])),
          lights: [...document.querySelectorAll('#trail [data-light]')].map((el) => el.dataset.light),
        }
      })
      assert.deepEqual(actual, expected(weight, feed), label)
      const input = await page.locator('#trail-kg').inputValue()
      assert.equal(input, String(Math.round(Number(weight) * 10)), label + ' 조절값')
    },
    title: () => page.locator('#live-title').textContent(),
    // 갱신 상태 문구가 이전과 달라질 때까지 기다린다.
    async titleAfter(before) {
      await page.waitForFunction((old) => document.getElementById('live-title').textContent !== old, before)
      return page.locator('#live-title').textContent()
    },
    storage: () => page.evaluate(() => JSON.stringify(localStorage)),
    check() {
      assert.deepEqual(errors, [])
      assert.equal(requests.length, isLive ? loads : 0, '외부 요청 수')
      for (const request of requests) {
        assert.equal(request.url(), FEED_URL)
        assert.equal(request.method(), 'GET')
        assert.equal(request.postData(), null)
      }
    },
  }
}

async function scenario(name, body) {
  const users = []
  try {
    await body(async (options) => {
      const user = await visitor(options)
      users.push(user)
      return user
    })
    for (const user of users) user.check()
    console.log('통과 · ' + name)
  } finally {
    await Promise.all(users.map(({ context }) => context.close()))
  }
}

try {
  await scenario('C1 14.9kg과 15.0kg을 세 번 오가고 방향키로도 넘는다', async (join) => {
    const user = await join()
    const { page } = user
    await user.visit()
    await user.shows('14.9', '처음')
    if (data.weeks[0] === '2026-12-27')
      assert.equal(await page.locator('#trail-count').textContent(), '20 / 24건')
    for (let i = 1; i <= 3; i++) {
      await page.locator('#trail-step').click()
      await user.shows('15.0', i + '회 넘기')
      await page.locator('#trail-step').click()
      await user.shows('14.9', i + '회 되돌리기')
    }
    await page.locator('#trail-kg').focus()
    for (const [key, weight] of [
      ['ArrowRight', '15.0'],
      ['ArrowRight', '15.1'],
      ['ArrowLeft', '15.0'],
      ['ArrowLeft', '14.9'],
      ['ArrowUp', '15.0'],
      ['ArrowDown', '14.9'],
    ]) {
      await page.keyboard.press(key)
      await user.shows(weight, key)
    }
    assert.equal(await user.storage(), '{}')
  })

  await scenario('C3 예시를 써도 저장한 이름과 조건을 덮어쓰지 않는다', async (join) => {
    const user = await join({ stored: true })
    const { page } = user
    await user.visit()
    const before = await user.storage()
    assert.ok(before.includes(NAME))
    await user.shows('14.9', '저장값이 예시에 섞이지 않는다')
    await user.press('#trail-step')
    await user.shows('15.0')
    assert.ok(!(await page.locator('#trail').textContent()).includes(NAME))
    assert.equal(await user.storage(), before)

    await user.press('[data-do="trail-duo"]')
    await page.locator('.duo').waitFor()
    assert.ok(!(await page.locator('.duo').innerText()).includes(NAME))
    await user.press('[data-duo="sample"]')
    await page.locator('.duo[data-stage="result"]').waitFor()
    assert.equal(await user.storage(), before)
    await user.close()
    await user.shows('15.0', '창을 닫은 뒤')
    await user.reload()
    assert.equal(await user.storage(), before)
  })

  await scenario('C8 첫 버튼이 스크롤 없이 온전히 보인다', async (join) => {
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [1366, 768],
    ]) {
      const user = await join({ viewport: { width, height } })
      await user.visit()
      const seen = await user.page.evaluate(() => {
        const el = document.getElementById('trail-step')
        const { left, right, top, bottom } = el.getBoundingClientRect()
        const inside = left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight + 0.5
        const free = [top + 3, (top + bottom) / 2, bottom - 3].every((y) =>
          el.contains(document.elementFromPoint((left + right) / 2, y)),
        )
        const wide = document.documentElement.scrollWidth > innerWidth
        return { scroll: scrollY, inside, free, wide, box: [left, top, right, bottom] }
      })
      const { box, ...result } = seen
      assert.deepEqual(
        result,
        { scroll: 0, inside: true, free: true, wide: false },
        `${width}×${height} ${box}`,
      )
      await user.page.locator('#trail-step').click()
      await user.shows('15.0', `${width}×${height}`)
    }
  })

  await scenario('C8 불빛·표정이 바뀌고 근거에 원문 주와 출처가 있다', async (join) => {
    const user = await join()
    const { page } = user
    await user.visit()
    const together = await page.evaluate(() => window.testFace())
    assert.ok(together, '장면 그림')
    await user.press('#trail-step')
    await page.waitForFunction((old) => window.testFace() !== old, together)
    await user.shows('15.0')
    await user.press('#trail-step')
    await page.waitForFunction((old) => window.testFace() === old, together)
    await user.shows('14.9')

    await page.locator('#trail-log > summary').click()
    const { rows, port } = boundary({ ...data, camps }, '14.9')
    const records = await page
      .locator('#trail-proof [data-record]')
      .evaluateAll((all) =>
        all.map((el) => ({
          state: el.dataset.record,
          text: el.textContent,
          href: el.querySelector('a').href,
        })),
      )
    assert.equal(records.length, rows.length)
    for (const [i, { row, state }] of rows.entries()) {
      assert.equal(records[i].state, state)
      assert.ok(records[i].text.includes(row.week + ' 시작 주'), `${i + 1}번 원문 주`)
      for (const { rank, name } of row.places)
        assert.ok(records[i].text.includes(`${rank}번째 ${name}`), name)
      const { origin, hash } = new URL(records[i].href)
      assert.deepEqual([origin, hash], ['https://www.genrank.com', '#model-answers'])
    }
    assert.doesNotMatch(await page.locator('#trail').textContent(), /undefined|NaN|자료 부족/)
    const official = await page
      .locator('.trail-links a')
      .evaluateAll((all) => all.map((el) => el.getAttribute('href')))
    assert.deepEqual(
      official,
      port.camp.links.map(([, url]) => url),
    )
    const unsafe = await page
      .locator('.trail-source a[target="_blank"]')
      .evaluateAll((all) => all.filter((el) => !el.relList.contains('noopener')).length)
    assert.equal(unsafe, 0)
  })

  await scenario('C10 홈에서 혼자 보기로 들어가 8번에서 7번으로 옮긴다', async (join) => {
    const move = async ({ page, press }) => {
      await page.waitForFunction(() => location.hash === '#solo')
      await page.locator('.to-seven').waitFor()
      assert.equal(await page.locator('.slot[aria-pressed=true]').innerText(), '8')
      assert.equal(await page.locator('#trail').isVisible(), false)
      assert.equal(await page.locator('.duo-again').count(), 0, '8번에서는 도착 후 초대가 없다')
      await press('.to-seven')
      await page.locator('.duo-again').waitFor()
      assert.equal(await page.locator('.slot[aria-pressed=true]').innerText(), '7')
    }
    const home = await join()
    await home.visit()
    await home.press('#trail a[href="#solo"]')
    await move(home)
    const direct = await join()
    await direct.visit(SITE + '#solo')
    await move(direct)
  })

  await scenario('C10 다른 시설과 도착 화면에서 단독 체험을 다시 연다', async (join) => {
    const user = await join()
    const { page } = user
    await user.visit()
    await page.selectOption('#question', { index: 2 })
    for (let i = 0; i < 2; i++) {
      await page.locator('.brand').click()
      await user.press('#trail a[href="#solo"]')
      await page.locator('.to-seven').waitFor()
      assert.ok(await page.locator('.to-seven').evaluate((el) => document.activeElement === el))
      await user.press('.to-seven')
      assert.equal(await page.locator('.slot[aria-pressed=true]').innerText(), '7')
    }
    await page.goBack()
    await page.locator('#trail').waitFor()
    assert.ok(
      await page.evaluate(() => document.activeElement.getBoundingClientRect().top < innerHeight && !scrollY),
    )
  })

  await scenario('C3·C8 같은 좌표의 연타가 모달·단독 화면으로 넘어가지 않는다', async (join) => {
    for (const width of [360, 390, 820]) {
      const user = await join({
        viewport: { width, height: width === 360 ? 640 : width === 390 ? 844 : 1180 },
      })
      const { page } = user
      const twice = async (sel) => {
        const { x, y, width, height } = await page.locator(sel).boundingBox()
        for (let j = 0; j < 2; j++) await page.touchscreen.tap(x + width / 2, y + height / 2)
      }
      await user.visit()
      await page.locator('#trail-step').focus()
      await page.keyboard.down('Enter')
      await page.keyboard.down('Enter')
      await page.keyboard.up('Enter')
      await user.shows('15.0')
      await twice('[data-do=trail-duo]')
      assert.equal(await page.locator('.duo').getAttribute('data-stage'), 'start')
      assert.deepEqual(await page.evaluate(() => window.copies), [])
      await user.press('[data-duo=copy]')
      assert.equal(await page.evaluate(() => window.copies.length), 1)
      await user.close()
      await twice('#trail a[href="#solo"]')
      assert.equal(await page.locator('.night-switch[open]').count(), 0)
      assert.equal(await page.locator('.slot[aria-pressed=true]').innerText(), '8')
      assert.equal(await page.evaluate(() => window.copies.length), 1)
    }
  })

  if (isLive) {
    await scenario('C9 응답이 늦거나 실패해도 고른 체중을 지킨다', async (join) => {
      const slow = await join({ hold: true })
      await slow.visit()
      await slow.press('#trail-step')
      const checking = await slow.title()
      await slow.page.clock.fastForward(2_100)
      const late = await slow.titleAfter(checking)
      await slow.shows('15.0', '지연')
      await slow.page.clock.fastForward(10_000)
      await slow.titleAfter(late)
      await slow.shows('15.0', '시간 초과')
      await slow.page.locator('#trail-live').waitFor()

      const broken = await join({ hold: true })
      await broken.visit()
      await broken.press('#trail-step')
      const before = await broken.title()
      await broken.use((route) => route.fulfill({ status: 503, headers: cors }))
      await broken.titleAfter(before)
      await broken.shows('15.0', '503')
      await broken.page.locator('#trail-live').waitFor()
      await broken.press('#trail-step')
      await broken.shows('14.9', '실패 뒤 조작')
    })

    await scenario(
      'C9 새 주로 바꿔도 고른 체중을 지키고 model id 교체를 자료 부족으로 보지 않는다',
      async (join) => {
        const user = await join({ feed: next, hold: true })
        const { page } = user
        await user.visit()
        await user.press('#trail-step')
        await user.shows('15.0', '적용 전')
        // 결과 창이 열려 있으면 새 자료는 적용을 눌러야 바뀐다.
        await page.evaluate((hash) => (location.hash = hash), RESULT)
        await page.locator('.duo[data-stage="result"]').waitFor()
        await user.use(reply(next))
        await page.locator('#duo-live-title').filter({ hasText: '새 자료가 도착' }).waitFor()
        await user.shows('15.0', '도착')
        await user.press('[data-duo="apply"]')
        await page.locator('[data-duo="apply"]').waitFor({ state: 'detached' })
        await user.close()
        assert.notEqual(expected('15.0', next).stamp, expected('15.0').stamp)
        await user.shows('15.0', '새 주', next)
        assert.doesNotMatch(await page.locator('#trail-note').textContent(), /자료 부족/)
        await user.press('#trail-step')
        await user.shows('14.9', '새 주에서 되돌리기', next)
      },
    )
  }
} finally {
  await browser.close()
}
