import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { KEY } from '../src/remember.mjs'

const server = spawn(process.execPath, ['src/serve.mjs'], { env: { ...process.env, PORT: '0' } })
let browser
try {
  const url = (await once(server.stdout, 'data'))[0].toString().trim()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
  })
  const errors = []
  const requests = []
  async function profileContext(options = {}) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
      ...options,
    })
    context.setDefaultTimeout(5000)
    await context.route('**/*', (route) => {
      const request = route.request()
      if (request.url().startsWith('data:')) return route.continue()
      requests.push(request.method() + ' ' + decodeURIComponent(request.url()) + (request.postData() ?? ''))
      if (new URL(request.url()).origin === url) return route.continue()
      errors.push('외부 요청 ' + request.url())
      return route.abort()
    })
    return context
  }
  async function visit(context, init) {
    const page = await context.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    if (init) await page.addInitScript(init)
    await page.goto(url)
    await page.locator('.to-seven:not([disabled])').first().waitFor()
    return page
  }
  const stored = (p) => p.evaluate((key) => localStorage.getItem(key), KEY)
  const record = async (p) => JSON.parse(await stored(p))?.profile
  const header = (p) => p.locator('header .edit b').textContent()
  const showsHeader = (p, text) =>
    p.waitForFunction((t) => document.querySelector('header .edit b').textContent === t, text)
  const note = (p) => p.locator('#memory-note').innerText()
  const restored = (p) => p.evaluate(() => document.documentElement.hasAttribute('data-restored'))
  const openEdit = (p) => p.locator('header [data-do="profile"]').click()
  const apply = (p) => p.locator('#settings .primary').click()
  const closed = (p) => p.locator('#modal[open]').waitFor({ state: 'detached' })
  async function save(p, name, kg, keep = true) {
    await openEdit(p)
    await p.fill('#name0', name)
    await p.fill('#kg0', kg)
    await p.setChecked('#remember', keep)
    await apply(p)
  }
  const gear = (p, name) => p.locator(`main .gears [data-do="gear:${name}"]`).first().click()

  // C5: 기본 화면, 무동의, 동의 후 저장과 복원.
  const one = await profileContext()
  const a = await visit(one)
  assert.equal(await header(a), '미자 · 11kg')
  assert.match(await a.locator('#story-title').innerText(), /미자가 8번에서 멈췄어요/)
  assert.equal((await a.locator('#memory-note').boundingBox())?.height ?? 0, 0)
  assert.equal(await restored(a), false)
  await openEdit(a)
  assert.equal(await a.locator('#remember').isChecked(), false)
  assert.equal(await a.locator('[data-do="forget"]').count(), 0)
  await a.keyboard.press('Escape')
  // 모바일에서 잘못된 값·수정 안내와 포커스가 함께 보여야 한다.
  for (const [width, height, count] of [[320, 568, 1], [360, 640, 1], [390, 844, 4], [568, 320, 1]]) {
    await a.setViewportSize({ width, height })
    await openEdit(a)
    await a.click('#settings [data-do="count:' + count + '"]')
    for (let i = 0; i < count; i++) await a.fill('#kg' + i, '11')
    await a.fill('#name0', '가'.repeat(13))
    await apply(a)
    const visible = await a.evaluate(() => {
      const rect = (sel) => document.querySelector(sel).getBoundingClientRect()
      const field = rect('#name0'), error = rect('#validation')
      return document.activeElement.id === 'name0' && rect('.pophead').bottom <= field.top &&
        field.bottom <= error.top && error.bottom <= rect('dialog').bottom && error.height > 0
    })
    assert.ok(visible, width + ' 이름 오류와 입력칸이 함께 보여야 합니다')
    await a.fill('#name0', '콩이')
    await apply(a)
    await closed(a)
    assert.equal(await stored(a), null)
    await a.reload()
  }
  await a.setViewportSize({ width: 390, height: 844 })
  await save(a, '콩이', '10.50', false)
  assert.equal(await header(a), '콩이 · 10.50kg')
  assert.equal(await stored(a), null)
  await a.reload()
  assert.equal(await header(a), '미자 · 11kg')

  await save(a, '콩이', '10.50')
  assert.match(await note(a), /기억했어요/)
  assert.deepEqual(await record(a), {
    names: ['콩이'],
    weights: ['10.50'],
    gear: 'camper',
    height: '',
    length: '',
    vehicle: 'unknown',
  })
  await a.reload()
  await showsHeader(a, '콩이 · 10.50kg')
  assert.equal(await restored(a), true)
  assert.equal(await a.evaluate(() => document.activeElement === document.body), true)
  assert.match(await a.locator('#story-title').innerText(), /콩이가 8번에서 멈췄어요/)
  assert.match(await a.locator('.to-seven').innerText(), /콩이랑/)
  assert.match(await a.locator('.brand').innerText(), /미자는/)
  await a.locator('.to-seven').click()
  assert.match(await a.locator('#reveal-title').innerText(), /콩이가 못 가요/)

  // 취소와 예시는 저장값을 바꾸지 않고, 실제 장비 변경만 저장한다.
  const before = await stored(a)
  await openEdit(a)
  await a.fill('#kg0', '3')
  await a.keyboard.press('Escape')
  await closed(a)
  await a.locator('.personal-open').click()
  assert.match(await a.locator('#personal-condition').innerText(), /콩이 10\.50kg/)
  await a.locator('[data-do="example:8"]').click()
  assert.match(await a.locator('#personal-condition').innerText(), /미자 8kg/)
  assert.equal(await stored(a), before)
  await a.locator('[data-do="personal-apply"]').click()
  assert.equal(await stored(a), before)
  await a.keyboard.press('Escape')
  await closed(a)
  assert.equal(await header(a), '콩이 · 8kg')
  assert.match(await note(a), /이 탭에만/)
  await gear(a, 'tent')
  assert.equal(await stored(a), before, '예시에서 이미 선택한 텐트를 다시 눌러도 저장하면 안 됩니다')
  await a.click('[data-do=memory-close]')
  await gear(a, 'tent')
  assert.equal(await stored(a), before, '안내를 닫아도 예시의 장비는 저장되지 않아야 합니다')
  await gear(a, 'camper')
  assert.doesNotMatch(await note(a), /예시는/)
  assert.equal(await stored(a), before)
  await gear(a, 'tent')
  assert.deepEqual(await record(a), { ...JSON.parse(before).profile, gear: 'tent' })
  await a.reload()
  await showsHeader(a, '콩이 · 10.50kg')
  assert.equal(await a.locator('main [data-do="gear:tent"]').first().getAttribute('aria-pressed'), 'true')

  // 마릿수·장비를 바꿔 다시 그려도 입력과 동의가 남는다.
  await openEdit(a)
  await a.fill('#name0', '봄')
  await a.locator('#settings [data-do="count:2"]').click()
  await a.fill('#name1', '보리')
  await a.fill('#kg1', '.5')
  await a.locator('#settings [data-do="gear:camper"]').click()
  assert.deepEqual(
    await a.locator('.per-dog input').evaluateAll((els) => els.map((el) => el.value)),
    ['봄', '10.50', '보리', '.5'],
  )
  assert.equal(await a.locator('#remember').isChecked(), true)
  await a.fill('#name1', '<b>')
  await apply(a)
  assert.match(await a.locator('#validation').innerText(), /12자/)
  assert.equal(await a.evaluate(() => document.activeElement.id), 'name1')
  await a.fill('#name1', '보리')
  await a.fill('#kg1', '1,5')
  await apply(a)
  assert.match(await a.locator('#validation').innerText(), /소수점/)
  await a.fill('#kg1', '.5')
  await apply(a)
  assert.equal(await header(a), '봄·보리 · 2마리')

  // 체크 해제 후 적용하면 기록만 지운다.
  await openEdit(a)
  await a.uncheck('#remember')
  await apply(a)
  assert.equal(await stored(a), null)
  assert.equal(await header(a), '봄·보리 · 2마리')
  await gear(a, 'tent')
  assert.equal(await stored(a), null)

  // 저장값 지우기는 폼과 조건을 남긴다.
  await a.reload()
  await save(a, '콩이', '11')
  await openEdit(a)
  await a.locator('[data-do="forget"]').click()
  assert.equal(await stored(a), null)
  assert.match(await a.locator('#remember-note').innerText(), /지웠어요/)
  assert.equal(await a.locator('#remember').isChecked(), false)
  assert.equal(await a.locator('#name0').inputValue(), '콩이')
  assert.equal(await a.evaluate(() => document.activeElement.id), 'remember')
  await a.keyboard.press('Escape')
  await closed(a)
  console.log('PASS C5 동의 저장·복원·장비 갱신·해제·지우기, 취소와 예시 불변')

  // C7: 동의한 탭은 다른 탭의 최신값을 따르고 낡은 편집을 버린다.
  const stranger = await visit(one) // 저장값이 없을 때 열린 무동의 탭
  await save(a, '콩이', '11')
  const b = await visit(one)
  assert.equal(await header(b), '콩이 · 11kg')
  await openEdit(a)
  await a.fill('#kg0', '13')
  await save(b, '콩이', '9')
  await closed(a)
  await showsHeader(a, '콩이 · 9kg')
  assert.match(await note(a), /다른 탭/)
  assert.deepEqual((await record(a)).weights, ['9'])

  await a.locator('main [data-do="share"]').first().click()
  await a.locator('#save-card:enabled').waitFor()
  await openEdit(b)
  await b.locator('[data-do="forget"]').click()
  await closed(a)
  await showsHeader(a, '미자 · 11kg')
  assert.match(await note(a), /지워/)
  assert.equal(await stored(a), null)
  await b.keyboard.press('Escape')
  await closed(b)

  // storage 이벤트를 놓쳐도 저장 직전에 다시 확인한다.
  const mute = () => window.addEventListener('storage', (e) => e.stopImmediatePropagation(), true)
  await save(b, '콩이', '11')
  const muted = await visit(one, mute)
  await openEdit(muted)
  await muted.fill('#kg0', '13')
  await save(b, '콩이', '9')
  await apply(muted)
  await closed(muted)
  assert.deepEqual((await record(b)).weights, ['9'])
  assert.equal(await header(muted), '콩이 · 9kg')
  await openEdit(muted)
  await openEdit(b)
  await b.locator('[data-do="forget"]').click()
  await b.keyboard.press('Escape')
  await closed(b)
  await apply(muted)
  await closed(muted)
  assert.equal(await stored(b), null, '지운 기록을 낡은 편집이 되살렸어요')
  assert.equal(await header(muted), '미자 · 11kg')

  // 무동의 탭은 저장값을 따르지도, 고치거나 지우지도 않는다.
  await save(b, '콩이', '9')
  const kept = await stored(b)
  assert.equal(await header(stranger), '미자 · 11kg')
  await gear(stranger, 'tent')
  await openEdit(stranger)
  assert.equal(await stranger.locator('#remember').isChecked(), false)
  await stranger.fill('#kg0', '7')
  await apply(stranger)
  assert.equal(await stored(b), kept)
  const back = (p) =>
    p.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  await back(stranger)
  assert.equal(await header(stranger), '미자 · 11kg')
  assert.equal(await restored(stranger), false)
  // 무동의 탭에서 새로 동의하는 편집도 그사이 바뀐 값은 덮지 않는다.
  await openEdit(stranger)
  await stranger.check('#remember')
  await save(b, '콩이', '6')
  await apply(stranger)
  await closed(stranger)
  assert.match(await note(stranger), /적용하지 않았어요/)
  assert.deepEqual((await record(b)).weights, ['6'])

  // BFcache 복원 이벤트: 놓친 변경과 삭제를 다시 확인한다. 이벤트만 합성한다.
  const cached = await visit(one, mute)
  await save(b, '보리', '5')
  // 편집을 여는 동작도 최신값부터 확인하고, 달랐으면 열지 않는다.
  await openEdit(cached)
  await closed(cached)
  assert.equal(await header(cached), '보리 · 5kg')
  await save(b, '보리', '4')
  await back(cached)
  assert.equal(await header(cached), '보리 · 4kg')
  assert.equal(await restored(cached), true)
  assert.match(await note(cached), /다른 탭/)
  await b.evaluate((key) => localStorage.removeItem(key), KEY)
  await back(cached)
  assert.equal(await header(cached), '미자 · 11kg')
  assert.equal(await restored(cached), false)
  await one.close()
  console.log('PASS C7 두 탭 변경·삭제, 놓친 이벤트, 무동의 탭, BFcache 이벤트')

  // C6: 손상·버전·차단·쓰기·삭제 실패.
  for (const raw of ['{', '{"version":2,"profile":{}}']) {
    const context = await profileContext()
    await context.addInitScript(([key, value]) => {
      if (!location.protocol.startsWith('http')) return
      if (!sessionStorage.seeded) localStorage.setItem(key, value)
      sessionStorage.seeded = 1
    }, [KEY, raw])
    const p = await visit(context)
    assert.equal(await header(p), '미자 · 11kg')
    assert.match(await note(p), /읽을 수 없어/)
    assert.equal(await stored(p), raw)
    await p.locator('.to-seven').click()
    assert.equal(await p.locator('#result.pass').count(), 1)
    await save(p, '콩이', '9')
    await p.reload()
    assert.equal(await header(p), '콩이 · 9kg')
    await context.close()
  }
  const blocked = await profileContext()
  const c = await visit(blocked, () =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('denied', 'SecurityError')
      },
    }),
  )
  assert.equal(await note(c), '')
  await save(c, '콩이', '9')
  assert.equal(await header(c), '콩이 · 9kg')
  assert.match(await note(c), /저장하지 못했어요/)
  await blocked.close()

  // 저장·삭제 요청이 실제 반영된 다음 브라우저가 확인 읽기를 계속 차단한다.
  for (const operation of ['setItem', 'removeItem']) {
    const gated = await profileContext()
    const q = await visit(gated)
    if (operation === 'removeItem') await save(q, '모모', '9.235')
    await q.evaluate((key) => {
      const call = Storage.prototype[key]
      Storage.prototype[key] = function (...args) {
        call.apply(this, args)
        Storage.prototype.getItem = () => { throw new DOMException('blocked', 'SecurityError') }
      }
    }, operation)
    if (operation === 'setItem') {
      await save(q, '모모', '9.235')
      assert.match(await note(q), /저장 여부를 확인하지 못/)
      await openEdit(q)
      assert.equal(await header(q), '미자 · 11kg')
      assert.match(await note(q), /정보가 남아 있을 수/)
    } else {
      await openEdit(q)
      await q.click('[data-do=forget]')
      assert.match(await q.innerText('#remember-note'), /삭제 여부를 확인하지 못/)
      await apply(q)
      assert.match(await note(q), /삭제 여부를 확인하지 못/)
      await q.click('[data-do=memory-close]')
      await q.locator('main [data-do=share]').first().click()
      assert.equal(await q.locator('dialog[open]').count(), 0)
      assert.match(await note(q), /엽서를 열지 않았어요/)
    }
    await q.reload()
    assert.equal(await header(q), operation === 'setItem' ? '모모 · 9.235kg' : '미자 · 11kg')
    assert.equal(Boolean(await stored(q)), operation === 'setItem')
    await gated.close()
  }
  const uncertain = await profileContext()
  const x = await visit(uncertain, () => {
    const { getItem, setItem } = Storage.prototype
    let justWrote = false
    Storage.prototype.setItem = function (...args) {
      setItem.apply(this, args)
      justWrote = true
    }
    Storage.prototype.getItem = function (...args) {
      if (justWrote) {
        justWrote = false
        throw new DOMException('unavailable', 'SecurityError')
      }
      return getItem.apply(this, args)
    }
  })
  await save(x, '모모', '9.235')
  assert.match(await note(x), /저장 여부를 확인하지 못/)
  assert.doesNotMatch(await note(x), /이 탭에만/)
  assert.deepEqual((await record(x)).weights, ['9.235'])
  await x.reload()
  assert.equal(await header(x), '모모 · 9.235kg')
  await gear(x, 'tent')
  assert.match(await note(x), /저장 여부를 확인하지 못/)
  await openEdit(x)
  await x.click('[data-do=forget]')
  await x.reload()
  assert.equal(await stored(x), null)
  await uncertain.close()
  const failing = await profileContext()
  const d = await visit(failing)
  await save(d, '콩이', '9')
  const old = await stored(d)
  await d.evaluate(() => {
    window.attempts = 0
    const fail = () => {
      window.attempts++
      throw new DOMException('full', 'QuotaExceededError')
    }
    Storage.prototype.setItem = fail
    Storage.prototype.removeItem = fail
  })
  await gear(d, 'tent')
  assert.match(await note(d), /장비 변경을 저장하지 못했어요/)
  assert.equal(await d.evaluate(() => window.attempts), 1)
  await save(d, '콩이', '8')
  assert.match(await note(d), /저장하지 못했어요/)
  assert.equal(await header(d), '콩이 · 8kg')
  await openEdit(d)
  await d.uncheck('#remember')
  await apply(d)
  assert.match(await note(d), /지우지 못했어요/)
  assert.equal(await d.evaluate(() => window.attempts), 3)
  assert.equal(await stored(d), old)
  await d.locator('[data-do="memory-close"]').click()
  assert.equal(await note(d), '')
  await failing.close()
  console.log('PASS C6 손상·버전·차단·저장과 삭제 실패, 재시도 없음')

  // C8: 엽서 이름은 선택할 때만. 숨기면 이름도 미자도 남지 않는다.
  const cards = await profileContext()
  const card = await visit(cards, () => {
    const fill = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      this.canvas.words = (this.canvas.words ?? '') + text + '\n'
      return fill.call(this, text, ...args)
    }
    const encode = HTMLCanvasElement.prototype.toDataURL
    HTMLCanvasElement.prototype.toDataURL = function (...args) {
      window.words = this.words
      return encode.apply(this, args)
    }
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text) => (window.copied = text) },
    })
  })
  const ready = async () => {
    await card.locator('#save-card:enabled').waitFor()
    return card.evaluate(() => {
      const image = document.querySelector('#card-preview')
      return {
        png: image.src,
        alt: image.alt,
        words: window.words.replace('미자는 7번까지', ''),
        text: document.querySelector('#modal textarea').value,
      }
    })
  }
  const parts = ({ alt, words, text }) => [alt, words, text]
  const share = () => card.locator('main [data-do="share"]').first().click()
  await share()
  assert.equal(await card.locator('#show-name').count(), 0)
  const firstPostcard = await ready()
  assert.match(firstPostcard.words, /\bMIJA\b/)
  assert.doesNotMatch(firstPostcard.words, /DUBU|두부/)
  for (const part of parts(firstPostcard)) assert.match(part, /미자가 8번에서 멈췄어요/)
  await card.keyboard.press('Escape')
  await closed(card)

  await save(card, '콩이', '9.25', false)
  await share()
  const hidden = await ready()
  for (const part of parts(hidden)) {
    assert.match(part, /반려견이 8번에서 멈췄어요/)
    assert.doesNotMatch(part, /콩이|미자|9\.25/)
  }
  assert.doesNotMatch(await card.locator('#modal').innerText(), /콩이|미자/)
  await card.check('#show-name')
  const shown = await ready()
  for (const part of parts(shown)) {
    assert.match(part, /콩이가 8번에서 멈췄어요/)
    assert.doesNotMatch(part, /미자|9\.25/)
  }
  await card.check('#show-weight')
  for (const part of parts(await ready())) assert.match(part, /콩이 9\.25kg/)
  await card.uncheck('#show-name')
  for (const part of parts(await ready())) {
    assert.match(part, /9\.25kg/)
    assert.doesNotMatch(part, /콩이|미자/)
  }
  // 그리는 도중 철회하면 앞선 이름 카드는 나오지 않는다.
  await card.uncheck('#show-weight')
  await card.evaluate(() => {
    const box = document.querySelector('#show-name')
    box.click()
    box.click()
  })
  const again = await ready()
  await card.waitForTimeout(300)
  assert.equal(again.png, hidden.png)
  assert.deepEqual(parts(await ready()), parts(hidden))
  await card.locator('[data-do="copy"]').click()
  await card.locator('#copy-status', { hasText: '복사했어요' }).waitFor()
  assert.equal(await card.evaluate(() => window.copied), hidden.text)
  await card.check('#show-name')
  await ready()
  const [download] = await Promise.all([card.waitForEvent('download'), card.locator('#save-card').click()])
  assert.equal(download.suggestedFilename(), 'mija-01-8.png')
  await card.keyboard.press('Escape')
  await closed(card)

  // 태그처럼 쓰이는 문자도 글자로만 나온다.
  await save(card, '"&\'$&', '9', false)
  assert.equal(await header(card), '"&\'$& · 9kg')
  console.log('PASS C8 이름·체중 독립 선택, PNG·대체 텍스트·문구 일치, 숨김과 철회, 파일명')

  // C9: 긴 이름 네 마리, 단위 한 줄, 가로 넘침 없음, 탭 순서.
  const long = ['초코바나나우유과자왕자님', '보리차한잔마시는강아지야', 'WWWWWWWWWWWW', '별']
  await openEdit(card)
  await card.locator('#settings [data-do="count:4"]').click()
  for (const [i, name] of long.entries()) {
    await card.fill('#name' + i, name)
    await card.fill('#kg' + i, String(i + 5) + '.25')
  }
  await apply(card)
  assert.equal(await header(card), long.join('·') + ' · 4마리')
  const fits = async (note) => {
    const result = await card.evaluate(() => {
      const dialog = document.querySelector('dialog')
      return {
        page: document.documentElement.scrollWidth <= innerWidth,
        dialog: !dialog.open || dialog.scrollWidth <= dialog.clientWidth,
        units: Array.from(document.querySelectorAll('dialog[open] .field i'), (el) => {
          const { height, right } = el.getBoundingClientRect()
          return height < 30 && right <= el.parentElement.getBoundingClientRect().right
        }),
        inputs: Array.from(
          document.querySelectorAll('dialog[open] .field input'),
          (el) =>
            el.clientWidth >= 40 &&
            el.parentElement.offsetHeight >= 44 &&
            parseFloat(getComputedStyle(el).fontSize) >= 16,
        ),
      }
    })
    if (note.includes('편집')) {
      assert.equal(result.units.length, note.includes('네 마리') ? 5 : 3)
      assert.equal(result.inputs.length, note.includes('네 마리') ? 9 : 4)
    }
    assert.ok(
      result.page && result.dialog && result.units.every(Boolean) && result.inputs.every(Boolean),
      note + JSON.stringify(result),
    )
  }
  const widths = [320, 360, 390, 550, 768, 1024, 1280]
  for (const width of widths) {
    await card.setViewportSize({ width, height: 800 })
    await fits(width + ' 네 마리 화면 ')
    await openEdit(card)
    await fits(width + ' 네 마리 편집 ')
    await card.keyboard.press('Escape')
    await closed(card)
    await share()
    await card.check('#show-name')
    const { words, text } = await ready()
    for (const name of long) assert.ok(words.includes(name) && text.includes(name), name)
    await fits(width + ' 네 마리 엽서 ')
    await card.keyboard.press('Escape')
    await closed(card)
  }
  await openEdit(card)
  await card.locator('#settings [data-do="count:4"]').focus()
  for (const id of ['name0', 'kg0', 'name1', 'kg1', 'name2', 'kg2', 'name3', 'kg3']) {
    await card.keyboard.press('Tab')
    assert.equal(await card.evaluate(() => document.activeElement.id), id)
  }
  await card.locator('#length').focus()
  await card.keyboard.press('Tab')
  assert.equal(await card.evaluate(() => document.activeElement.id), 'remember')

  // 긴 이름 한 마리의 8번 비교 화면과 체고 단위.
  await card.locator('#settings [data-do="count:1"]').click()
  await apply(card)
  for (const width of widths) {
    await card.setViewportSize({ width, height: 800 })
    await fits(width + ' 한 마리 화면 ')
    const inside = await card.locator('#result.comparison').evaluate((box) => {
      const { left, right } = box.getBoundingClientRect()
      return Array.from(box.querySelectorAll('h2,.pair,.to-seven,.eyebrow')).every((el) => {
        const r = el.getBoundingClientRect()
        return r.left >= left && r.right <= right + 0.5 && el.scrollWidth <= el.clientWidth + 1
      })
    })
    assert.ok(inside, width + ' 비교 화면에서 이름이 넘쳐요')
    await openEdit(card)
    await fits(width + ' 한 마리 편집 ')
    await card.keyboard.press('Escape')
    await closed(card)
  }
  await cards.close()
  console.log('PASS C9 320~1280px 단위·입력 크기·긴 이름·다견, 탭 순서')

  assert.deepEqual(errors, [])
  for (const request of requests) assert.doesNotMatch(request, /^(?!GET)|콩이|보리|봄/)
  console.log('PASS 외부 요청·페이지 오류 0건, 요청에 이름 없음')
} finally {
  await browser?.close()
  server.kill()
}
