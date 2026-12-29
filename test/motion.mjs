import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import camps from '../data/camps.json' with { type: 'json' }
import { art } from '../src/scenery.mjs'
import { landscape, palette } from '../src/landscape.mjs'
const dir = '.qa/motion'
mkdirSync(dir, { recursive: true })
const launch = {
  executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
}
const browser = await chromium.launch(launch)
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('request', (r) => {
  if (/^https?:/.test(r.url())) errors.push(r.url().split('/')[2])
})
page.setDefaultTimeout(3500)
const click = (action) => page.locator(`[data-do="${action}"]`).first().click()
const animations = () =>
  page
    .locator('.scene')
    .evaluate((el) => el.getAnimations({ subtree: true }).map((a) => a.animationName))
const check = async (state, n) => {
  assert.equal(await page.locator('#result.' + state).count(), 1)
  assert.equal(await page.locator('.scene .land.' + state + ' text').textContent(), String(n))
  assert.equal(await page.locator('.slot[aria-pressed=true]').innerText(), String(n))
  assert.equal(await page.locator('.scene .pant').count(), Number(state === 'pass'))
  assert.equal(await page.locator('.scene .blink').count(), Number(state !== 'pass'))
}
const fit = async () =>
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth === innerWidth &&
        document.querySelector('#modal').scrollWidth <= document.querySelector('#modal').clientWidth,
    ),
  )
async function card(name) {
  try {
    await page.locator('#save-card:enabled').waitFor()
  } catch (error) {
    console.error(
      name,
      await page
        .locator('dialog')
        .evaluate((d) => [
          d.open,
          d.querySelector('#card-status')?.textContent,
          d.querySelector('img')?.naturalWidth,
          window.printed?.length,
        ]),
      errors,
    )
    throw error
  }
  await fit()
  const img = page.locator('#card-preview')
  const { src, width, height } = await img.evaluate((el) => ({
    src: el.src,
    width: el.naturalWidth,
    height: el.naturalHeight,
  }))
  assert.deepEqual([width, height], [1080, 1350])
  const raw = Buffer.from(src.split(',')[1], 'base64')
  if (name) writeFileSync(`${dir}/${name}.png`, raw)
  const text = await page.locator('textarea').inputValue()
  for (const part of ['h1', '#result h2', '#result p']) {
    const value = await page.locator(part).textContent()
    assert.ok(text.includes(value), value)
    assert.ok((await img.getAttribute('alt')).includes(value), value)
    assert.ok((await page.evaluate(() => window.printed)).includes(value.replaceAll(/\s/g, '')), value)
  }
  assert.ok(text.includes('출처 GenRank.com'))
  return raw
}
async function compareScenery(page, key) {
  const { scene, card, error } = await page.evaluate(async () => {
    const stage = document.querySelector('.scene .land').cloneNode(true)
    stage.setAttribute('width', '2400')
    stage.setAttribute('height', '990')
    const img = new Image()
    img.src =
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(new XMLSerializer().serializeToString(stage))
    await img.decode()
    // Top 120 px of the illustration only. Exclude the header, lettering, dog and sign.
    const crop = (source, y, h) => {
      const canvas = document.createElement('canvas')
      canvas.width = 1080
      canvas.height = 120
      const ctx = canvas.getContext('2d')
      ctx.drawImage(source, 0, y, 1080, h)
      return { pixels: ctx.getImageData(0, 0, 1080, 120).data, url: canvas.toDataURL() }
    }
    const a = crop(img, 0, 446)
    const b = crop(document.querySelector('#card-preview'), -259, 1350)
    const diff = a.pixels.reduce((sum, v, i) => sum + Math.abs(v - b.pixels[i]), 0)
    return { scene: a.url, card: b.url, error: diff / a.pixels.length }
  })
  assert.ok(error < 1, key + ' 장면과 엽서 배경 차이 ' + error)
  return { scene, card }
}
const route = (path = '') => new URL('../dist/' + path + 'index.html', import.meta.url).href
try {
  await page.addInitScript(() => {
    window.printed = ''
    const fill = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
      if (value === '미자는 7번까지') window.printed = ''
      window.printed += value.replaceAll(/\s/g, '')
      return fill.call(this, value, ...args)
    }
  })
  await page.goto(route())
  await check('block', 8)
  assert.ok((await animations()).includes('stop'))
  await click('pitch:7')
  await check('pass', 7)
  const animTime = () => page.locator('.dubu').evaluate((el) => el.getAnimations()[0]?.currentTime)
  assert.ok((await animations()).includes('leap'))
  const sample = (t) =>
    page.locator('.scene').evaluate((el, t) => {
      for (const a of el.getAnimations({ subtree: true })) {
        a.pause()
        a.currentTime = t
      }
      return {
        top: el.querySelector('.dubu').getBoundingClientRect().y,
        lowestPaw: Math.max(
          ...Array.from(el.querySelectorAll('.leg'), (leg) => leg.getBoundingClientRect().bottom),
        ),
      }
    }, t)
  const airborne = await sample(470)
  const landed = await sample(1800)
  assert.ok(landed.top > airborne.top + 12)
  // Ear rotation alone changes the head's bounding box. All four feet must leave the ground.
  assert.ok(landed.lowestPaw > airborne.lowestPaw + 12, 'four paws clear the ground')
  await click('replay')
  assert.ok((await animTime()) < 1000)
  await sample(1800)
  await page.locator('.dubu .head').click()
  assert.ok((await animTime()) < 1000)
  await click('share')
  await card('postcard-7')
  await page.screenshot({ path: dir + '/mobile.png' })
  await click('dismiss')
  await click('pitch:17')
  await check('block', 17)
  await click('gear:tent')
  await check('pass', 17)
  assert.equal(await page.locator('.lamp').count(), 1)
  await click('share')
  await card('postcard-17')
  await click('dismiss')
  console.log('PASS 8→7 점프·다시 보기·미자 터치와 17번 텐트 전환, 파일로 연 엽서 두 장')
  const toggle = page.locator('[data-do=motion]')
  await toggle.focus()
  await page.keyboard.press('Enter')
  assert.deepEqual(await animations(), [])
  await click('gear:camper')
  await check('block', 17)
  assert.deepEqual(await animations(), [])
  await click('motion')
  await page.evaluate(() =>
    [7, 8, 17, 7, 8, 7].forEach((n) => document.querySelector(`[data-do="pitch:${n}"].slot`).click()),
  )
  await check('pass', 7)
  assert.ok(!(await animations()).includes('stop'))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.deepEqual(await animations(), [])
  assert.equal(await toggle.isVisible(), false)
  await click('pitch:8')
  await check('block', 8)
  assert.deepEqual(await animations(), [])
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  assert.ok((await animations()).includes('stop'))
  console.log('PASS 키보드 정지, 연속 전환, 동작 줄이기 및 복원')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const sceneCrops = new Set(),
    cardCrops = new Set()
  const variants = new Set(),
    pictures = new Set(),
    labels = new Set()
  for (const { key, name } of camps) {
    await page.goto(route('camp/' + key + '/'))
    assert.equal(await page.locator('h1').textContent(), name)
    assert.equal(await page.locator('.scene').getAttribute('data-locale'), key)
    assert.equal(await page.locator('.scene .land').count(), 1)
    assert.deepEqual(await animations(), [])
    variants.add(landscape(key, 'x'))
    labels.add(palette(key).label)
    const cover = readFileSync('covers/camp-' + key + '.png')
    assert.deepEqual([cover.readUInt32BE(16), cover.readUInt32BE(20)], [1200, 630])
    await click('share')
    const bytes = await card('camp-' + key)
    pictures.add(bytes.toString('base64'))
    const crop = await compareScenery(page, key)
    sceneCrops.add(crop.scene)
    cardCrops.add(crop.card)
    assert.ok(
      (await page.evaluate(() => window.printed)).includes(palette(key).label.replaceAll(/\s/g, '')),
    )
    assert.ok((await page.evaluate(() => window.printed)).includes(key + '/32'), key + ' 도장')
    await click('dismiss')
  }
  assert.deepEqual([variants.size, pictures.size, labels.size], [32, 32, 32])
  assert.deepEqual([sceneCrops.size, cardCrops.size], [32, 32])
  assert.ok(!variants.has(landscape('00', 'x')))
  console.log('PASS 32개 풍경·표제·커버와 PNG, 화면·문구·이미지의 판정 근거 일치')
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto(route('camp/15/'))
  await click('profile')
  await click('count:4')
  const weights = ['1', '2', '3', '4'].map((d) => d + '.' + d.repeat(30))
  for (let i = 0; i < 4; i++) await page.fill('#kg' + i, weights[i])
  await page.selectOption('#vehicle', 'caravan')
  await page.click('#settings .primary')
  assert.ok((await page.locator('.scene').innerHTML()).includes('M267 232H318'))
  assert.notEqual(art('camper', null, 'check', '15'), art('caravan', null, 'check', '15'))
  await click('share')
  await card()
  await page.check('#show-weight')
  await card('long')
  for (const w of weights) assert.ok((await page.evaluate(() => window.printed)).includes(w + 'kg'))
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })),
  )
  await click('share')
  await card()
  assert.equal(await page.isChecked('#show-weight'), false)
  for (const w of weights) assert.ok(!(await page.evaluate(() => window.printed)).includes(w + 'kg'))
  await page.reload()
  assert.equal(await page.locator('#modal').isVisible(), false)
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [768, 1024],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height })
    await page.goto(route())
    await page.locator('#result button').click()
    await page.locator('.slot[data-do="pitch:17"]').click()
    await click('gear:tent')
    const positions = await page.evaluate(() => {
      const { top, bottom } = document.querySelector('.card-open').getBoundingClientRect()
      const end = document.querySelector('#result').getBoundingClientRect().bottom
      return { top, bottom, end }
    })
    assert.ok(
      positions.top >= 0 && positions.bottom <= height && positions.end <= height,
      `${width}: ${JSON.stringify(positions)}`,
    )
  }
  await page.setViewportSize({ width: 1024, height: 540 })
  await page.goto(route())
  await page.locator('.slot[data-do="pitch:17"]').click()
  await click('gear:tent')
  assert.ok((await page.locator('.scene').boundingBox()).y >= 0)
  assert.ok(
    await page.locator('#result').evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
  )
  console.log('PASS 320·390·768·1280에서 텐트 전환 후 공유 버튼, 장면, 결과 동시 표시')
  assert.deepEqual(errors, [])
  console.log('PASS 최장 시설명·32자리 체중 4개·카라반·복원 이벤트·새로고침·외부 HTTP 요청 없음')
} finally {
  await browser.close()
}
