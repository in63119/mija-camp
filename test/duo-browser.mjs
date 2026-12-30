// 빌드한 dist/index.html의 친구 창을 검사한다. 모든 요청을 가로채므로 외부 네트워크를 쓰지 않는다.
// 정적 빌드는 C1~C4·C7~C10, MIJA_LIVE=1 빌드는 C10 대신 C5·C6을 본다.
// 'v3 C번호'는 친구 흐름 v3의 요구 번호이고, 앞의 C1~C10과 다른 번호다.
// Chrome 경로는 CHROME_PATH나 CHROME에 넣는다. 없으면 Mac 기본 위치를 찾는다.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { busanWeeks, limited, matchTeams, readDuo } from '../src/duo.mjs'
import { FEED_URL, kstSunday } from '../src/live-feed.mjs'
import { KEY } from '../src/remember.mjs'
import { reminder } from '../src/revisit.mjs'

const { chromium } = await import('playwright').catch(() => import('playwright-core'))
const HOUR = 3_600_000
const WEEK = 7 * 24 * HOUR
const SITE = 'http://mija.test/'
const INVITE = '#duo=1_c_11___u'
const RESULT = INVITE + '_t_8___u'
const LARGE = '#duo=1_c_15__5.5_l_c_15__5.5_l'
const LOCAL = new URL('../dist/index.html', import.meta.url)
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

const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || process.env.CHROME || (existsSync(macChrome) ? macChrome : undefined),
})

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
    if (url.protocol === 'blob:') return route.continue() // 페이지가 만든 일정 파일
    if (url.origin + '/' === SITE) {
      if (!['/', '/index.html'].includes(url.pathname)) return route.fulfill({ status: 404 })
      count.loads++
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    }
    // 파일로 열 때는 빌드한 문서 하나만 읽게 한다.
    if (url.protocol === 'file:') return url.pathname === LOCAL.pathname ? route.continue() : route.abort()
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

// 스크롤하지 않은 창에서 제목 줄과 아래 끝 사이에 온전히 보이지 않는 요소를 모은다.
async function assertFirstScreen(page, selectors, label) {
  const seen = await page.evaluate((list) => {
    const modal = document.getElementById('modal')
    const top = modal.querySelector('.pophead').getBoundingClientRect().bottom
    const limit = Math.min(innerHeight, modal.getBoundingClientRect().bottom)
    const cut = list.flatMap((selector) => {
      const all = [...modal.querySelectorAll(selector)]
      if (!all.length) return [selector + ' 없음']
      return all.flatMap((el) => {
        const box = el.getBoundingClientRect()
        const whole = box.height > 0 && box.top >= top - 1 && box.bottom <= limit + 0.5
        return whole ? [] : [`${selector} ${box.top}~${box.bottom} / ${top}~${limit}`]
      })
    })
    return { scroll: modal.scrollTop, cut }
  }, selectors)
  assert.deepEqual(seen, { scroll: 0, cut: [] }, label)
}
// 스크롤하거나 초점을 옮기지 않은 채, 고정된 줄이나 다른 요소에 덮인 곳을 모은다.
async function assertUncovered(page, selectors, label) {
  const covered = await page.evaluate(
    (list) =>
      list.flatMap((selector) => {
        const el = document.querySelector(selector)
        const box = el.getBoundingClientRect()
        return [box.top + 2, box.top + box.height / 2, box.bottom - 2].flatMap((y) => {
          const at = document.elementFromPoint(box.left + box.width / 2, y)
          return el.contains(at) ? [] : [`${selector} ${y}: ${at?.outerHTML.slice(0, 80)}`]
        })
      }),
    selectors,
  )
  assert.deepEqual(covered, [], label)
}

try {
  await scenario('v3 C4 두 번호와 첫 버튼, 초대 입력의 제출이 첫 화면에 온전하다', async (join) => {
    for (const [width, height] of [[320, 568], [360, 640], [390, 844], [768, 1024], [1366, 768]]) {
      const size = `${width}×${height}`
      const friend = await join()
      await friend.page.setViewportSize({ width, height })
      await friend.visit(SITE + INVITE)
      await friend.stage('editB')
      const entry = ['#duo-weight-1', '#duo-form [type="submit"]']
      await assertFirstScreen(friend.page, entry, '초대 ' + size)
      await assertUncovered(friend.page, entry, '초대 가림 ' + size)
      const free = await friend.page.locator('#duo-weight-1').evaluate((el) => {
        el.focus()
        el.scrollIntoView({ block: 'nearest' })
        const box = el.getBoundingClientRect()
        const at = document.elementFromPoint(box.left + box.width / 2, box.bottom - 2)
        return at === el
      })
      assert.ok(free, '체중 칸이 제출 버튼에 가리지 않는다 ' + size)
      await friend.submit('8')
      await friend.stage('result')
      assert.deepEqual(await friend.numbers(), ['7번', '6번'])
      await assertFirstScreen(friend.page, ['.duo-numbers strong', '[data-duo="copy"]'], '새 결과 ' + size)

      const owner = await join()
      await owner.page.setViewportSize({ width, height })
      await owner.visit(SITE + RESULT)
      await owner.page.locator('.duo.is-returned').waitFor()
      assert.deepEqual(await owner.numbers(), ['7번', '6번'])
      await assertFirstScreen(owner.page, ['.duo-numbers strong', '.duo-seats .duo-book'], '복귀 ' + size)
      for (const { page } of [friend, owner]) {
        const below = await page.evaluate(() => {
          const numbers = document.querySelector('.duo-numbers')
          return ['.duo-teams', '.duo-weekly', '.duo-rules'].every(
            (selector) =>
              numbers.compareDocumentPosition(document.querySelector(selector)) & Node.DOCUMENT_POSITION_FOLLOWING,
          )
        })
        assert.ok(below, '조건·주간 변화·상세는 번호 뒤 ' + size)
      }
    }
  })

  await scenario('v3 C5 보낼 문구가 링크와 같고 이름·미리 보기 값을 담지 않는다', async (join) => {
    const copyMessage = async (user) => {
      await user.press('#duo-message-more')
      await user.press('[data-duo="copy-message"]')
      await user.page.locator('#duo-message-status:not(:empty)').waitFor()
      const text = await user.page.evaluate(() => window.testClip.texts.at(-1))
      assert.equal(text, await user.page.locator('#duo-message').inputValue())
      assert.equal(text.split('\n').at(-1), await user.page.locator('#duo-url').inputValue())
      assert.ok(!text.includes(NAME))
      return text
    }
    const owner = await join({ stored: true })
    await owner.visit(SITE)
    await owner.start()
    const invite = await copyMessage(owner)
    assert.ok(invite.includes('캠핑카 · 1마리 · 11kg') && invite.endsWith(SITE + INVITE))
    await owner.press('[data-duo="sample"]')
    await owner.stage('result')
    assert.equal(await owner.page.locator('#duo-message').count(), 0)
    assert.equal(await owner.page.locator('.duo-tried').count(), 1)

    const guest = await join()
    await guest.visit(SITE + INVITE)
    await guest.press('[data-duo="sample"]')
    for (const user of [owner, guest]) {
      const previewOnly = async () => {
        await user.stage('result')
        assert.equal(await user.page.locator('.duo-tried').count(), 1)
        const exports =
          '[data-duo="copy"], [data-duo="copy-message"], [data-duo="remind"], #duo-url, #duo-message, #duo-remind, #duo-date, .duo-local'
        assert.equal(await user.page.locator(exports).count(), 0)
        assert.ok(!(await user.page.locator('.duo').innerHTML()).includes('#duo='))
      }
      await previewOnly()
      await user.press('[data-duo="editB"]')
      assert.equal(await user.page.locator('#duo-weight-1').inputValue(), '')
      await user.press('[data-duo="cancel"]')
      await previewOnly()
      // 상대 조건만 고쳐도 미리 보기 값은 그대로다.
      await user.press('[data-duo="editA"]')
      await user.submit('10')
      await previewOnly()
      // 직접 넣은 8kg은 실제 조건이다.
      await user.press('[data-duo="editB"]')
      await user.submit('8')
      await user.stage('result')
      assert.equal(await user.page.locator('.duo-tried').count(), 0)
      assert.equal(await user.copy(), SITE + '#duo=1_c_10___u_t_8___u')
      assert.equal(await user.page.locator('#duo-message, #duo-date').count(), 2)
    }

    const friend = await join()
    const { page } = friend
    await friend.visit(SITE + INVITE)
    await friend.submit('8')
    await friend.stage('result')
    const answer = await copyMessage(friend)
    for (const part of ['캠핑카 · 1마리 · 11kg', '텐트 · 1마리 · 8kg', 'A 7번, B 6번']) assert.ok(answer.includes(part), part)
    assert.ok(answer.endsWith(SITE + RESULT))

    // 늦게 끝난 복사는 고친 결과에 나타나지 않는다.
    await page.evaluate(() => (window.testClip.mode = 'hold'))
    await friend.press('[data-duo="copy-message"]')
    await page.waitForFunction(() => window.testClip.release)
    await friend.press('[data-duo="editB"]')
    await friend.submit('9')
    await friend.stage('result')
    await page.evaluate(() => window.testClip.release())
    assert.equal(await page.locator('#duo-message-status').textContent(), '')
    const changed = await page.locator('#duo-message').inputValue()
    assert.ok(changed.includes('9kg') && !changed.includes('8kg') && changed.endsWith(INVITE + '_t_9___u'))
  })

  await scenario('v3 C6·C7 고른 날짜와 지금 조건으로만 일정 파일을 받는다', async (join) => {
    const user = await join()
    const { page } = user
    await user.visit(SITE + RESULT)
    await user.stage('result')
    const now = new Date('2027-03-01T03:02:00Z') // 한국 시각 낮 12시 2분
    await page.clock.setFixedTime(now)
    const downloads = []
    page.on('download', (file) => downloads.push(file))
    const date = page.locator('#duo-date')
    const receive = async (day, hash) => {
      await date.fill(day)
      const [file] = await Promise.all([page.waitForEvent('download'), user.press('[data-duo="remind"]')])
      assert.equal(file.suggestedFilename(), 'mija-camping-reminder.ics')
      const text = readFileSync(await file.path(), 'utf8')
      assert.equal(text, reminder(day, SITE + hash, now))
      return text
    }
    assert.equal(await date.isVisible(), false)
    await user.press('#duo-remind-more')
    const reject = async (day, words) => {
      await date.fill(day)
      await user.press('[data-duo="remind"]')
      assert.match(await page.locator('#duo-remind-error').textContent(), words)
      assert.equal(await date.getAttribute('aria-invalid'), 'true')
    }
    await reject('', /골라 주세요/)
    await reject('2027-03-01', /내일 이후/)
    assert.equal(downloads.length, 0)

    assert.match(await receive('2027-03-10', RESULT), /DTSTART:20270309T000000Z/)
    assert.equal(await page.locator('#duo-remind-error').textContent(), '')
    assert.match(await page.locator('#duo-remind-status').textContent(), /2027\.03\.09 09:00/)
    // 전날 오전 9시가 지났으면 10분 뒤부터의 첫 5분 단위
    assert.match(await receive('2027-03-02', RESULT), /DTSTART:20270301T031500Z/)
    assert.match(await page.locator('#duo-remind-status').textContent(), /2027\.03\.01 12:15/)

    const clean = async () => {
      assert.equal(await page.locator('#duo-remind').evaluate((el) => el.open), false)
      assert.equal(await date.inputValue(), '')
      assert.equal(await page.locator('#duo-remind-status').textContent(), '')
    }
    await user.press('[data-duo="editB"]')
    await user.submit('9')
    await user.stage('result')
    await clean()
    await user.press('#duo-remind-more')
    await receive('2027-03-10', INVITE + '_t_9___u')
    const other = '#duo=1_t_8___u_t_9___u'
    await user.follow(other)
    await clean()
    await user.press('#duo-remind-more')
    await receive('2027-03-10', other)
    assert.equal(downloads.length, 4)
    assert.equal(await user.storage(), '{}')
  })

  await scenario('v3 C7 새 링크가 대기 중이면 이전 조건을 내보내거나 되살리지 않는다', async (join) => {
    const day = '2027-03-10'
    const waiting = async () => {
      const user = await join()
      const { page } = user
      // 앱보다 먼저 등록해 hashchange를 붙잡고, 만든 파일 수를 센다.
      await page.addInitScript(() => {
        window.heldHash = 0
        window.files = 0
        window.addEventListener(
          'hashchange',
          (e) => {
            window.heldHash++
            e.stopImmediatePropagation()
          },
          true,
        )
        const create = URL.createObjectURL.bind(URL)
        URL.createObjectURL = (blob) => {
          window.files++
          return create(blob)
        }
      })
      await user.visit(SITE + RESULT)
      await user.stage('result')
      await page.clock.setFixedTime(new Date('2027-03-01T03:02:00Z'))
      const arrive = async (hash) => {
        await page.evaluate((value) => (location.hash = value), hash)
        await page.waitForFunction(() => window.heldHash === 1)
      }
      const opened = async (hash) => {
        await page.waitForFunction((value) => document.getElementById('duo-url')?.value.endsWith(value), hash)
        assert.deepEqual(await page.evaluate(() => [window.testClip.texts, window.files]), [[], 0])
        assert.equal(await page.locator('#duo-date').inputValue(), '')
        assert.equal(await page.locator('#duo-remind').evaluate((el) => el.open), false)
        assert.equal(await user.copy(), SITE + hash)
      }
      return { ...user, arrive, opened }
    }
    // 다른 링크뿐 아니라 고치기 전의 링크를 다시 연 경우도 지금 화면과 조건이 다르다.
    for (const hash of ['#duo=1_c_10___u_t_7___u', RESULT])
      for (const action of ['copy', 'copy-message', 'remind']) {
        const user = await waiting()
        await user.press('[data-duo="editB"]')
        await user.submit('9')
        await user.stage('result')
        assert.equal(await user.page.evaluate(() => location.hash), '')
        if (action === 'copy-message') await user.press('#duo-message-more')
        if (action === 'remind') {
          await user.press('#duo-remind-more')
          await user.page.locator('#duo-date').fill(day)
        }
        await user.arrive(hash)
        await user.press(`[data-duo="${action}"]`)
        await user.opened(hash)
      }

    const user = await waiting()
    await user.press('#duo-remind-more')
    await user.page.locator('#duo-date').fill(day)
    await user.press('[data-duo="editB"]')
    await user.arrive('#duo=1_c_10___u_t_7___u')
    await user.press('[data-duo="cancel"]')
    await user.opened('#duo=1_c_10___u_t_7___u')
  })

  await scenario('v3 C8 수정을 취소하면 날짜와 펼친 곳이 남고, 조건이나 주소가 바뀌면 버린다', async (join) => {
    const user = await join()
    const { page } = user
    const day = '2027-03-10'
    const view = () =>
      page.evaluate(() => [
        document.getElementById('duo-date').value,
        document.getElementById('duo-remind').open,
        document.getElementById('duo-weekly-more').parentElement.open,
      ])
    const choose = async () => {
      await user.press('#duo-remind-more')
      await user.press('#duo-weekly-more')
      await page.locator('#duo-date').fill(day)
    }
    await user.visit(SITE + RESULT)
    await user.stage('result')
    await choose()
    for (const team of ['editB', 'editA']) {
      await user.press(`[data-duo="${team}"]`)
      await page.locator('#duo-weight-1').fill('9')
      await user.press('[data-duo="cancel"]')
      await user.stage('result')
      assert.deepEqual(await view(), [day, true, true], team)
      assert.equal(await page.locator('#duo-url').inputValue(), SITE + RESULT)
    }
    await user.press('[data-duo="editB"]')
    await user.submit('9')
    await user.stage('result')
    assert.deepEqual(await view(), ['', false, false])

    await choose()
    await user.press('[data-duo="editB"]')
    await user.follow('#duo=1_t_8___u_t_9___u')
    assert.deepEqual(await view(), ['', false, false])
    // 새 링크에서 고치다 취소해도 이전 링크의 날짜가 돌아오지 않는다.
    await user.press('[data-duo="editB"]')
    await user.press('[data-duo="cancel"]')
    await user.stage('result')
    assert.deepEqual(await view(), ['', false, false])
  })

  // 실제 BFCache가 아니라 persisted pageshow만 흉내 낸다.
  await scenario('v3 C8 뒤로 돌아온 결과에 이전 복사 안내가 남지 않는다', async (join) => {
    const day = '2027-03-10'
    for (const [action, id] of [['copy', 'duo-copy-status'], ['copy-message', 'duo-message-status']]) {
      const user = await join()
      const { page } = user
      await user.visit(SITE + RESULT)
      await user.stage('result')
      for (const more of ['message', 'remind', 'weekly']) await user.press(`#duo-${more}-more`)
      await page.locator('#duo-date').fill(day)
      await page.evaluate(() => (window.kept = document.querySelector('.duo')))

      const copy = () => user.press(`[data-duo="${action}"]`)
      const says = (text) => page.locator('#' + id).filter({ hasText: text }).waitFor()
      const mode = (value) => page.evaluate((v) => Object.assign(window.testClip, { mode: v, release: null }), value)
      const writes = () => page.evaluate(() => window.testClip.texts.length)
      const clean = async (label) =>
        assert.deepEqual(
          await page.evaluate(() => [
            document.getElementById('duo-copy-status').textContent,
            document.getElementById('duo-message-status').textContent,
            document.getElementById('duo-date').value,
            ...['message', 'remind', 'weekly'].map((name) => document.getElementById(`duo-${name}-more`).parentElement.open),
            window.kept.isConnected && document.getElementById('modal').open,
          ]),
          ['', '', day, true, true, true, true],
          `${action} ${label}`,
        )
      const back = async (label) => {
        // live-client는 캐시 복귀마다 공개 자료를 정확히 한 번 확인한다.
        const response = isLive && page.waitForResponse(FEED_URL)
        await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
        if (response) {
          user.count.retries++
          assert.equal(await (await response).finished(), null)
          await page.waitForFunction(() => document.querySelector('#live-title').textContent !== '최신 자료를 확인하고 있어요')
        }
        await clean(label)
      }

      await mode('hold')
      await copy()
      await says('복사 중이에요.')
      await back('보류 중 복귀')
      // 앞선 쓰기가 끝나지 않았으므로 새로 쓰지 않는다. 이 대기 안내도 다음 복귀 때 지운다.
      await copy()
      await says('앞선 복사가 끝난 뒤')
      assert.equal(await writes(), 1)
      await back('대기 중 복귀')
      await page.evaluate(() => window.testClip.release())
      await clean('늦은 완료')

      // 늦은 실패도 나타나지 않고, 복귀한 뒤 다시 누른 대기는 정상으로 끝난다.
      await mode('hold')
      await copy()
      await says('복사 중이에요.')
      await back('두 번째 보류 중 복귀')
      await page.evaluate(() => window.testClip.release(Promise.reject(new DOMException('denied', 'NotAllowedError'))))
      await clean('늦은 실패')
      assert.equal(await page.locator('#duo-url').isVisible(), false)
      await mode('hold')
      await copy()
      await says('복사 중이에요.')
      await back('세 번째 보류 중 복귀')
      await copy()
      await says('앞선 복사가 끝난 뒤')
      await page.evaluate(() => window.testClip.release())
      await says('이제 다시 복사할 수 있어요.')
      assert.equal(await writes(), 3)

      await mode('ok')
      await copy()
      await says('복사했어요. 아직 보내지 않았으니')
      assert.equal(await writes(), 4)
      await back('완료 뒤 복귀')
      await mode('fail')
      await copy()
      await says('복사 권한이 없어요.')
      await back('실패 뒤 복귀')
      await mode('ok')
      await copy()
      await says('복사했어요. 아직 보내지 않았으니')
      assert.equal(await writes(), 6)
    }
  })

  await scenario('v3 C9 주간 숫자 옆에서 최신 원문을 연다', async (join) => {
    const user = await join()
    await user.visit(SITE + RESULT)
    await user.stage('result')
    const source = user.page.locator('.duo-weekly > .duo-source')
    const { hash, search, origin } = new URL(await source.getAttribute('href'))
    assert.deepEqual([origin, search, hash], ['https://www.genrank.com', '', '#model-answers'])
    assert.match(await source.textContent(), /최신 원문/)
  })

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
    // 부산항의 첫 결과는 스크롤하지 않아도 답장 버튼까지 보이고, 자세한 주의는 아래 목록에 남는다.
    const first = await friend.page.evaluate(() => ({
      scroll: document.getElementById('modal').scrollTop,
      bottom: document.querySelector('[data-duo="copy"]').getBoundingClientRect().bottom,
      limit: Math.min(innerHeight, document.getElementById('modal').getBoundingClientRect().bottom),
    }))
    assert.equal(first.scroll, 0)
    assert.ok(first.bottom <= first.limit, '첫 화면의 답장 버튼 ' + JSON.stringify(first))
    assert.equal(await friend.page.locator('.duo-seats .duo-cautions').count(), 0)
    assert.equal(await friend.page.locator('[data-camp="01"] .duo-cautions').count(), 1)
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

    // 번호 후보, 둘 다 가능하지만 번호 모름, 확인 필요, 한 팀 제한·다른 팀 확인 필요, 한 팀만, 모두 제한
    const groupOf = (match) => (match.state === 'check' && limited(match) ? 'limited' : match.state)
    for (const [hash, known] of [
      [RESULT, { '01': 'pair', '07': 'single', '02': 'block' }],
      ['#duo=1_t_8___u_t_8___u', { '07': 'both', 16: 'check' }],
      ['#duo=1_t_8___u_t_15___u', { '01': 'single' }],
      ['#duo=1_t_8___u_t_8-3___u', { '07': 'check' }],
      ['#duo=1_c_8___u_c_8.1___u', { '07': 'limited' }],
    ]) {
      await user.follow(hash)
      const shown = await user.groups()
      const expected = Object.groupBy(matchesOf(hash), groupOf)
      assert.equal(Object.values(shown).flat().length, 32)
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
        if (name === 'result') {
          const sizes = await page
            .locator('.duo-numbers strong')
            .evaluateAll((all) => all.map((el) => parseFloat(getComputedStyle(el).fontSize)))
          assert.ok(sizes.length === 2 && sizes.every((size) => size >= 52), `7·6번 글자 크기 ${sizes}`)
        }
      }
    }

    // 세 자리 번호도 자기 칸 안에 있고, 주의문과 누를 곳이 온전하다.
    await user.follow(LARGE)
    assert.deepEqual(await user.numbers(), ['111번', '104번'])
    assert.match(await page.locator('.duo-seats .duo-cautions').innerText(), /104번은 공식 시설표와 배치도가 서로 달라요/)
    // getByRole은 접근성 트리에서 빠진 요소를 찾지 않는다.
    assert.equal(await page.locator('#duo-copy-status').textContent(), '')
    assert.equal(await page.getByRole('status').and(page.locator('#duo-copy-status')).count(), 1)
    await page.locator('.duo').evaluate((el) => el.querySelectorAll('details').forEach((item) => (item.open = true)))
    for (const width of [320, 360, 760, 768, 820]) {
      await page.setViewportSize({ width, height: 844 })
      const bad = await page.evaluate(() => {
        const found = []
        for (const strong of document.querySelectorAll('.duo-numbers strong')) {
          const range = document.createRange()
          range.selectNodeContents(strong)
          const text = range.getBoundingClientRect()
          const cell = strong.closest('li').getBoundingClientRect()
          if (!text.width || text.left < cell.left - 0.5 || text.right > cell.right + 0.5)
            found.push(`${strong.textContent} ${text.left}~${text.right} / ${cell.left}~${cell.right}`)
        }
        for (const el of document.querySelectorAll('.duo button,.duo a,.duo summary')) {
          if (!el.getClientRects().length) continue
          const { width, height } = el.getBoundingClientRect()
          if (width < 43.9 || height < 43.9) found.push(`${el.textContent.trim()} ${width}×${height}`)
        }
        return found
      })
      assert.deepEqual(bad, [], `황방산 ${width}px`)
    }
  })

  await scenario('C9 늦은 close가 새 링크를 지우지 않는다', async (join) => {
    const other = '#duo=1_t_8___u_t_9___u'
    for (const order of ['native', 'close', 'hashchange']) {
      const user = await join()
      const { page } = user
      // hashchange는 window가 대상이라 앱보다 먼저 등록해야 붙잡을 수 있다.
      await page.addInitScript((hold) => {
        const held = (window.held = [])
        for (const type of ['close', 'hashchange'])
          window.addEventListener(
            type,
            (e) => {
              if (!e.isTrusted) return
              held.push(type)
              if (hold) e.stopImmediatePropagation()
            },
            true,
          )
      }, order !== 'native')
      await user.visit(SITE + RESULT)
      await user.stage('result')
      // 닫자마자 같은 task에서 주소를 바꾼다. 실제 이벤트를 붙잡았다가 정한 순서로 다시 보낸다.
      await page.evaluate((hash) => {
        document.getElementById('modal').close()
        location.hash = hash
      }, other)
      await page.waitForFunction(() => window.held.includes('close') && window.held.includes('hashchange'))
      if (order !== 'native') {
        // 앱이 아직 두 이벤트를 받지 않아, 닫힌 창에 이전 결과가 그대로 있다.
        const before = await page.evaluate(() => ({
          open: document.getElementById('modal').open,
          body: document.querySelectorAll('.duo').length,
          url: document.getElementById('duo-url')?.value,
        }))
        assert.deepEqual(before, { open: false, body: 1, url: SITE + RESULT }, order + ' 이벤트 보류')
      }
      const send = (type) =>
        page.evaluate((name) => {
          const modal = document.getElementById('modal')
          if (name === 'close') modal.dispatchEvent(new Event('close'))
          else window.dispatchEvent(new HashChangeEvent('hashchange'))
          return { open: modal.open, body: document.querySelectorAll('.duo').length, hash: location.hash }
        }, type)
      const opened = { open: true, body: 1, hash: other }
      if (order === 'close') {
        assert.deepEqual(await send('close'), { open: false, body: 0, hash: other })
        assert.deepEqual(await send('hashchange'), opened)
      } else if (order === 'hashchange') {
        assert.deepEqual(await send('hashchange'), opened)
        assert.deepEqual(await send('close'), opened)
      }
      await page.waitForFunction((hash) => document.getElementById('duo-url')?.value.endsWith(hash), other)
      // 같은 주소의 이벤트가 겹쳐 와도 다시 그리지 않는다.
      await page.evaluate(() => (window.kept = document.querySelector('.duo')))
      assert.deepEqual(await send('hashchange'), opened)
      assert.equal(await page.evaluate(() => window.kept.isConnected), true)
    }
  })

  // 자료를 조회하지 않는 정적 빌드에서만 본다. 외부 요청이 하나라도 있으면 실패한다.
  if (!isLive)
    await scenario('C10 파일로 열면 복사할 링크를 만들지 않는다', async (join) => {
      const user = await join()
      const { page } = user
      await page.goto(LOCAL.href + RESULT)
      await user.stage('result')
      assert.equal(await page.locator('.duo-local').count(), 1)
      assert.equal(await page.locator('[data-duo="copy"], #duo-url').count(), 0)
      assert.equal(await page.locator('[data-duo="copy-message"], [data-duo="remind"], #duo-date').count(), 0)
      await user.press('#duo-remind-more')
      assert.match(await page.locator('#duo-remind .duo-remind-error').innerText(), /일정을 만들 수 없어요/)
      assert.ok(!(await page.locator('.duo').innerHTML()).includes('file:'))
      assert.deepEqual(await page.evaluate(() => window.testClip.texts), [])
    })

  if (isLive) {
    await scenario('v3 C8 새 자료를 적용해도 조건·링크·날짜가 맞고 늦은 복사가 섞이지 않는다', async (join) => {
      const user = await join({ feed: next, hold: true })
      const { page } = user
      await user.visit(SITE + RESULT)
      await user.stage('result')
      await user.press('#duo-remind-more')
      const day = await page.locator('#duo-date').getAttribute('min')
      await page.locator('#duo-date').fill(day)
      await page.evaluate(() => (window.testClip.mode = 'hold'))
      await user.press('[data-duo="copy"]')
      await page.waitForFunction(() => window.testClip.release)
      await user.use(reply(next))
      await user.title('새 자료가 도착')
      await user.press('[data-duo="apply"]')
      await page.locator('[data-duo="apply"]').waitFor({ state: 'detached' })
      assert.deepEqual(await user.score(), scoreOf(next))
      await page.evaluate(() => window.testClip.release())
      assert.equal(await page.locator('#duo-copy-status').textContent(), '')
      assert.equal(await page.locator('#duo-url').inputValue(), SITE + RESULT)
      assert.ok((await page.locator('#duo-message').inputValue()).endsWith(SITE + RESULT))
      assert.equal(await page.locator('#duo-remind').evaluate((el) => el.open), true)
      assert.equal(await page.locator('#duo-date').inputValue(), day)
    })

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
      // 누른 버튼이 사라진 뒤에도 초점이 창 안에 온전히 보여야 한다.
      const focus = await page.evaluate(() => {
        const el = document.activeElement
        const { top, bottom, height } = el.getBoundingClientRect()
        const modal = document.getElementById('modal').getBoundingClientRect()
        const visible = height > 0 && top >= Math.max(0, modal.top) && bottom <= Math.min(innerHeight, modal.bottom)
        return { id: el.id, visible }
      })
      assert.deepEqual(focus, { id: 'pop-title', visible: true })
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
      const title = await user.page.evaluate(() => {
        const { top, bottom } = document.getElementById('duo-weekly-title').getBoundingClientRect()
        const head = document.querySelector('#modal .pophead').getBoundingClientRect().bottom
        return { focus: document.activeElement.id, visible: top >= head - 1 && bottom <= innerHeight }
      })
      assert.deepEqual(title, { focus: 'duo-weekly-title', visible: true })
      if (data.weeks[0] === '2026-12-27') assert.deepEqual(await user.score(), ['6건', '6건'])
      assert.deepEqual(await user.numbers(), ['7번', '6번'])
      assert.equal(await user.page.evaluate(() => location.hash), RESULT)
    })
  }
} finally {
  await browser.close()
}
