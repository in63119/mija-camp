import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { portEdge } from '../src/view.mjs'

// 경계 안내는 정확히 15kg일 때만. 부동소수점으로 15가 되는 값도 제외한다.
for (const [kg, shown] of [
  ['15', true],
  ['015.00', true],
  ['15.000000000000001', false],
  ['15.0000000000000001', false],
  ['14.9', false],
])
  assert.equal(Boolean(portEdge({ key: '01' }, { weights: [kg] }, 'block')), shown, kg)

const busan = 'places-campsites--busan'
const gpt = 'openai/gpt-6-luna'
const root = fileURLToPath(new URL('..', import.meta.url))
const server = spawn(process.execPath, ['src/serve.mjs'], {
  cwd: root,
  env: { ...process.env, PORT: '0' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser

function address() {
  return new Promise((resolve, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(new Error('서버 URL을 받지 못했어요: ' + output)), 10000)
    server.once('error', reject)
    server.once('exit', (code) => reject(new Error('서버가 종료됐어요: ' + code)))
    server.stdout.on('data', (chunk) => {
      output += chunk
      const url = output.match(/https?:\/\/[^\s]+(?=\s)/)?.[0]
      if (!url) return
      clearTimeout(timer)
      resolve(url)
    })
  })
}

try {
  const url = await address()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
  })
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  context.setDefaultTimeout(10000)
  const external = []
  await context.route('**/*', (route) => {
    const request = route.request()
    const target = request.url()
    if (new URL(target).origin === new URL(url).origin) return route.continue()
    external.push({ url: target, method: request.method(), referer: request.headers().referer ?? null })
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>외부 요청 차단</p>' })
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const $ = (selector, options) => page.locator(selector, options)
  const text = async (selector) => (await $(selector).innerText()).replace(/\s+/g, ' ').trim()
  const act = (name) => $(`#modal [data-do="${name}"]`)
  const selected = () => $('.personal-table [aria-pressed="true"]').getAttribute('data-do')
  const scores = async (first, total, unique) => {
    if (first !== null) assert.equal(await text('.score-first b'), String(first))
    assert.equal(await text('.score-total b'), String(total))
    if (unique !== undefined) assert.equal(await text('.score-unique b'), String(unique))
  }
  const closed = () => $('#modal[open]').waitFor({ state: 'detached' })
  const opens = async (locator, expected, gesture = 'click') => {
    assert.equal(await locator.getAttribute('target'), '_blank')
    assert.equal(await locator.getAttribute('rel'), 'noopener noreferrer')
    const waiting = context.waitForEvent('page')
    await locator[gesture]()
    const popup = await waiting
    await popup.waitForURL((u) => u.href === new URL(expected).href)
    assert.equal(context.pages().length, 2, gesture + ' 한 번에 새 탭은 하나여야 해요')
    assert.equal(await popup.evaluate(() => document.referrer), '')
    await popup.close()
  }

  await page.goto(url)
  await $('.to-seven:not([disabled])').waitFor()
  const data = await page.evaluate(() => JSON.parse(document.getElementById('payload').textContent))
  const camp = (key) => data.camps.find((c) => c.slug === busan && c.key === key)
  const nol = 'https://nol.yanolja.com/stay/domestic/10070074'
  assert.equal(camp('01').links[2][1], nol)

  // 8번: 진입은 자리표 직전 한 곳.
  assert.equal(await $('.personal-open').count(), 1)
  assert.equal(await $('.personal-entry + .slots').count(), 1)
  assert.equal(await $('.booking a').count(), 0)

  // 7번: 메모, 초점 순서와 예약 링크.
  await $('.to-seven').click()
  assert.match(await text('.arrived'), /오토 A7 · 7번/)
  await $('#result').focus()
  for (const name of ['return-eight', 'time-trip']) {
    await page.keyboard.press('Tab')
    assert.ok(await page.evaluate((c) => document.activeElement.classList.contains(c), name), name)
  }
  const tripName = await $('.time-trip').getAttribute('aria-label')
  assert.ok(tripName.endsWith('?'))
  assert.ok(tripName.startsWith((await $('.time-trip').textContent()).trim() + '. '), tripName)
  assert.match(await text('#story-why'), /오토 1~7번.*A7의 잔여석/)
  assert.equal(await $('.booking a').count(), 1)
  assert.equal(await $('.personal-open').count(), 1)
  await opens($('.booking a'), nol, 'dblclick')
  await opens($('#reveal .origin a'), 'https://www.genrank.com/ko-kr/q/' + busan)

  // 터치 두 번: 같은 자리는 한 번만, 다른 자리의 링크와 시간이 지난 재시도는 통과한다.
  // 합성 이벤트로 가드만 확인하고, 통과한 클릭은 이동 직전에 취소한다.
  const reached = await page.evaluate(async () => {
    const hits = []
    const record = (e) => {
      hits.push(e.target.closest('a').parentElement.className)
      e.preventDefault()
    }
    const tap = (selector) => {
      const el = document.querySelector(selector)
      const { x, y, width, height } = el.getBoundingClientRect()
      el.dispatchEvent(
        new PointerEvent('click', {
          bubbles: true,
          cancelable: true,
          pointerType: 'touch',
          detail: 1,
          clientX: x + width / 2,
          clientY: y + height / 2,
        }),
      )
    }
    window.addEventListener('click', record)
    tap('.booking a')
    tap('.booking a')
    tap('#reveal .origin a')
    tap('#reveal .origin a')
    await new Promise((resolve) => setTimeout(resolve, 450))
    tap('#reveal .origin a')
    window.removeEventListener('click', record)
    return hits
  })
  assert.deepEqual(reached, ['booking', 'origin', 'origin'])

  // 키보드 진입, 11kg 캠핑카 요약과 24칸.
  await $('.personal-open').focus()
  await page.keyboard.press('Enter')
  assert.equal(await text('#pop-title'), '우리 개라면 어디까지 읽을까?')
  await scores(7, 20, 1)
  assert.equal(await $('.personal-table button').count(), 24)
  assert.match(await text('.personal-summary'), /반려견 조건 없이 물은 부산 캠핑장 답변 24건/)
  assert.match(await text('.personal-rule'), /삼락 10kg 미만 · 화명 8kg 이하/)
  assert.equal(await $('.port-edge').count(), 0)
  assert.equal(
    await $('.personal-answer a[href*="genrank.com"]').getAttribute('href'),
    'https://www.genrank.com/ko-kr/q/' + busan,
  )

  // 답변 하나의 장소, 원래 순번과 측정 주.
  const portIndex = data.answers.findIndex(
    (r) =>
      r.slug === busan &&
      data.weeks.includes(r.week) &&
      r.status === 'ok' &&
      r.places.some((p) => p.id === camp('01').id),
  )
  const portRow = data.answers[portIndex]
  await act('answer:' + portIndex).click()
  assert.equal(await selected(), 'answer:' + portIndex)
  assert.ok((await text('.personal-answer')).includes(portRow.week))
  const ranks = new Map()
  for (const p of portRow.places) ranks.set(p.id, Math.min(p.rank, ranks.get(p.id) ?? Infinity))
  assert.deepEqual(
    (await $('.personal-places .ordinal').allInnerTexts()).map((s) => s.trim()),
    [...ranks.values()].sort((a, b) => a - b).map((rank) => rank + '번째'),
  )

  // 예시: 사례 자동 선택, 실제 프로필 유지, 이동 금지.
  await act('example:8').click()
  await scores(null, 24)
  const exampleIndex = Number((await selected()).split(':')[1])
  const exampleRow = data.answers[exampleIndex]
  assert.equal(exampleRow.model, gpt)
  for (const key of ['06', '07']) assert.ok(exampleRow.places.some((p) => p.id === camp(key).id))
  assert.match(await text('.personal-mode'), /예시/)
  assert.match(await $('header .edit').textContent(), /11kg/)
  assert.equal(await $('.go-place').count(), 0)
  for (const key of ['06', '07'])
    assert.equal(await $('.personal-places > li.pass', { hasText: camp(key).name }).count(), 1)
  await act('example:8.1').click()
  await scores(null, 23)
  assert.ok(!(await text('.personal-now')).includes(camp('07').name))
  assert.match(await text('.personal-rule'), /화명 8kg 이하.*8\.1kg.*화명이 빠져요/)
  assert.equal(await $('.personal-places > li.block', { hasText: camp('07').name }).count(), 1)
  assert.equal(await act('jump:evidence').count(), 1)
  assert.equal(await act('jump:candidate').count(), 0)
  await act('example:10').click()
  await scores(null, 20)
  assert.match(await text('.personal-rule'), /10kg이면 삼락도 체중 기준을 넘어요\./)
  await act('answer:' + portIndex).click()
  await act('example:8').click()
  assert.equal(await selected(), 'answer:' + portIndex)
  await act('personal-mine').click()
  await scores(7, 20, 1)
  assert.equal(await selected(), 'answer:' + portIndex)

  // 내 조건으로 복귀하면 원래 답변을 되살리고, 예시 안의 수동 선택은 다음 예시로 넘기지 않는다.
  const otherIndex = data.answers.findIndex(
    (r, i) => r.slug === busan && data.weeks.includes(r.week) && ![portIndex, exampleIndex].includes(i),
  )
  await act('answer:' + otherIndex).click()
  await act('example:8').click()
  assert.equal(await selected(), 'answer:' + exampleIndex)
  assert.match(await text('.personal-now'), /^예시 · /)
  await act('answer:' + portIndex).click()
  await act('example:8.1').click()
  assert.equal(await selected(), 'answer:' + portIndex)
  await act('personal-mine').click()
  assert.equal(await selected(), 'answer:' + otherIndex)
  await act('example:8').click()
  assert.equal(await selected(), 'answer:' + exampleIndex)
  await act('personal-mine').click()
  assert.equal(await selected(), 'answer:' + otherIndex)

  // 닫으면 예시를 버린다.
  await act('example:8').click()
  await page.keyboard.press('Escape')
  await closed()
  await $('.personal-open').click()
  await scores(7, 20, 1)
  assert.match(await text('.personal-mode'), /내 조건/)

  // close 이벤트 전에 다시 열어도 새 모달의 상태와 초점을 지킨다.
  await page.evaluate(() => {
    document.getElementById('modal').close()
    document.querySelector('.personal-open').click()
  })
  assert.ok(await page.evaluate(() => document.getElementById('modal').contains(document.activeElement)))
  await act('example:8').click()
  await scores(null, 24)
  await act('personal-mine').click()
  await scores(7, 20, 1)

  // 편집 취소: 되돌아가기, ESC, 닫기, 배경.
  await act('answer:' + portIndex).click()
  await act('personal-edit').click()
  await $('#kg0').fill('15')
  await act('personal-back').click()
  await scores(7, 20, 1)
  assert.equal(await selected(), 'answer:' + portIndex)
  const cancels = [
    () => page.keyboard.press('Escape'),
    () => act('dismiss').click(),
    () => page.mouse.click(3, 3),
  ]
  for (const cancel of cancels) {
    await act('personal-edit').click()
    await $('#kg0').fill('15')
    await cancel()
    await closed()
    assert.match(await $('header .edit').textContent(), /11kg/)
    await $('.personal-open').click()
    await scores(7, 20, 1)
  }

  // 편집 적용: 선택과 모달 유지, 배경 재계산, 후보 없음 안내.
  await act('answer:' + portIndex).click()
  await act('personal-edit').click()
  await $('#kg0').fill('15')
  await $('#settings .primary').click()
  await scores(0, 0, 0)
  assert.equal(await $('.personal-none').count(), 1)
  assert.equal(await $('.go-place').count(), 0)
  assert.equal(await selected(), 'answer:' + portIndex)
  assert.match(await $('header .edit').textContent(), /15kg/)
  assert.match(
    await text(`.personal-places > li:has-text("${camp('01').name}") .port-edge`),
    /‘미만’.*운영사에 문의/,
  )
  // 안내는 24칸에 실제로 있는 표시만 가리킨다.
  const labels = new Set()
  for (const cell of await $('.personal-table button').all()) {
    await cell.click()
    for (const label of await $('.personal-places .rule').allInnerTexts()) labels.add(label.trim())
  }
  const none = await text('.personal-none')
  assert.equal(none.includes('확인 필요'), labels.has('확인 필요'))
  if (!labels.has('확인 필요')) assert.equal(none.includes('미검증'), labels.has('미검증'))
  await page.keyboard.press('Escape')
  await closed()
  await page.waitForFunction(() => document.activeElement.classList.contains('personal-open'))
  assert.equal(await $('#result .port-edge').count(), 1)
  assert.equal(await $('#result a').count(), 0)

  // 예시 확정 뒤 화명·삼락으로 이동. 두 번 눌러도 예약 링크가 열리지 않는다.
  const reservations = {
    '07': 'https://hwamyungcamping.com/reservation/real_time',
    '06': 'https://nakdongcamping.com/reservation/real_time',
  }
  await $('.personal-open').click()
  await act('example:8').click()
  await act('personal-apply').click()
  assert.match(await $('header .edit').textContent(), /8kg/)
  for (const [key, href] of Object.entries(reservations)) {
    if (!(await $('#modal[open]').count())) await $('.personal-open').click()
    await act('answer:' + exampleIndex).click()
    await $('.personal-places > li', { hasText: camp(key).name })
      .locator('.go-place')
      .dblclick()
    await closed()
    assert.equal(context.pages().length, 1)
    assert.equal(await text('h1'), camp(key).name)
    assert.equal(await $('#week').inputValue(), exampleRow.week)
    assert.equal(await $('#model').inputValue(), exampleRow.model)
    assert.equal(await $('.personal-open').count(), 1)
    assert.equal(
      (await text('#result')).includes('홈이 열리면 캠핑장 예약 → 실시간 예약을 선택하세요.'),
      key === '06',
    )
    await opens($('#result a.primary'), href)
  }

  // 텐트로 부산항에 가면 7번 일반 판정에서도 A7 안내.
  await $('.personal-open').dblclick()
  await act('answer:' + portIndex).click()
  await $('.personal-places > li', { hasText: camp('01').name })
    .locator('.go-place')
    .click()
  await closed()
  assert.equal(await page.evaluate(() => document.activeElement.id), 'right')
  assert.equal(await text('h1'), camp('01').name)
  assert.equal(await $('#week').inputValue(), portRow.week)
  assert.equal(await $('#model').inputValue(), portRow.model)
  assert.equal(await $('.slot[aria-pressed="true"]').getAttribute('data-do'), 'pitch:7')
  assert.match(await text('#result'), /오토 A7.*잔여석/)
  await opens($('#result a.primary'), nol)

  // 첫 후보를 한 번 또는 두 번 눌러도 초점은 #right에 남고 외부로 나가지 않는다.
  // 지연을 준 더블클릭은 close 이벤트가 두 번째 누름보다 먼저 오는 순서를 겨냥한다.
  for (const [gesture, options, prevented] of [
    ['click', {}, [false]],
    ['dblclick', {}, [false, true]],
    ['dblclick', { delay: 60 }, [false, true]],
  ]) {
    const note = `${gesture} ${JSON.stringify(options)}`
    const requests = external.length
    const wide = await context.newPage()
    wide.on('pageerror', (e) => errors.push(e.message))
    await wide.setViewportSize({ width: 1280, height: 900 })
    await wide.goto(url)
    await wide.locator('.to-seven:not([disabled])').waitFor()
    await wide.locator('.personal-open').click()
    await wide.locator(`#modal [data-do="answer:${portIndex}"]`).click()
    await wide.evaluate(() => {
      window.presses = []
      window.addEventListener('mousedown', (e) => window.presses.push(e.defaultPrevented))
    })
    await wide.locator('.go-place').first()[gesture](options)
    await wide.locator('#modal[open]').waitFor({ state: 'detached' })
    // 늦게 오는 close 이벤트와 초점 이동까지 기다린다.
    await wide.waitForTimeout(100)
    assert.equal(await wide.evaluate(() => document.activeElement.id), 'right', note)
    assert.deepEqual(await wide.evaluate(() => window.presses), prevented, note)
    assert.equal(context.pages().length, 2, note)
    assert.equal(external.length, requests, note)
    await wide.close()
  }

  // 새로고침하면 처음 조건. 작은 화면에서도 첫 요약과 예시가 보인다.
  await page.reload()
  await $('.to-seven:not([disabled])').waitFor()
  assert.match(await $('header .edit').textContent(), /11kg/)
  await page.setViewportSize({ width: 390, height: 844 })
  await $('.personal-open').click()
  await scores(7, 20, 1)
  for (const name of ['.personal-score', '.personal-examples']) {
    const box = await $(name).boundingBox()
    assert.ok(box.y >= 0 && box.y + box.height <= 844, name + '가 첫 화면 밖이에요')
  }

  // 예시나 답변을 키보드로 골라도 누른 버튼의 초점과 화면 위치가 유지된다.
  assert.equal(await $('.personal-now + .personal-records').count(), 1)
  for (const name of ['example:8', 'answer:' + otherIndex, 'answer:' + portIndex]) {
    await act(name).evaluate((el) => {
      el.scrollIntoView({ block: 'center', behavior: 'instant' })
      el.focus({ preventScroll: true })
    })
    const before = await act(name).boundingBox()
    await page.keyboard.press('Enter')
    assert.equal(await act(name).getAttribute('aria-pressed'), 'true')
    assert.equal(await page.evaluate(() => document.activeElement.dataset.do), name)
    const after = await act(name).boundingBox()
    assert.ok(Math.abs(after.y - before.y) <= 1, `${name} 버튼이 ${after.y - before.y}px 움직였어요`)
  }

  // 표 → 근거·첫 후보 → 표. 초점이 옮겨 가고 고정 영역에 가려지지 않는다.
  await act('personal-mine').click()
  await act('answer:' + portIndex).click()
  for (const [name, target] of [
    ['jump:evidence', '.personal-answer h3'],
    ['jump:table', `[data-do="answer:${portIndex}"]`],
    ['jump:candidate', '.go-place'],
    ['jump:table', `[data-do="answer:${portIndex}"]`],
  ]) {
    await act(name).focus()
    await page.keyboard.press('Enter')
    const landed = await $('#modal ' + target)
      .first()
      .evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        const hit = document.elementFromPoint(x + width / 2, y + height / 2)
        return { focused: el === document.activeElement, clear: el.contains(hit) }
      })
    assert.deepEqual(landed, { focused: true, clear: true }, name)
  }

  // 마릿수나 장비를 바꿔 폼을 다시 그려도 누른 버튼에 초점이 남는다.
  await act('personal-edit').click()
  for (const name of ['count:2', 'count:1', 'gear:tent', 'gear:camper', 'reset']) {
    await act(name).focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.evaluate(() => document.activeElement.dataset.do), name)
    assert.ok(await act(name).evaluate((el) => el === document.activeElement), name)
    if (name !== 'reset') assert.equal(await act(name).getAttribute('aria-pressed'), 'true')
  }
  await act('personal-back').click()
  await scores(7, 20, 1)
  assert.equal(await selected(), 'answer:' + portIndex)

  // 7번을 고른 직후 예약 링크와 개인 모달 버튼이 한 화면에 함께 보인다.
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 360, height: 640 },
  ]) {
    const mobile = await context.newPage()
    mobile.on('pageerror', (e) => errors.push(e.message))
    await mobile.setViewportSize(viewport)
    await mobile.goto(url)
    await mobile.locator('.to-seven:not([disabled])').click()
    const boxes = await mobile.evaluate(() =>
      ['.booking a', '.personal-open'].map((name) => {
        const { top, right, bottom, left, width, height } = document
          .querySelector(name)
          .getBoundingClientRect()
        const inside = top >= 0 && left >= 0 && bottom <= innerHeight && right <= innerWidth
        return { name, top, bottom, visible: width > 0 && height > 0 && inside }
      }),
    )
    for (const box of boxes)
      assert.ok(box.visible, `${viewport.width}×${viewport.height} ${JSON.stringify(box)}`)
    await mobile.close()
  }

  // 7번 도착: 필요한 만큼만 내리고, 방금 누른 좌표에 새 링크나 버튼이 오지 않는다.
  for (const [width, height] of [
    [320, 480],
    [390, 640],
    [414, 640],
    [768, 720],
    [851, 550],
    [1280, 540],
    [1440, 350],
  ]) {
    const small = await context.newPage()
    small.on('pageerror', (e) => errors.push(e.message))
    await small.setViewportSize({ width, height })
    await small.goto(url)
    await small.locator('.to-seven:not([disabled])').waitFor()
    await small.evaluate(() =>
      window.addEventListener(
        'click',
        (e) => (window.pressed = { x: e.clientX, y: e.clientY, scroll: scrollY }),
        { capture: true, once: true },
      ),
    )
    await small.locator('.to-seven').click()
    const landed = await small.evaluate(() => {
      const { x, y, scroll } = window.pressed
      const actions = ['#reveal-title', '#reveal .booking a', '#reveal .personal-open']
      return {
        under: document.elementFromPoint(x, y)?.closest('a,button')?.outerHTML ?? null,
        scene: document.querySelector('.scene').getBoundingClientRect().top,
        gap:
          innerHeight -
          Math.max(...actions.map((s) => document.querySelector(s).getBoundingClientRect().bottom)),
        moved: scrollY - scroll,
      }
    })
    const note = `${width}×${height} ${JSON.stringify(landed)}`
    assert.equal(landed.under, null, note)
    assert.ok(landed.scene >= 0, note)
    assert.ok(landed.gap >= 0, note)
    if (landed.moved > 0) assert.ok(landed.gap <= 4, note)
    await small.close()
  }

  // C1: 버튼 아래 끝을 두 번 탭해도 Chrome의 터치 보정이 옆 링크나 버튼을 누르지 않는다.
  // 500ms 뒤의 탭은 같은 자리 재시도 가드가 풀린 다음이라 배치만으로 안전해야 한다.
  for (const [width, height] of [
    [850, 720],
    [660, 720],
    [568, 320],
    [320, 480],
    [414, 520],
  ])
    for (const gap of [0, 500]) {
      const note = `${width}×${height} 터치 간격 ${gap}ms`
      const touch = await browser.newContext({ viewport: { width, height }, hasTouch: true })
      touch.setDefaultTimeout(10000)
      const outside = []
      await touch.route('**/*', (route) => {
        const target = route.request().url()
        if (new URL(target).origin === new URL(url).origin) return route.continue()
        outside.push(target)
        return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>외부 요청 차단</p>' })
      })
      // 앱의 document 가드보다 먼저 등록해 막힌 클릭까지 기록한다.
      await touch.addInitScript(() => {
        window.taps = []
        document.addEventListener(
          'click',
          (e) => {
            const el = e.target.closest('a,button')
            if (el) window.taps.push(el.dataset.do ?? el.getAttribute('href') ?? el.outerHTML)
          },
          true,
        )
      })
      const tapped = await touch.newPage()
      tapped.on('pageerror', (e) => errors.push(e.message))
      await tapped.goto(url)
      await tapped.locator('.to-seven:not([disabled])').waitFor()
      const point = await tapped.locator('.to-seven').evaluate((el) => {
        el.scrollIntoView({ block: 'nearest', behavior: 'instant' })
        const { left, width, bottom } = el.getBoundingClientRect()
        const x = left + width / 2
        const y = bottom - 2
        return { x, y, hit: el.contains(document.elementFromPoint(x, y)) }
      })
      assert.ok(point.hit, note + ' 첫 탭 좌표가 버튼 밖이에요')
      await tapped.touchscreen.tap(point.x, point.y)
      if (gap) await tapped.waitForTimeout(gap)
      await tapped.touchscreen.tap(point.x, point.y)
      // 늦게 오는 클릭과 새 창까지 기다린다.
      await tapped.waitForTimeout(300)
      assert.deepEqual(outside, [], note)
      assert.equal(touch.pages().length, 1, note)
      assert.deepEqual(await tapped.evaluate(() => window.taps), ['pitch:7'], note)
      await touch.close()
    }

  // 아래쪽 자리 목록에서 7번을 고르면 기존처럼 장면 제목까지 돌아온다.
  const listed = await context.newPage()
  listed.on('pageerror', (e) => errors.push(e.message))
  await listed.setViewportSize({ width: 390, height: 844 })
  await listed.goto(url)
  await listed.locator('.to-seven:not([disabled])').waitFor()
  await listed.locator('.slot[data-do="pitch:7"]').click()
  const head = await listed.evaluate(() => document.querySelector('.stagehead').getBoundingClientRect().top)
  assert.ok(head >= -1 && head <= 23, `자리 목록에서 복귀한 제목 위치 ${head}px`)
  await listed.close()

  // 예시를 적용해 배경이 바뀐 뒤 닫아도 초점을 받은 버튼이 화면 안에 있다.
  for (const [width, height] of [
    [667, 375],
    [568, 320],
    [844, 390],
  ]) {
    const short = await context.newPage()
    short.on('pageerror', (e) => errors.push(e.message))
    await short.setViewportSize({ width, height })
    await short.goto(url)
    await short.locator('.to-seven:not([disabled])').waitFor()
    await short.locator('.personal-open').click()
    await short.locator('[data-do="example:8"]').click()
    await short.locator('[data-do="personal-apply"]').click()
    await short.keyboard.press('Escape')
    await short.waitForFunction(() => {
      const el = document.activeElement
      const { top, bottom } = el.getBoundingClientRect()
      return el.classList.contains('personal-open') && top >= -0.5 && bottom <= innerHeight + 0.5
    })
    await short.close()
  }

  // 외부 요청은 직접 누른 링크 다섯 번뿐이다. 순서와 횟수까지 고정한다.
  assert.deepEqual(
    external,
    [
      'https://nol.yanolja.com/stay/domestic/10070074',
      'https://www.genrank.com/ko-kr/q/places-campsites--busan',
      'https://hwamyungcamping.com/reservation/real_time',
      'https://nakdongcamping.com/reservation/real_time',
      'https://nol.yanolja.com/stay/domestic/10070074',
    ].map((href) => ({ url: href, method: 'GET', referer: null })),
  )
  assert.deepEqual(errors, [])
  console.log('personal: ok')
} finally {
  await browser?.close()
  server.kill()
}
