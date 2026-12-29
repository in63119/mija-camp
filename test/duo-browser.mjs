// 빌드한 dist/index.html의 친구 창을 검사한다. 모든 요청을 가로채므로 외부 네트워크를 쓰지 않는다.
// 정적 빌드는 C1~C4·C7·C8, MIJA_LIVE=1 빌드는 C5·C6까지 본다. Chrome 경로는 CHROME_PATH에 넣는다.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { busanWeeks, matchTeams, readDuo } from '../src/duo.mjs'
import { FEED_URL, kstSunday } from '../src/live-feed.mjs'
import { KEY } from '../src/remember.mjs'

const { chromium } = await import('playwright').catch(() => import('playwright-core'))
const HOUR = 3_600_000
const WEEK = 7 * 24 * HOUR
const SITE = 'http://mija.test/'
const INVITE = '#duo=1_c_11___u'
const RESULT = INVITE + '_t_8___u'
const NAME = '비밀이름'
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const html = read('../dist/index.html')
const data = JSON.parse(html.match(/<script id="payload" type="application\/json">(.*?)<\/script>/s)[1])
const camps = JSON.parse(read('../data/camps.json'))
const isLive = html.includes('id="live"')
const iso = (ms) => new Date(ms).toISOString()
const profile = { names: [NAME], weights: ['11'], gear: 'camper', height: '', length: '', vehicle: 'unknown' }
const saved = JSON.stringify({ version: 1, profile })

function sameFeed() {
  const { weeks, captured, answers } = data
  const checked = Date.parse(captured) + HOUR
  const state = kstSunday(new Date(checked)) === weeks[0] ? 'ok' : 'pending'
  return { version: 1, state, checked: iso(checked), captured, weeks, answers }
}
// 최신 주의 답변을 한 주 뒤로 옮긴다.
function nextFeed() {
  const [latest, , , oldest] = data.weeks
  const week = iso(Date.parse(latest) + WEEK).slice(0, 10)
  const noon = Date.parse(week + 'T03:00:00Z')
  const fresh = data.answers
    .filter((row) => row.week === latest)
    .map((row) => ({ ...row, week, at: iso(Date.parse(row.at) + WEEK) }))
  return {
    version: 1,
    state: 'ok',
    checked: iso(noon + HOUR),
    captured: iso(noon),
    weeks: [week, ...data.weeks.slice(0, 3)],
    answers: [...fresh, ...data.answers.filter((row) => row.week !== oldest)],
  }
}
const matchesOf = (hash, feed = data) => {
  const { a, b } = readDuo(hash)
  return matchTeams({ ...feed, camps }, a, b)
}
function scoreOf(feed) {
  const { before, after } = busanWeeks({ ...feed, camps }, matchesOf(RESULT, feed))
  return [before.count + '건', after.count + '건']
}
const same = sameFeed()
const next = nextFeed()
const reply = (value) => (route) =>
  route.fulfill({
    contentType: 'text/plain',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(value),
  })

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })

async function visitor({ stored = false, feed = same, hold = false } = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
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
  const count = { loads: 0, retries: 0 }
  let respond = hold ? null : reply(feed)
  const answer = (route) => respond(route).catch(() => {}) // 이미 취소된 요청
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin + '/' === SITE) {
      if (!['/', '/index.html'].includes(url.pathname)) return route.fulfill({ status: 404 })
      count.loads++
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    }
    requests.push(route.request())
    if (url.href !== FEED_URL) return route.abort()
    if (respond) return answer(route)
    waiting.push(route)
  })
  // OS 클립보드 대신 배열에 남긴다.
  await context.addInitScript(() => {
    const clip = (window.testClip = { mode: 'ok', texts: [], release: null })
    const writeText = (text) => {
      clip.texts.push(text)
      if (clip.mode === 'fail') return Promise.reject(new DOMException('denied', 'NotAllowedError'))
      return clip.mode === 'hold' ? new Promise((done) => (clip.release = done)) : Promise.resolve()
    }
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.clock.install({ time: new Date(Date.parse(feed.checked) + HOUR) })

  const stage = (name) => page.locator(`.duo[data-stage="${name}"]`).waitFor()
  async function settled() {
    if (isLive && respond) await page.locator('#live-time').filter({ hasText: '최근 확인' }).waitFor({ state: 'attached' })
  }
  async function press(selector) {
    const el = page.locator(selector) // 같은 버튼이 둘이면 실패한다
    await el.waitFor()
    await el.focus()
    assert.ok(await el.evaluate((node) => node === document.activeElement), selector + ' 초점')
    await page.keyboard.press('Enter')
  }
  return {
    context, page, count, stage, press,
    async use(value) {
      respond = value
      await Promise.all(waiting.splice(0).map(answer))
    },
    async visit(url) {
      await page.goto(url)
      await settled()
    },
    async reload() {
      await page.reload()
      await settled()
    },
    async start() {
      if (!(await page.locator('.duo-open').isVisible())) await press('.to-seven')
      await press('.duo-open')
      await stage('start')
    },
    async submit(kg) {
      await page.locator('#duo-weight-1').fill(kg)
      await page.locator('#duo-weight-1').press('Enter')
    },
    async follow(hash) {
      await page.evaluate((value) => (location.hash = value), hash)
      await page.waitForFunction((value) => document.getElementById('duo-url')?.value.endsWith(value), hash)
    },
    async close() {
      await page.keyboard.press('Escape')
      await page.waitForFunction(() => !document.getElementById('modal').open && !location.hash)
    },
    async copy() {
      await press('[data-duo="copy"]')
      await page.locator('#duo-copy-status:not(:empty)').waitFor()
      const text = await page.evaluate(() => window.testClip.texts.at(-1))
      assert.equal(text, await page.locator('#duo-url').inputValue())
      return text
    },
    storage: () => page.evaluate(() => JSON.stringify(localStorage)),
    title: (text) => page.locator('#duo-live-title').filter({ hasText: text }).waitFor(),
    numbers: () => page.locator('.duo-numbers strong').allTextContents(),
    score: () => page.locator('.duo-score b').allTextContents(),
    groups: () =>
      page.locator('.duo-group').evaluateAll((all) =>
        Object.fromEntries(
          all.map((el) => [el.dataset.state, [...el.querySelectorAll('[data-camp]')].map((row) => row.dataset.camp)]),
        ),
      ),
    check() {
      assert.deepEqual(errors, [])
      assert.equal(requests.length, isLive ? count.loads + count.retries : 0, '외부 요청 수')
      for (const request of requests) {
        assert.equal(request.url(), FEED_URL)
        assert.equal(request.method(), 'GET')
        assert.equal(request.postData(), null)
        assert.equal(request.headers().referer, undefined)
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
  await scenario('C1·C2 초대와 답장이 두 브라우저를 오간다', async (join) => {
    const owner = await join({ stored: true })
    await owner.visit(SITE + '?from=secret')
    const before = await owner.storage()
    await owner.start()
    const invite = await owner.copy()
    const { origin, search, hash } = new URL(invite)
    assert.deepEqual([origin + '/', search, hash], [SITE, '', INVITE])
    assert.ok(!(await owner.page.locator('.duo').innerText()).includes(NAME))

    const friend = await join()
    await friend.visit(invite)
    await friend.stage('editB')
    await friend.submit('8')
    await friend.stage('result')
    assert.deepEqual(await friend.numbers(), ['7번', '6번'])
    const answer = await friend.copy()
    assert.equal(answer, invite + RESULT.slice(INVITE.length))
    assert.equal(await friend.page.evaluate(() => location.hash), '')
    assert.equal(await friend.storage(), '{}')

    await owner.visit(answer)
    await owner.page.locator('.duo.is-returned').waitFor()
    assert.deepEqual(await owner.numbers(), ['7번', '6번'])
    assert.deepEqual(await owner.score(), scoreOf(data))
    if (data.weeks[0] === '2026-12-27') assert.deepEqual(await owner.score(), ['4건', '6건'])
    await owner.reload()
    await owner.stage('result')
    await owner.close()
    await owner.reload()
    assert.equal(await owner.page.locator('#modal').evaluate((el) => el.open), false)

    await owner.follow(RESULT)
    await owner.follow('#duo=1_t_8___u_t_9___u') // 열린 채 다른 링크
    await owner.page.evaluate((value) => (location.hash = value), RESULT + '_x')
    await owner.stage('broken')
    assert.equal(await owner.page.locator('#duo-url').count(), 0)
    await owner.press('[data-duo="restart"]')
    await owner.stage('start')
    assert.equal(await owner.copy(), invite)
    assert.equal(await owner.page.evaluate(() => location.hash), '')
    assert.equal(await owner.storage(), before)
  })

  await scenario('C3·C4 잘못된 입력을 고치고 판정을 구별한다', async (join) => {
    const user = await join()
    const { page } = user
    await user.visit(SITE + INVITE)
    await user.submit('0')
    await page.locator('#duo-error:not(:empty)').waitFor()
    assert.equal(await page.locator('#duo-weight-1').getAttribute('aria-invalid'), 'true')
    assert.equal(await page.evaluate(() => document.activeElement.id), 'duo-weight-1')
    await user.submit('15')
    await user.stage('result')
    assert.ok((await user.groups()).single.includes('01'))
    assert.equal(await page.locator('.duo-port li').nth(1).locator('.duo-tag.block').count(), 1)
    await user.press('[data-duo="editB"]')
    await user.submit('8')
    await user.stage('result')
    assert.deepEqual(await user.numbers(), ['7번', '6번'])

    await user.press('[data-duo="editB"]')
    await page.locator('#duo-count').selectOption('2')
    await page.locator('#duo-weight-2').fill('3')
    await page.locator('[name="gear"][value="camper"]').focus()
    await page.keyboard.press('Space')
    await page.locator('#duo-vehicle').waitFor()
    assert.equal(await page.evaluate(() => document.activeElement.value), 'camper')
    assert.equal(await page.locator('#duo-weight-2').inputValue(), '3')
    await user.submit('8')
    await user.stage('result')
    assert.equal(new URL(await user.copy()).hash, INVITE + '_c_8-3___u')

    // 번호 후보, 둘 다 가능하지만 번호 모름, 확인 필요, 한 팀만, 모두 제한
    for (const [hash, known] of [
      [RESULT, { '01': 'pair', '07': 'single', '02': 'block' }],
      ['#duo=1_t_8___u_t_8___u', { '07': 'both', 16: 'check' }],
      ['#duo=1_t_8___u_t_15___u', { '01': 'single' }],
      ['#duo=1_t_8___u_t_8-3___u', { '07': 'check' }],
    ]) {
      await user.follow(hash)
      const shown = await user.groups()
      const expected = Object.groupBy(matchesOf(hash), ({ state }) => state)
      assert.deepEqual(
        shown,
        Object.fromEntries(Object.entries(expected).map(([state, list]) => [state, list.map(({ camp }) => camp.key)])),
      )
      for (const [key, state] of Object.entries(known)) assert.ok(shown[state]?.includes(key), `${hash} ${key} ${state}`)
    }
  })

  await scenario('C7 복사 실패와 늦은 완료를 다른 창에 섞지 않는다', async (join) => {
    const user = await join({ stored: true })
    const { page } = user
    const mode = (value) => page.evaluate((v) => (window.testClip.mode = v), value)
    await user.visit(SITE)
    await user.start()
    await mode('fail')
    const url = await user.copy()
    await page.locator('#duo-url').waitFor()
    assert.equal(new URL(url).hash, INVITE)
    await user.close()

    await user.start()
    await mode('hold')
    await user.press('[data-duo="copy"]')
    await page.waitForFunction(() => window.testClip.release)
    await user.close()
    await user.start()
    await page.evaluate(() => window.testClip.release())
    assert.equal(await page.locator('#duo-copy-status').textContent(), '')
    assert.equal(await page.locator('#duo-url').isVisible(), false)
    await mode('ok')
    assert.equal(await user.copy(), url)
  })

  await scenario('C8 좁은 화면과 PC에서 넘치지 않고 키보드로 쓴다', async (join) => {
    const user = await join()
    const { page } = user
    await user.visit(SITE)
    await user.start()
    await user.close()
    await page.waitForFunction(() => document.activeElement.matches('.duo-open'))
    await user.start()
    for (const [name, hash] of [['start'], ['editB', INVITE], ['result', RESULT], ['broken', RESULT + '_x']]) {
      if (hash) await page.evaluate((value) => (location.hash = value), hash)
      await user.stage(name)
      if (name === 'editB') {
        const order = []
        for (let i = 0; i < 12 && order.at(-1) !== 'sample'; i++) {
          await page.keyboard.press('Tab')
          const at = await page.evaluate(() => {
            const el = document.activeElement
            return el.closest('.duo') && (el.dataset.duo || el.name || el.type)
          })
          if (at) order.push(at)
        }
        assert.deepEqual(order, ['editA', 'gear', 'count', 'weight', 'height', 'cancel', 'submit', 'sample'])
      }
      await page.locator('.duo').evaluate((el) => el.querySelectorAll('details').forEach((item) => (item.open = true)))
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: 844 })
        const wide = await page.evaluate(() => {
          const modal = document.getElementById('modal')
          const box = modal.getBoundingClientRect()
          const outside = [...modal.querySelectorAll('.duo button,.duo a,.duo select,.duo [type=text],.duo summary')]
            .filter((el) => el.getBoundingClientRect().left < box.left - 1 || el.getBoundingClientRect().right > box.right + 1)
            .map((el) => el.textContent || el.id)
          if (modal.scrollWidth > modal.clientWidth) outside.push('창')
          if (document.documentElement.scrollWidth > innerWidth) outside.push('문서')
          return outside
        })
        assert.deepEqual(wide, [], `${name} ${width}px`)
      }
    }
  })

  if (isLive) {
    await scenario('C6 지연·오류·새 주 적용에도 초안을 지킨다', async (join) => {
      const user = await join({ feed: next, hold: true })
      const { page } = user
      await user.visit(SITE + INVITE)
      await page.locator('#duo-weight-1').fill('8.5')
      await page.evaluate(() => (window.kept = document.getElementById('duo-weight-1')))
      const draft = async () =>
        assert.deepEqual(await page.evaluate(() => [window.kept.isConnected, window.kept.value]), [true, '8.5'])
      await page.clock.fastForward(2_100)
      await user.title('확인이 늦어지고')
      await page.clock.fastForward(10_000)
      await user.title('응답이 없어')
      await draft()
      user.count.retries++
      await user.press('[data-duo="retry"]')
      await user.title('최신 자료를 확인하고')
      await user.use((route) => route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } }))
      await user.title('불러오지 못했어요')
      await draft()
      await user.use(reply(next))
      user.count.retries++
      await user.press('[data-duo="retry"]')
      await user.title('새 자료가 도착')
      await draft()
      await user.press('[data-duo="apply"]')
      await page.locator('[data-duo="apply"]').waitFor({ state: 'detached' })
      await draft()
      await user.submit('8')
      await user.stage('result')
      assert.deepEqual(await user.score(), scoreOf(next))
    })

    await scenario('C5 열린 결과는 적용을 눌러야 새 주로 바뀐다', async (join) => {
      const user = await join({ feed: next, hold: true })
      await user.visit(SITE + RESULT)
      await user.stage('result')
      assert.deepEqual(await user.score(), scoreOf(data))
      await user.use(reply(next))
      await user.title('새 자료가 도착')
      assert.deepEqual(await user.score(), scoreOf(data))
      await user.press('[data-duo="apply"]')
      await user.page.locator('[data-duo="apply"]').waitFor({ state: 'detached' })
      await user.stage('result')
      assert.deepEqual(await user.score(), scoreOf(next))
      if (data.weeks[0] === '2026-12-27') assert.deepEqual(await user.score(), ['6건', '6건'])
      assert.deepEqual(await user.numbers(), ['7번', '6번'])
      assert.equal(await user.page.evaluate(() => location.hash), RESULT)
    })
  }
} finally {
  await browser.close()
}
