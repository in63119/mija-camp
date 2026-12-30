import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import camps from '../data/camps.json' with { type: 'json' }

const server = spawn(process.execPath, ['src/serve.mjs'], { env: { ...process.env, PORT: '0' } })
const ulsan = 'places-campsites--ulsan'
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
  async function newContext() {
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
    return context
  }
  async function visit(context) {
    const page = await context.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(url)
    await page.locator('.to-seven:not([disabled])').waitFor()
    return page
  }
  const text = async (p, selector) => (await p.locator(selector).innerText()).replace(/\s+/g, ' ').trim()
  const closed = (p) => p.locator('#modal[open]').waitFor({ state: 'detached' })
  const focused = (p) => p.evaluate(() => document.activeElement.id)
  const pressed = (p) => text(p, '.slot[aria-pressed="true"]')
  const isOpen = (p) => p.locator('.near').evaluate((el) => el.open)
  const apply = async (p) => {
    await p.locator('#settings .primary').click()
    await closed(p)
  }
  async function vehicle(p, type, length) {
    await p.locator('.near-edit').click()
    await p.selectOption('#vehicle', type)
    await p.fill('#length', length)
    await apply(p)
  }

  const context = await newContext()
  const p = await visit(context)
  // 화면과 같은 스냅샷에서 기대값을 따로 계산한다.
  const expected = await p.evaluate(
    ({ slug, id, rock }) => {
      const { answers, weeks } = JSON.parse(document.getElementById('payload').textContent)
      const rows = answers.filter((r) => r.slug === slug && weeks.includes(r.week))
      const seen = rows
        .filter((r) => r.status === 'ok' && r.places.some((x) => x.id === id))
        .map(({ week, model, places }) => ({ week, model, rank: places.find((x) => x.id === id).rank }))
        .sort((a, b) => (a.week === b.week ? a.rank - b.rank : a.week < b.week ? 1 : -1))
      const rival = rows.filter((r) => r.status === 'ok' && r.places.some((x) => x.id === rock)).length
      return { total: rows.length, count: seen.length, best: seen[0], rival }
    },
    { slug: ulsan, id: camp('17').id, rock: camp('21').id },
  )
  assert.ok(expected.rival, '울산 답변에 대왕암이 있어야 비교를 검증할 수 있어요')
  assert.ok(expected.best, '울산 답변에 황방산이 있어야 이동을 검증할 수 있어요')

  // C1: 8번에는 없고, 7번에서는 기존 항목 아래에 접혀 있다.
  assert.equal(await p.locator('.near').count(), 0)
  await p.locator('.to-seven').tap()
  assert.equal(await p.locator('#reveal > .near').count(), 1)
  assert.equal(await isOpen(p), false)
  assert.match(await text(p, '.news-text'), /24건 중 20건/)
  const inOrder = await p.evaluate(() => {
    const top = document.querySelector('.near').getBoundingClientRect().top
    return Array.from(
      document.querySelectorAll('.return-eight, .booking a, .time-trip, .news-open, .personal-open, .contrast'),
    ).every((el) => el.getBoundingClientRect().bottom <= top + 0.5)
  })
  assert.ok(inOrder, '울산 카드는 기존 항목보다 아래에 있어야 해요')
  console.log('PASS C1 8→7 집계와 기존 순서 유지')

  // C2, C3: 근거와 확인 필요. 빠른 두 번 누름에도 펼친 상태를 유지한다.
  assert.match(await text(p, '.near summary'), /다른 지역도 볼까요\? 울산 황방산 차종·전장 확인 필요/)
  await p.locator('.near summary').dblclick()
  assert.equal(await isOpen(p), true)
  const body = await text(p, '.near-body')
  assert.ok(body.includes(`${expected.total}건 중 ${expected.count}건`))
  assert.ok(body.includes(`${expected.best.rank}번째`))
  assert.ok(body.includes(`대왕암은 ${expected.rival}건에 등장해도 반려견 입실 금지`))
  assert.equal(await p.locator('.near-rival a').getAttribute('href'), camp('21').links[0][1])
  assert.match(body, /052-708-2833/)
  assert.equal(await p.locator('.near-go').count(), 0)
  assert.deepEqual(
    await p.locator('.near-links a').evaluateAll((els) => els.map((el) => el.getAttribute('href'))),
    camp('17')
      .links.slice(0, 2)
      .map(([, href]) => href),
  )
  console.log('PASS C2 울산 근거와 공식 링크')

  // C7: 취소하면 누른 버튼으로, 잘못된 입력은 고친 뒤 결과로 돌아온다.
  await p.locator('.near-edit').click()
  assert.equal(await focused(p), 'vehicle')
  await p.keyboard.press('Escape')
  await closed(p)
  assert.ok(await p.locator('.near-edit').evaluate((el) => el === document.activeElement))
  assert.equal(await isOpen(p), true)
  await p.locator('.near-edit').click()
  await p.selectOption('#vehicle', 'small')
  await p.fill('#length', '0')
  await p.locator('#settings .primary').click()
  assert.equal(await p.locator('#length[aria-invalid="true"]').count(), 1)
  await p.fill('#length', '5.49')
  await apply(p)
  assert.equal(await focused(p), 'near-result')
  assert.equal(await isOpen(p), true)
  assert.match(await text(p, '.near summary'), /16면 101~103·105~110·112~118번/)
  console.log('PASS C3 편집 취소·입력 수정·결과 초점')

  // C4, C7: 실제 답변과 맞는 자리로 이동하고 바로 돌아온다.
  async function goes(number) {
    await p.locator('.near-go').dblclick()
    assert.equal(await text(p, 'h1'), camp('17').name)
    assert.equal(await p.locator('#question').inputValue(), ulsan)
    assert.equal(await p.locator('#week').inputValue(), expected.best.week)
    assert.equal(await p.locator('#model').inputValue(), expected.best.model)
    assert.equal(await pressed(p), number)
    assert.equal(await p.locator('#result.pass').count(), 1)
    assert.equal(await focused(p), 'right')
  }
  await goes('101')
  // 같은 시설을 다시 골라도 번호와 복귀 버튼이 남는다.
  await p.locator(`.place[data-do="place:${camp('17').id}"]`).click()
  assert.equal(await pressed(p), '101')
  assert.equal(await p.locator('.near-return').count(), 1)
  await p.locator('.near-return').click()
  assert.equal(await text(p, 'h1'), camp('01').name)
  assert.equal(await pressed(p), '7')
  await p.locator('.near summary').click()
  await vehicle(p, 'large', '5.5')
  assert.match(await text(p, '.near summary'), /2면 104·111번/)
  assert.match(await text(p, '.near summary'), /규정상 후보 2면 104·111번/)
  await goes('111')
  await p.locator('.near-return').click()
  await p.locator('.near summary').click()
  await vehicle(p, 'large', '10')
  assert.equal(await p.locator('.near-go').count(), 0)
  assert.match(await text(p, '#near-result'), /최대 10m/)
  await vehicle(p, 'caravan', '5')
  assert.equal(await p.locator('#reveal').count(), 0)
  assert.equal(await p.locator('.near').count(), 1)
  assert.equal(await p.locator('.near-go').count(), 0)
  await vehicle(p, 'small', '5')
  await p.locator('.near-edit').click()
  await p.locator('[data-do="count:2"]').click()
  await p.fill('#kg1', '5')
  await apply(p)
  assert.equal(await p.locator('.near-go').count(), 0)
  await p.locator('.near-edit').click()
  await p.locator('[data-do="count:1"]').click()
  await apply(p)
  await p.locator('main [data-do="gear:tent"]').first().click()
  assert.equal(await p.locator('.near').count(), 1)
  assert.equal(await isOpen(p), true)
  await p.locator('main [data-do="gear:camper"]').first().click()
  console.log('PASS C4 소형 101번·대형 111번·추천하지 않는 조건')

  // C7: 과거 주와 다른 서비스로 돌아오고, 경로를 벗어나면 복귀 버튼을 버린다.
  await p.selectOption('#model', claude)
  await p.selectOption('#week', '2026-12-13')
  await p.locator(`.place[data-do="place:${camp('01').id}"]`).click()
  assert.equal(await p.locator('.near').count(), 0)
  await p.locator('.slot[data-do="pitch:7"]').click()
  await p.locator('.near summary').focus()
  await p.keyboard.press('Enter')
  await p.locator('.near-go').focus()
  await p.keyboard.down('Enter')
  await p.keyboard.down('Enter')
  await p.keyboard.up('Enter')
  assert.equal(await text(p, 'h1'), camp('17').name)
  await p.locator('header [data-do="profile"]').click()
  await p.fill('#kg0', '15')
  await apply(p)
  assert.match(await text(p, '.near-back'), /12\.13 주 Claude 답변 · 지금 조건으로 제한/)
  await p.locator('.near-return').click()
  assert.equal(await p.locator('#week').inputValue(), '2026-12-13')
  assert.equal(await p.locator('#model').inputValue(), claude)
  assert.equal(await pressed(p), '7')
  assert.equal(await p.locator('#result.block').count(), 1)
  await p.locator('.near summary').click()
  await p.locator('.near-go').click()
  await p.selectOption('#week', '2026-12-13')
  assert.equal(await p.locator('.near-back').count(), 0)
  await p.locator('nav [data-do="home"]').click()
  await p.locator(`.place[data-do="place:${camp('02').id}"]`).click()
  assert.equal(await p.locator('.near, .near-back').count(), 0)
  console.log('PASS C7 과거 주 복귀·현재 조건 재판정·경로 이탈')

  // C9: 접힘과 펼침 모두 가로로 넘치지 않는다.
  await p.locator('nav [data-do="home"]').click()
  await p.locator('header [data-do="profile"]').click()
  await p.fill('#kg0', '11')
  await apply(p)
  await p.locator('.to-seven').click()
  for (const [width, height] of [
    [320, 568],
    [360, 740],
    [361, 740],
    [390, 844],
    [412, 915],
    [414, 896],
    [430, 932],
    [479, 900],
    [480, 900],
    [768, 1024],
    [851, 620],
    [1280, 720],
  ]) {
    await p.setViewportSize({ width, height })
    for (const open of [false, true]) {
      const problems = await p.locator('.near').evaluate((el, open) => {
        el.open = open
        const box = el.getBoundingClientRect()
        const found = []
        if (document.documentElement.scrollWidth > innerWidth) found.push('가로 넘침')
        const lines = [...el.querySelectorAll('.near-head, .near-fit')]
        if (!open && lines.some((line) => line.getClientRects()[0].height > 30)) found.push('접힌 제목이 두 줄을 넘음')
        for (const other of document.querySelectorAll('#reveal .news, #reveal .contrast, #reveal .lookback a')) {
          if (other.getBoundingClientRect().bottom > box.top + 0.5) found.push('겹침 ' + other.className)
        }
        if (open) {
          for (const child of el.querySelectorAll('.near-body *'))
            if (child.getBoundingClientRect().right > box.right + 0.5) found.push('카드 밖 ' + child.className)
          for (const button of el.querySelectorAll('button'))
            if (button.getBoundingClientRect().height < 44) found.push('작은 버튼')
          // 세 자리 번호와 뒤따르는 '번'은 한 줄에 있어야 한다.
          const split = (root) => {
            let count = 0
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
            while (walker.nextNode())
              for (const match of walker.currentNode.data.matchAll(/\d{3}번?/g)) {
                const range = document.createRange()
                range.setStart(walker.currentNode, match.index)
                range.setEnd(walker.currentNode, match.index + match[0].length)
                const tops = new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top)))
                if (tops.size !== 1) found.push('번호 잘림 ' + match[0])
                count++
              }
            return count
          }
          const counts = [...el.querySelectorAll('.near-zones strong')].map(split)
          if (counts.join() !== '6,2') found.push('구역 번호 수 ' + counts)
          for (const line of el.querySelectorAll('.near-fit, .near-verdict')) split(line)
        }
        return found
      }, open)
      assert.deepEqual(problems, [], `${width}×${height} ${open ? '펼침' : '접힘'}`)
    }
  }
  await context.close()
  console.log('PASS C9 화면 폭별 접힘과 펼침')

  // C8: 변경 알림을 놓친 탭의 버튼은 첫 누름에서 이동하지 않고 최신 조건을 보여 준다.
  const shared = await newContext()
  await shared.addInitScript(() =>
    window.addEventListener('storage', (e) => e.stopImmediatePropagation(), true),
  )
  const first = await visit(shared)
  await first.locator('.to-seven').click()
  await first.locator('.near summary').click()
  await first.locator('.near-edit').click()
  await first.selectOption('#vehicle', 'small')
  await first.fill('#length', '5')
  await first.setChecked('#remember', true)
  await apply(first)
  assert.match(await text(first, '#near-outcome'), /기억했어요/)
  const second = await visit(shared)
  const saved = await second.evaluate(() => localStorage.getItem('dubu-profile'))
  await second.evaluate((raw) => {
    const record = JSON.parse(raw)
    record.profile.vehicle = 'large'
    record.profile.length = '6'
    localStorage.setItem('dubu-profile', JSON.stringify(record))
  }, saved)
  await first.locator('.near-go').click()
  assert.equal(await text(first, 'h1'), camp('01').name)
  assert.match(await text(first, '#memory-note'), /다른 탭에서 조건을 바꿔/)
  assert.match(await text(first, '.near summary'), /104·111번/)
  assert.equal(await isOpen(first), true)
  await first.locator('.near-go').click()
  assert.equal(await pressed(first), '111')
  await second.evaluate(() => localStorage.removeItem('dubu-profile'))
  await first.locator('.near-return').click()
  assert.equal(await text(first, 'h1'), camp('17').name)
  assert.match(await text(first, '#memory-note'), /저장값을 지워/)
  await first.locator('.near-return').click()
  assert.match(await text(first, '.near summary'), /차종·전장 확인 필요/)
  await shared.close()
  console.log('PASS C8 다른 탭의 변경과 삭제')

  const tapAt = (page, { x, y, width, height }) => page.touchscreen.tap(x + width / 2, y + height / 2)
  const pause = (page) => page.waitForTimeout(450) // 연속 누름으로 보는 400ms를 넘긴다.

  // C8: 저장값을 지우면 카드에 남은 안내도 상단 안내와 같아진다.
  const notes = await newContext()
  await notes.addInitScript(() =>
    window.addEventListener('storage', (e) => e.stopImmediatePropagation(), true),
  )
  const n = await visit(notes)
  await n.locator('.to-seven').click()
  await n.locator('.near summary').click()
  const save = async () => {
    await n.locator('.near-edit').click()
    await n.selectOption('#vehicle', 'small')
    await n.fill('#length', '5')
    await n.setChecked('#remember', true)
    await apply(n)
    assert.match(await text(n, '#near-outcome'), /기억했어요/)
  }
  await save()
  await n.locator('.near-edit').click()
  await n.locator('[data-do="forget"]').click()
  await n.keyboard.press('Escape')
  await closed(n)
  assert.match(await text(n, '#memory-note'), /저장값을 지웠어요/)
  assert.equal(await text(n, '#near-outcome'), await text(n, '#memory-note'))

  // C8: 최신 조건을 반영한 누름에 이어진 두 번째 터치는 새 화면을 실행하지 않는다.
  await save()
  await n.locator('.near-go').click()
  const other = await visit(notes)
  const rename = (name) =>
    other.evaluate((name) => {
      const record = JSON.parse(localStorage.getItem('dubu-profile'))
      record.profile.names = [name]
      localStorage.setItem('dubu-profile', JSON.stringify(record))
    }, name)
  const stays = async (name) => {
    assert.equal(await text(n, 'h1'), camp('17').name)
    assert.ok((await text(n, 'header .edit')).includes(name))
  }
  await rename('뭉치')
  await n.locator('.near-return').click()
  await stays('뭉치')
  await rename('보리')
  await n.locator('.near-return').scrollIntoViewIfNeeded()
  const back = await n.locator('.near-return').boundingBox()
  await tapAt(n, back)
  await tapAt(n, back)
  await stays('보리')
  await pause(n)
  await n.locator('.near-return').tap()
  assert.equal(await text(n, 'h1'), camp('01').name)
  await n.locator('.near summary').click()
  await n.locator('.near-go').click()
  await rename('콩이')
  await n.locator('.near-return').focus()
  await n.keyboard.press('Enter')
  await stays('콩이')
  await n.keyboard.press('Enter')
  assert.equal(await text(n, 'h1'), camp('01').name)
  await notes.close()
  console.log('PASS C8 저장 안내 일치·갱신 직후 연속 터치·단발과 키보드')

  // C1, C9: 첫 화면의 바로가기. 8→7 연속 터치로는 열리지 않는다.
  const quick = await newContext()
  // 홈에서 아래로 내려온 경우 바로가기가 문서 주소를 바꾸지 않는다.
  const fromHome = await visit(quick)
  await fromHome.locator('.to-seven').click()
  await fromHome.locator('.near-jump').press('Enter')
  assert.equal(await isOpen(fromHome), true)
  assert.equal(new URL(fromHome.url()).hash, '')
  await fromHome.close()
  // 첫 화면의 고정 좌표는 단독 체험 진입 후에 잰다.
  const q = await visit(quick)
  await q.locator('#trail a[href="#solo"]').click()
  assert.equal(new URL(q.url()).hash, '#solo')
  assert.equal(await q.evaluate(() => window.scrollY), 0)
  const spot = await q.locator('.to-seven').boundingBox()
  await tapAt(q, spot)
  await tapAt(q, spot)
  assert.equal(await pressed(q), '7')
  assert.equal(await isOpen(q), false)
  assert.equal(await text(q, '.arrived'), '오토 A7 · 7번 만석이면 울산 보기 ↓')
  assert.equal(await q.locator('#result button').count(), 1)
  assert.ok(
    await q.locator('.near-jump').evaluate((el) => {
      const { top, bottom } = el.getBoundingClientRect()
      return top >= 0 && bottom <= innerHeight
    }),
    '바로가기가 첫 화면 밖이에요',
  )
  await q.locator('.return-eight').focus()
  await q.keyboard.press('Tab')
  assert.ok(await q.locator('.time-trip').evaluate((el) => el === document.activeElement))
  const landed = async () => {
    assert.equal(await isOpen(q), true)
    assert.equal(await focused(q), 'near-title')
    assert.equal(await q.locator('#modal[open]').count(), 0)
    assert.equal(new URL(q.url()).hash, '#solo')
    const top = await q.locator('.near').evaluate((el) => el.getBoundingClientRect().top)
    assert.ok(top >= 0 && top < 422, '카드 상단 ' + top)
  }
  // 연속 누름 시간이 지나면 자동 대기 없는 실제 터치도 바로 받는다.
  await pause(q)
  assert.equal(await q.locator('.near-jump.is-held').count(), 0)
  await q.locator('.near-jump').scrollIntoViewIfNeeded()
  await tapAt(q, await q.locator('.near-jump').boundingBox())
  await landed()
  await pause(q)
  await q.locator('.near').evaluate((el) => {
    el.open = false
    window.scrollTo(0, 0)
  })
  const jump = await q.locator('.near-jump').boundingBox()
  await tapAt(q, jump)
  await tapAt(q, jump)
  await landed()
  await pause(q)
  assert.equal(await q.locator('.near-jump.is-held').count(), 0)
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [500, 560],
    [768, 1024],
    [851, 620],
    [1280, 720],
  ]) {
    await q.setViewportSize({ width, height })
    const problems = await q.locator('.arrived').evaluate((el) => {
      const link = el.querySelector('.near-jump')
      const box = el.getBoundingClientRect()
      const [first, second] = [el.querySelector('span'), link].map((x) => x.getBoundingClientRect())
      const found = []
      if (second.top < first.bottom - 0.5) found.push('두 줄이 아님')
      if (second.height > 24) found.push('바로가기 줄바꿈')
      for (const r of [first, second])
        if (r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.bottom > box.bottom + 0.5) found.push('상자 밖')
      link.style.display = 'none'
      if (Math.abs(el.getBoundingClientRect().height - box.height) > 0.5) found.push('높이 변화')
      link.style.display = ''
      return found
    })
    assert.deepEqual(problems, [], `${width}×${height} 바로가기`)
    // 실제로 눌리는 점을 1px 간격으로 센다.
    const touch = await q.locator('.arrived').evaluate((el) => {
      const link = el.querySelector('.near-jump')
      const eight = document.querySelector('.return-eight')
      const center = (x) => x.scrollIntoView({ block: 'center', behavior: 'instant' })
      const hits = (x, y) => link.contains(document.elementFromPoint(x, y))
      center(el)
      const box = el.getBoundingClientRect()
      const midX = Math.round(box.left + box.width / 2)
      const midY = Math.round(box.top + box.height / 2)
      const scan = () => {
        const xs = []
        const ys = []
        for (let x = 0; x < innerWidth; x++) if (hits(x, midY)) xs.push(x)
        for (let y = 0; y < innerHeight; y++) if (hits(midX, y)) ys.push(y)
        return { xs, ys }
      }
      const { xs, ys } = scan()
      const outside =
        xs.some((x) => x < box.left - 1 || x > box.right + 1) || ys.some((y) => y < box.top - 1 || y > box.bottom + 1)
      link.classList.add('is-held')
      const held = scan()
      link.classList.remove('is-held')
      center(eight)
      const r = eight.getBoundingClientRect()
      let invaded = 0
      for (let x = Math.ceil(r.left); x < r.right; x++)
        for (let y = Math.ceil(r.top); y < r.bottom; y++) if (hits(x, y)) invaded++
      const eightWorks = eight.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
      return { width: xs.length, height: ys.length, outside, held: held.xs.length + held.ys.length, invaded, eightWorks }
    })
    const size = `${width}×${height} 터치 영역 ${JSON.stringify(touch)}`
    assert.ok(touch.width >= 44 && touch.height >= 44, size)
    assert.equal(touch.outside, false, size)
    assert.equal(touch.held, 0, size)
    assert.equal(touch.invaded, 0, size)
    assert.equal(touch.eightWorks, true, size)
  }
  await quick.close()
  console.log('PASS C9 7번 바로가기·연속 터치·화면 폭별 두 줄')

  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  server.kill()
}
