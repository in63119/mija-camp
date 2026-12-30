// 빌드한 dist/index.html의 친구 창을 검사한다. 모든 요청을 가로채므로 외부 네트워크를 쓰지 않는다.
// 정적 빌드는 C1~C4·C7~C10, MIJA_LIVE=1 빌드는 C10 대신 C5·C6을 본다.
// Chrome 경로는 CHROME_PATH나 CHROME에 넣는다. 없으면 Mac 기본 위치를 찾는다.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { busanWeeks, limited, matchTeams, readDuo } from '../src/duo.mjs'
import { FEED_URL, kstSunday } from '../src/live-feed.mjs'
import { KEY } from '../src/remember.mjs'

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
      assert.ok(!(await page.locator('.duo').innerHTML()).includes('file:'))
      assert.deepEqual(await page.evaluate(() => window.testClip.texts), [])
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
