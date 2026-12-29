// 8번 등에서 조건을 먼저 넣어도 부산과 울산 대안으로 이어지는지 확인하는 독립 브라우저 테스트.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import camps from '../data/camps.json' with { type: 'json' }
import { relocateBack } from '../src/live-feed.mjs'

const camp = (key) => camps.find((c) => c.key === key)

// 자료 갱신: 번호를 지키고, 떠나온 시설이 사라지면 복귀를 버린다.
{
  const row = (week, id) => ({ slug: 's', week, model: 'm', places: [{ id }] })
  const back = { slug: 's', week: 'old', model: 'm', id: 'port', pitch: 12 }
  const weeks = ['new', 'old']
  assert.deepEqual(relocateBack({ weeks, answers: [row('new', 'port')] }, 'old', back), { ...back, week: 'new' })
  assert.equal(relocateBack({ weeks, answers: [row('new', 'other')] }, 'old', back), null)
  assert.equal(relocateBack({ weeks, answers: [] }, 'old', null), null)
  console.log('PASS 자료 갱신 뒤 복귀 번호와 폐기')
}

const server = spawn(process.execPath, ['src/serve.mjs'], { env: { ...process.env, PORT: '0' } })
let browser
try {
  const url = (await once(server.stdout, 'data'))[0].toString().trim()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
  })
  const errors = []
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
  const p = await context.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(url)
  await p.locator('.to-seven:not([disabled])').waitFor()

  const text = async (selector) => (await p.locator(selector).innerText()).replace(/\s+/g, ' ').trim()
  const count = (selector) => p.locator(selector).count()
  const focused = () => p.evaluate(() => document.activeElement.id)
  const at = async (key, number) => {
    assert.equal(await text('h1'), camp(key).name)
    assert.equal(await text('.slot[aria-pressed="true"]'), String(number))
  }
  const closed = () => p.locator('#modal[open]').waitFor({ state: 'detached' })
  const apply = async () => {
    await p.locator('#settings .primary').click()
    await closed()
  }
  const weigh = async (kg) => {
    await p.locator('header [data-do="profile"]').click()
    await p.fill('#kg0', kg)
    await apply()
  }
  const vehicle = async (type, length) => {
    await p.locator('[data-do="route-edit"]').click()
    await p.selectOption('#vehicle', type)
    await p.fill('#length', length)
    await apply()
    assert.equal(await focused(), 'route-result')
  }
  const gear = (name) => p.locator(`main [data-do="gear:${name}"]`).first().click()
  const goBack = () => p.locator('.near-return').click()

  // 기본 조건은 8→7 체험 그대로다.
  await at('01', 8)
  assert.equal(await count('.routes'), 0)

  // 갈 자리가 없으면 공유보다 대안이 먼저다. 차량 정보가 없으면 입력을 권한다.
  await weigh('15')
  await at('01', 8)
  assert.equal(await count('.to-seven'), 0)
  assert.equal(await count('.routes li'), 2)
  assert.deepEqual(
    await p.locator('#result button').evaluateAll((els) => els.map((el) => [el.dataset.do, el.className])),
    [
      ['route-open', 'primary'],
      ['share', 'light'],
    ],
  )
  await p.locator('[data-do="route-open"]').click()
  assert.equal(await focused(), 'route-title')
  assert.match(await text('#route-result'), /차종·전장 확인 필요/)
  assert.equal(await count('[data-do="route-ulsan"]'), 0)
  await p.locator('[data-do="route-edit"]').click()
  assert.equal(await focused(), 'vehicle')
  await p.keyboard.press('Escape')
  await closed()
  assert.ok(await p.locator('[data-do="route-edit"]').evaluate((el) => el === document.activeElement))
  console.log('PASS 8번 15kg 대안 우선·차량 입력 안내·취소')

  for (const [type, length, sites, number] of [
    ['small', '5.49', /16면 101~103·105~110·112~118번/, 101],
    ['large', '5.5', /2면 104·111번/, 111],
  ]) {
    await vehicle(type, length)
    assert.match(await text('#route-result'), sites)
    await p.locator('[data-do="route-ulsan"]').dblclick()
    await at('17', number)
    assert.equal(await count('#result.pass'), 1)
    assert.match(await text('.near-back'), /부산항 8번으로 돌아가기.*지금 조건으로 제한/)
    await goBack()
    await at('01', 8)
  }
  console.log('PASS 소형 101번·대형 111번과 8번 복귀')

  // 다른 번호에서 출발하고, 울산에서 장비를 바꿔도 출발한 번호로 돌아온다.
  await p.locator('.slot[data-do="pitch:12"]').click()
  assert.equal(await count('.routes'), 1)
  await p.locator('[data-do="route-ulsan"]').click()
  await gear('tent')
  assert.match(await text('.near-back'), /12번으로/)
  await goBack()
  await at('01', 12)
  assert.match(await text('#route-result'), /16면/)

  // 부산의 다른 장소도 같은 방식으로 다녀온다. 내장 자료에서 15kg 텐트의 대안은 확인이 필요한 28번 시설이다.
  // 구현의 선택 함수로 기대값을 만들지 않는다. 내장 자료를 바꾸면 이 값도 직접 확인해 고친다.
  const target = camp('28')
  assert.deepEqual(
    await p.locator('[data-do^="route-busan:"]').evaluateAll((els) => els.map((el) => el.dataset.do)),
    ['route-busan:' + target.id],
  )
  await p.locator(`[data-do="route-busan:${target.id}"]`).click()
  assert.equal(await text('h1'), target.name)
  assert.equal(await count('#result.check'), 1)
  await goBack()
  await at('01', 12)
  await gear('camper')
  console.log('PASS 12번 출발·장비 변경·부산 확인 필요 장소 왕복')

  // 7번에는 기존 카드만 있고 대안 버튼은 울산 카드를 연다.
  await p.locator('.slot[data-do="pitch:7"]').click()
  assert.deepEqual([await count('.routes'), await count('.near')], [0, 1])
  await p.locator('[data-do="route-open"]').click()
  assert.equal(await focused(), 'near-title')

  // 14.9kg이면 다시 8→7 체험이다.
  await p.locator('.slot[data-do="pitch:8"]').click()
  await weigh('14.9')
  assert.equal(await count('.routes'), 0)
  await p.locator('.to-seven').click()
  await at('01', 7)
  assert.equal(await count('#result.pass'), 1)
  // 7번 상단의 만석 바로가기와 키보드 건너뛰기가 서로 가로채지 않는다.
  await p.locator('.skip').focus()
  await p.keyboard.press('Enter')
  assert.ok(await p.locator('.return-eight').evaluate((el) => el === document.activeElement))
  await p.keyboard.press('Enter')
  await at('01', 8)
  await p.locator('.to-seven').click()
  await p.locator('.soldout-jump').click()
  assert.equal(await focused(), 'soldout-title')
  await p.locator('#soldout-title').click()
  console.log('PASS 7번 기존 카드·14.9kg 8→7·키보드 복귀와 만석 바로가기')

  // 조건을 기억하고 다시 열어도 8번에서 바로 이어진다.
  await p.locator('header [data-do="profile"]').click()
  await p.fill('#kg0', '15')
  await p.setChecked('#remember', true)
  await apply()
  await p.reload()
  await p.locator('.routes').waitFor()
  await at('01', 8)
  assert.match(await text('#route-result'), /2면 104·111번/)
  await p.locator('[data-do="route-ulsan"]').click()
  await at('17', 111)
  await goBack()
  await at('01', 8)
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [500, 560],
    [768, 1024],
    [1280, 720],
  ]) {
    await p.setViewportSize({ width, height })
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}×${height} 가로 넘침`)
  }
  console.log('PASS 저장 후 재진입·화면 폭')

  // 개인 모달에서 8kg 텐트 예시를 적용하고 삼락으로 떠나도 출발한 부산항 번호로 돌아온다.
  const samrak = camps.find((c) => c.slug === camp('01').slug && c.name.includes('삼락'))
  assert.ok(samrak)
  const openPersonal = () => p.locator('main [data-do="personal"]').first().click()
  const goSamrak = async () => {
    const other = p.locator(`#modal [data-do="other:${samrak.id}"]`).first()
    await other.evaluate((el) => {
      for (let box = el.closest('details'); box; box = box.parentElement.closest('details')) box.open = true
    })
    await other.click()
    await closed()
    assert.equal(await text('h1'), samrak.name)
  }
  await gear('tent')
  await openPersonal()
  await p.locator('#modal [data-do^="example:"]').filter({ hasText: /(^|\D)8\s*kg/ }).first().click()
  await p.locator('#modal [data-do="personal-apply"]').click()
  assert.match(await text('header [data-do="profile"]'), /(^|\D)8kg/)
  assert.equal(await count('main [data-do="gear:tent"][aria-pressed="true"]'), 1)
  await goSamrak()
  assert.match(await text('.near-back'), /8번으로/)
  await goBack()
  await at('01', 8)
  for (const number of [7, 12]) {
    await p.locator(`.slot[data-do="pitch:${number}"]`).click()
    await openPersonal()
    await goSamrak()
    // 떠난 곳에서 모달로 다시 이동해도 처음 떠난 부산항을 지킨다.
    await openPersonal()
    await goSamrak()
    await goBack()
    await at('01', number)
  }
  // 부산항에서 떠나지 않았다면 복귀 버튼을 만들지 않는다.
  await p.locator('header [data-do="directory"]').evaluate((el) => el.click())
  await p.locator(`#modal [data-do="dir:${samrak.key}"]`).click()
  await closed()
  assert.equal(await count('.near-return'), 0)
  await openPersonal()
  await goSamrak()
  assert.equal(await count('.near-return'), 0)
  console.log('PASS 개인 모달 8kg 텐트·삼락 왕복·복귀 원본 유지')

  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  server.kill()
}
