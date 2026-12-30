// 단독 자리 찾기 화면에 직접 진입해 기존 첫 화면의 터치·스크롤 기준을 그대로 검사한다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
const server = spawn(process.execPath, ['src/serve.mjs'], { env: { ...process.env, PORT: '0' } })
let browser
const profiles = [
  [320, 568],
  [360, 640],
  [375, 667],
  [390, 844],
  [430, 932],
  [768, 1024],
  [844, 390],
  [1024, 768],
  [1280, 720],
  [1440, 960],
  [1366, 640],
  [932, 430],
  [667, 375],
  [568, 320],
  [600, 320],
  [640, 360],
  [768, 600],
  [800, 530],
  [800, 531],
  [800, 600],
  [820, 640],
  [850, 550],
  [851, 550],
  [850, 650],
  [320, 480],
  [500, 480],
  [520, 320],
  [480, 320],
  [519, 541],
  [500, 560],
  [393, 541],
  [414, 545],
  [820, 620],
  [850, 531],
  [850, 720],
]
const timings = []
mkdirSync('.qa/first', { recursive: true })
try {
  const url = (await once(server.stdout, 'data'))[0].toString().trim()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  })
  const ctx = await browser.newContext({ hasTouch: true })
  const p = await ctx.newPage()
  p.setDefaultTimeout(3500)
  // 같은 해시로 goto하면 브라우저가 문서를 재사용한다. 기기마다 새 문서에서 기록한다.
  const openSolo = async () => {
    // reload도 직전 기기의 스크롤 위치를 되살리므로 새 방문과 구분한다.
    await p.goto('about:blank')
    await p.goto(url + '#solo')
  }
  const unexpected = []
  p.on('pageerror', (err) => unexpected.push(err.message))
  p.on('download', () => unexpected.push('download'))
  ctx.on('page', () => unexpected.push('popup'))
  await ctx.route('**/*', (r) => {
    const target = new URL(r.request().url())
    if (target.origin === url && r.request().method() === 'GET' && r.request().isNavigationRequest())
      return r.continue()
    unexpected.push(target.origin)
    return r.abort()
  })
  await p.addInitScript(() => {
    window.actions = []
    document.addEventListener(
      'click',
      (e) => {
        const btn = e.target.closest('button,a')
        if (!btn) return
        window.actions.push(btn.dataset.do || 'link')
        if (!btn.matches('.to-seven')) return
        const pressed = performance.now()
        requestAnimationFrame(() => {
          if (document.querySelector('#result.pass')) window.turn = { pressed, frame: performance.now() }
        })
      },
      true,
    )
  })
  const result = async (n) => {
    const state = n === 7 ? 'pass' : 'block'
    assert.equal(await p.locator('#result.comparison.' + state).count(), 1)
    assert.equal(await p.locator('.scene .land.' + state + ' text').textContent(), String(n))
    assert.equal(await p.locator('.slot[aria-pressed=true]').textContent(), String(n))
    assert.equal(await p.locator('.scene .pant').count(), Number(n === 7))
    assert.match(await p.locator('#result h2').innerText(), new RegExp(n + '번'))
    assert.match(await p.locator('#result p').innerText(), /1~7번/)
    assert.equal(await p.locator('#result button').count(), 1)
  }
  const click = (action) =>
    p
      .locator('[data-do="' + action + '"]')
      .first()
      .click()
  for (const [width, height] of profiles) {
    await p.setViewportSize({ width, height })
    await openSolo()
    await result(8)
    const pos = await p.evaluate(() => {
      const cta = document.querySelector('.to-seven')
      const r = cta.getBoundingClientRect()
      const x = r.x + r.width / 2,
        y = r.y + r.height / 2
      const all = ['.scene', '#result h2', '#result p', '.to-seven', '.stagehead h1']
      return {
        x,
        y,
        scroll: window.scrollY,
        visible: all.every((sel) => {
          const box = document.querySelector(sel).getBoundingClientRect()
          return (
            box.left >= 0 &&
            box.right <= innerWidth &&
            box.top >= 0 &&
            box.bottom <= innerHeight &&
            box.height > 0
          )
        }),
        hit: cta.contains(document.elementFromPoint(x, y)),
        height: r.height,
        ready: performance.now(),
      }
    })
    assert.ok(
      pos.visible && pos.hit && pos.height >= 44 && pos.scroll === 0,
      JSON.stringify({ width, height, pos }),
    )
    if (width > 960) await p.mouse.click(pos.x, pos.y)
    else await p.touchscreen.tap(pos.x, pos.y)
    await result(7)
    await p.waitForFunction(() => window.turn !== undefined)
    const turn = await p.evaluate(() => window.turn)
    assert.ok(turn && turn.frame < 10000, JSON.stringify(turn))
    assert.match(await p.locator('#status').innerText(), /7번 · 규정상 후보/)
    assert.equal(await p.locator('.booking a').count(), 1)
    assert.ok(
      await p.evaluate(
        ({ x, y }) =>
          !document.elementFromPoint(x, y)?.closest('a,button') &&
          document.querySelector('.scene').getBoundingClientRect().top >= 0 &&
          document.querySelector('#result').getBoundingClientRect().bottom <= innerHeight &&
          document.querySelector('#reveal-title').getBoundingClientRect().bottom <= innerHeight,
        pos,
      ),
    )
    // Reuse the exact tap coordinates, never Playwright's automatic scroll or target lookup.
    await p.touchscreen.tap(pos.x, pos.y)
    await result(7)
    assert.deepEqual(await p.evaluate(() => window.actions), ['pitch:7'])
    await p.locator('.return-eight').click()
    await result(8)
    assert.deepEqual(await p.evaluate(() => window.actions), ['pitch:7', 'pitch:8'])
    timings.push({
      width,
      height,
      ready: Math.ceil(pos.ready),
      frame: Math.ceil(turn.frame),
      reaction: Math.ceil(turn.frame - turn.pressed),
    })
  }
  writeFileSync('.qa/first/timing.json', JSON.stringify(timings, null, 2))
  console.log(
    'PASS ' +
      profiles.length +
      '개 크기에서 첫 화면 좌표 클릭·터치 1회 → 7번, 같은 위치 재탭 무효, 8번 복귀',
  )
  await p.setViewportSize({ width: 390, height: 844 })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await openSolo()
  await p.keyboard.press('Tab')
  await p.keyboard.down('Enter')
  await p.keyboard.down('Enter')
  await p.keyboard.up('Enter')
  await result(8)
  assert.ok(await p.locator('.to-seven').evaluate((b) => b === document.activeElement))
  await p.keyboard.down('Enter')
  await p.keyboard.down('Enter')
  await p.keyboard.up('Enter')
  await result(7)
  assert.ok(await p.locator('#result').evaluate((el) => el === document.activeElement))
  assert.deepEqual(await p.evaluate(() => window.actions), ['skip', 'pitch:7'])
  assert.equal(
    await p.evaluate(() => document.querySelector('.port').getAnimations({ subtree: true }).length),
    0,
  )
  await p.keyboard.press('Tab')
  await p.keyboard.press('Space')
  await result(8)
  const edge = await p.locator('.to-seven').boundingBox()
  await p.mouse.click(edge.x + edge.width / 2, edge.y + 1)
  await result(7)
  for (const n of [8, 7, 13, 8]) {
    const slot = p.locator('.slot[data-do="pitch:' + n + '"]')
    await slot.focus()
    await p.keyboard.press('Enter')
    const focused = await p.evaluate(() => {
      const r = document.activeElement.getBoundingClientRect()
      return r.top >= 0 && r.bottom <= innerHeight && document.activeElement !== document.body
    })
    assert.ok(focused, '그리드 선택 뒤 ' + n + '번 초점')
  }
  await p.check('#only')
  await p.locator('.to-seven').click()
  await result(7)
  assert.equal(await p.locator('.slot:visible').count(), 7)
  await p.locator('.return-eight').click()
  await result(8)
  assert.equal(await p.locator('.slot:visible').count(), 40)
  console.log('PASS Tab 건너뛰기·Enter 반복·Space 복귀, 동작 줄이기, 후보 필터와 다시 보기')
  const apply = () => p.locator('#settings .primary').click()
  const edit = async (kg, vehicle = 'unknown') => {
    await click('profile')
    await p.fill('#kg0', kg)
    await p.selectOption('#vehicle', vehicle)
    await apply()
  }
  await edit('14.999999999999999999')
  await result(8)
  await click('pitch:7')
  await click('profile')
  await p.fill('#kg0', '16')
  await p.keyboard.press('Escape')
  await result(7)
  for (const kg of ['15', '15.0000001']) {
    await edit(kg)
    assert.equal(await p.locator('.comparison,.slot.pass').count(), 0)
    assert.match(await p.locator('#result').innerText(), /15kg 미만/)
  }
  await edit('11', 'caravan')
  assert.equal(await p.locator('.comparison').count(), 0)
  await edit('11')
  await result(7)
  await click('profile')
  await click('count:2')
  await p.fill('#kg1', '8')
  await apply()
  assert.equal(await p.locator('.comparison').count(), 0)
  await click('profile')
  await click('reset')
  await apply()
  await click('gear:tent')
  assert.equal(await p.locator('.comparison').count(), 0)
  assert.equal(await p.locator('.slot.pass').count(), 9)
  await click('gear:camper')
  await result(7)
  console.log('PASS 15kg 직전·동일·초과, 편집 취소, 카라반·두 마리·텐트 전환')
  await p.selectOption('#week', '2026-12-20')
  assert.equal(await p.locator('.port,.comparison').count(), 0)
  await click('home')
  await result(8)
  await p.locator('.to-seven').click()
  await p.reload()
  await result(8)
  await p.goto(url + '/camp/10/')
  assert.equal(await p.locator('.comparison').count(), 0)
  const html = readFileSync('dist/index.html', 'utf8')
  const split = html.indexOf('<script id="payload"')
  assert.ok(split > 0)
  // Stop delivery after the rendered controls, before data or click handlers arrive.
  await p.evaluate(
    (part) => {
      document.open()
      document.write(part)
    },
    html.slice(0, split),
  )
  for (const id of ['#trail-step', '#trail-kg', '#trail-motion', '[data-do="trail-duo"]'])
    assert.ok(await p.locator(id).isDisabled())
  // 분할 수신된 홈에서 단독 자리 찾기로 이동한다. hash 링크는 스크립트 없이도 동작한다.
  await p.locator('a[href="#solo"]').click()
  await p.locator('#trail').waitFor({state:'hidden'})
  const waiting = p.locator('.to-seven')
  assert.ok(await waiting.isDisabled())
  assert.match(await waiting.evaluate((el) => getComputedStyle(el, '::after').content), /준비 중/)
  const area = await waiting.boundingBox()
  await p.touchscreen.tap(area.x + area.width / 2, area.y + area.height / 2)
  await p.evaluate((rest) => {
    document.write(rest)
    document.close()
  }, html.slice(split))
  await result(8)
  assert.ok(await waiting.isEnabled())
  await p.touchscreen.tap(area.x + area.width / 2, area.y + area.height / 2)
  await result(7)
  console.log('PASS HTML 분할 수신 모의 중 준비 표시·입력 비활성, 준비 후 한 번의 터치로 전환')
  await p.clock.install()
  await p.goto(url + '/camp/01/')
  await result(8)
  await p.clock.fastForward(11000)
  await result(8)
  assert.deepEqual(await p.evaluate(() => window.actions), [])
  assert.deepEqual(unexpected, [])
  console.log(
    'PASS 주 변경·홈·새로고침·시설 직링크, 모의 11초 대기 중 자동 이동·팝업·다운로드·외부 요청 0건',
  )
} finally {
  await browser?.close()
  server.kill()
}
