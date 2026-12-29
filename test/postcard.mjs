import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { chromium } from 'playwright-core'

// Let Chrome draw and encode the actual card. Only hold or fail its completion callback.
// Never open an OS share sheet or use the user's clipboard.
function instrument() {
  const qa = (window.qa = { shares: [], copies: [], supported: true })
  const labels = new WeakMap()
  const boxes = new WeakMap()
  const fill = CanvasRenderingContext2D.prototype.fillText
  CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
    labels.set(this.canvas, (labels.get(this.canvas) || '') + text + '\n')
    // 회전과 최대 폭까지 반영한 실제 글자 영역을 남긴다.
    const [x, y, max = Infinity] = args
    const m = this.measureText(text)
    const squeeze = Math.min(1, max / m.width)
    const t = this.getTransform()
    const points = [-m.actualBoundingBoxLeft * squeeze, m.actualBoundingBoxRight * squeeze].flatMap((dx) =>
      [-m.actualBoundingBoxAscent, m.actualBoundingBoxDescent].map((dy) =>
        t.transformPoint(new DOMPoint(x + dx, y + dy)),
      ),
    )
    const xs = points.map((p) => p.x),
      ys = points.map((p) => p.y)
    const box = {
      text,
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...ys),
      bottom: Math.max(...ys),
    }
    boxes.set(this.canvas, [...(boxes.get(this.canvas) || []), box])
    return fill.call(this, text, ...args)
  }
  const encode = HTMLCanvasElement.prototype.toDataURL
  HTMLCanvasElement.prototype.toDataURL = function (...args) {
    qa.labels = labels.get(this) || ''
    labels.delete(this)
    qa.boxes = boxes.get(this) || []
    boxes.delete(this)
    const src = encode.apply(this, args)
    if (qa.next === 'fail') {
      qa.next = undefined
      return 'data:,'
    }
    return src
  }
  const decode = HTMLImageElement.prototype.decode
  HTMLImageElement.prototype.decode = async function () {
    if (this.id !== 'card-preview' || qa.next !== 'hold') return decode.call(this)
    qa.next = undefined
    await decode.call(this)
    await new Promise((resolve) => {
      qa.release = resolve
    })
  }
  Object.defineProperties(navigator, {
    clipboard: {
      value: {
        async writeText(text) {
          qa.copies.push(text)
          if (qa.deferCopy) await new Promise((resolve) => (qa.finishCopy = resolve))
        },
      },
    },
    canShare: {
      value: ({ files }) => qa.supported && files?.length === 1 && files[0].type === 'image/png',
    },
    share: {
      value(payload) {
        qa.shares.push({ payload, active: navigator.userActivation.isActive })
        return new Promise((resolve, reject) => {
          qa.finishShare = (error) => (error ? reject(new DOMException(error, error)) : resolve())
        })
      },
    },
  })
  qa.bytes = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result.split(',')[1])
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(file)
    })
}

mkdirSync('.qa/motion', { recursive: true })
const temp = mkdtempSync('.qa/motion/postcard-')
const server = spawn(process.execPath, ['src/serve.mjs'], { env: { ...process.env, PORT: '0' } })
let browser
try {
  const url = (await once(server.stdout, 'data'))[0].toString().trim()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    downloadsPath: temp,
  })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(3500)
  const errors = [],
    downloads = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('download', (file) => downloads.push(file.suggestedFilename()))
  await page.route('**/*', (route) => {
    const target = new URL(route.request().url())
    if (target.origin === url || target.protocol === 'data:') return route.continue()
    errors.push(target.origin)
    return route.abort()
  })
  await page.addInitScript(instrument)
  const click = (action) =>
    page
      .locator('[data-do="' + action + '"]')
      .first()
      .click()
  const weight = page.locator('#show-weight')
  const text = () => page.locator('textarea').inputValue()
  const status = page.locator('#card-status')
  const img = page.locator('img#card-preview[src]:visible')
  const save = page.locator('button#save-card')
  const send = page.locator('button#send-card')
  const next = (mode) => page.evaluate((mode) => (qa.next = mode), mode)
  const frames = () =>
    page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
  async function release() {
    await page.evaluate(() => {
      qa.release()
      delete qa.release
    })
    await frames()
  }
  async function unavailable() {
    assert.equal(await img.count(), 0, 'A stale preview is still visible')
    assert.equal(await page.locator('#save-card:visible:enabled,#send-card:visible:enabled').count(), 0)
  }
  async function held() {
    await page.waitForFunction(() => typeof qa.release === 'function')
    await unavailable()
  }
  async function preview() {
    await page.locator('#save-card:enabled').waitFor()
    const { width, height, bytes } = await img.evaluate(async (image) => {
      await image.decode()
      const blob = await (await fetch(image.src)).blob()
      return { width: image.naturalWidth, height: image.naturalHeight, bytes: await qa.bytes(blob) }
    })
    assert.deepEqual([width, height], [1080, 1350])
    return Buffer.from(bytes, 'base64')
  }
  const printed = async () => ({
    ...(await page.evaluate(() => ({ labels: qa.labels, boxes: qa.boxes }))),
    alt: await img.getAttribute('alt'),
  })
  // 기대값은 하드코딩하지 않고 같은 창의 공유 문구에서 읽는다.
  async function nightBand() {
    const message = await text()
    const { labels, boxes, alt } = await printed()
    const facts = message.match(
      /부산 AI 답변 (\d+)건 중 후보가 있는 답변은 (\d+)건, 부산항을 빼면 (\d+)건입니다\. \((.+ 시작 주)\)/,
    )
    assert.ok(facts, message)
    const [, answered, total, after, period] = facts
    const seats = message.match(/A7이 찼다면 (.+)번도/)
    const band = [
      `부산항을 빼면 후보가 있는 답변 ${total}건 → ${after}건`,
      `부산 AI 답변 ${answered}건 · ${period} · 동반 수칙 기준`,
      ...(seats ? [`A7이 찼다면 ${seats[1]}번도 예약처에서 확인`] : []),
    ]
    const lines = labels.split('\n')
    for (const line of band) {
      assert.ok(lines.includes(line), 'Missing on canvas: ' + line)
      assert.ok(alt.includes(line), 'Missing in alt: ' + line)
    }
    if (!seats) assert.doesNotMatch(labels + alt, /A7이 찼다면/)
    const footer = lines.filter((line) => /^(규정 확인 |출처 GenRank\.com)/.test(line))
    assert.equal(footer.length, 2)
    for (const [i, a] of boxes.entries()) {
      const where = JSON.stringify(a)
      assert.ok(a.left >= 0 && a.right <= 1080 && a.top >= 18 && a.bottom <= 1350, where)
      if (band.includes(a.text)) assert.ok(a.top > 1049 && a.bottom < 1190, where)
      else if (footer.includes(a.text)) assert.ok(a.top > 1196, where)
      else assert.ok(a.bottom < 1041, where)
      for (const b of boxes.slice(i + 1))
        assert.ok(
          a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
          'Overlapping labels: ' + where + JSON.stringify(b),
        )
    }
  }
  async function noBand() {
    const { labels, alt } = await printed()
    assert.match(labels, /출처 GenRank\.com/)
    assert.doesNotMatch(labels + alt, /부산 AI 답변|부산항을 빼면|동반 수칙 기준|A7이 찼다면/)
  }
  async function effects(saves, shares) {
    await frames()
    assert.equal(downloads.length, saves)
    assert.equal(await page.evaluate(() => qa.shares.length), shares)
  }

  await page.goto(url)
  await page.locator('#result.block button').click()
  await next('hold')
  await click('share')
  await held()
  const plain = await text()
  assert.match(plain, /부산항.*7번 · 규정상 후보/)
  assert.match(plain, /15kg 미만/)
  assert.doesNotMatch(plain, /11\s*kg/)
  await click('copy')
  await page.locator('#copy-status').filter({ hasText: '복사했어요' }).waitFor()
  assert.deepEqual(await page.evaluate(() => qa.copies), [plain])
  await release()
  const original = await preview()
  assert.doesNotMatch(await page.evaluate(() => qa.labels), /11\s*kg/)
  await nightBand()
  await effects(0, 0)
  console.log('PASS 8→7번 후보, PNG 대기 중 문구 복사와 미리보기 완료')

  await next('hold')
  await weight.check()
  await held()
  assert.match(await text(), /11kg/)
  assert.match(await page.evaluate(() => qa.labels), /11\s*kg/)
  await page.evaluate(() => (qa.deferCopy = true))
  await click('copy')
  await page.waitForFunction(() => !!qa.finishCopy)
  await weight.uncheck()
  const current = await preview()
  assert.ok(current.equals(original), 'Opting out must restore the original weight-free card')
  await page.evaluate(() => {
    qa.finishCopy()
    qa.deferCopy = false
  })
  await release()
  assert.equal(await text(), plain)
  assert.doesNotMatch(await page.locator('#copy-status').innerText(), /복사했어요/)
  assert.ok((await preview()).equals(current), 'The late opt-in PNG replaced the latest preview')
  await effects(0, 0)
  console.log('PASS 체중 동의 철회 후 지연된 복사와 이전 PNG 무시')

  const [download] = await Promise.all([page.waitForEvent('download'), save.click()])
  assert.match(download.suggestedFilename(), /\.png$/i)
  assert.doesNotMatch(download.suggestedFilename(), /11\s*kg/i)
  await download.saveAs(temp + '/saved.png')
  const file = readFileSync(temp + '/saved.png')
  assert.equal(file.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.deepEqual([file.readUInt32BE(16), file.readUInt32BE(20)], [1080, 1350])
  assert.ok(file.equals(current), 'Downloaded bytes differ from the preview')
  await send.click()
  const sent = await page.evaluate(async () => {
    const {
      payload: { files, ...meta },
      active,
    } = qa.shares[0]
    return {
      active,
      count: files.length,
      name: files[0].name,
      type: files[0].type,
      meta,
      bytes: await qa.bytes(files[0]),
    }
  })
  assert.equal(sent.active, true)
  assert.equal(sent.count, 1)
  assert.equal(sent.type, 'image/png')
  assert.doesNotMatch(sent.name + JSON.stringify(sent.meta), /11\s*kg/i)
  assert.ok(file.equals(Buffer.from(sent.bytes, 'base64')), 'Shared bytes differ from the saved PNG')
  await page.evaluate(() => qa.finishShare())
  await effects(1, 1)
  await send.click()
  await page.evaluate(() => qa.finishShare('AbortError'))
  await status.filter({ hasText: '취소' }).waitFor()
  await effects(1, 2)
  console.log('PASS 실제 1080×1350 PNG 저장 1건, 모의 공유 성공·취소 각 1건, 추가 저장·공유 0건')

  await click('dismiss')
  await click('pitch:16')
  await click('share')
  const previous = await preview()
  assert.match(await text(), /16번 · 제한/)
  await noBand()
  await next('hold')
  await weight.check()
  await held()
  await page.keyboard.press('Escape')
  await click('pitch:17')
  await click('share')
  const blocked = await preview()
  assert.ok(!previous.equals(blocked), 'The 16th and 17th pitches have different restrictions')
  assert.equal(await weight.isChecked(), false)
  assert.match(await text(), /17번 · 제한/)
  await release()
  assert.ok((await preview()).equals(blocked), 'A dismissed card replaced the new preview')
  assert.doesNotMatch(await text(), /11\s*kg/)
  await effects(1, 2)
  console.log('PASS 16번 창 종료 후 17번 재진입, 이전 체중 포함 PNG 폐기')

  await weight.check()
  assert.ok(!(await preview()).equals(blocked), 'Opting in did not change the card')
  await next('fail')
  await weight.uncheck()
  await status.filter({ hasText: /실패|오류|못했|못해|없어|다시/ }).waitFor()
  await unavailable()
  await click('copy')
  await page.locator('#copy-status').filter({ hasText: '복사했어요' }).waitFor()
  assert.doesNotMatch(await text(), /11\s*kg/)
  assert.equal(await page.evaluate(() => qa.copies.at(-1)), await text())
  await page.locator('#retry-card').click()
  assert.ok((await preview()).equals(blocked))
  await effects(1, 2)
  await click('dismiss')
  await page.evaluate(() => (qa.supported = false))
  await page.locator('#result.block button').click()
  await click('share')
  const tent = await preview()
  assert.match(await text(), /17번 · 규정상 후보/)
  await noBand() // 같은 부산항의 다른 후보 자리에도 띠가 없다.
  assert.ok(!tent.equals(blocked), 'Tent and camper verdicts must differ')
  assert.equal(await send.isVisible(), false)
  assert.equal(await save.isVisible(), true)
  await effects(1, 2)
  console.log('PASS PNG 실패 시 이전 사진 차단·문구 유지, 텐트 전환 복구, 파일 공유 미지원 시 저장 가능')

  await click('dismiss')
  await click('profile')
  await page.fill('#kg0', '14.25')
  await page.locator('form .primary').click()
  await click('share')
  assert.ok((await preview()).equals(tent), 'Changing a private weight changed the exported card')
  assert.doesNotMatch(await text(), /14\.25/)
  await weight.check()
  assert.ok(!(await preview()).equals(tent))
  assert.match(await page.evaluate(() => qa.labels), /14\.25\s*kg/)
  await effects(1, 2)
  await page.evaluate(() => {
    qa.supported = true
    qa.deferCopy = true
  })
  await click('dismiss')
  await click('share')
  await preview()
  await send.click()
  await click('copy')
  await click('dismiss')
  await click('pitch:8')
  await click('share')
  await preview()
  await send.click()
  await click('copy')
  await effects(1, 3)
  assert.match(await status.innerText(), /끝난 뒤/)
  assert.match(await page.locator('#copy-status').innerText(), /끝난 뒤/)
  await page.evaluate(() => {
    qa.finishShare('NotAllowedError')
    qa.finishCopy()
  })
  await frames()
  assert.match(await status.innerText(), /다시 공유/)
  assert.match(await page.locator('#copy-status').innerText(), /다시 복사/)
  await send.click()
  await page.evaluate(() => qa.finishShare('NotAllowedError'))
  await status.filter({ hasText: '저장해 주세요' }).waitFor()
  await effects(1, 4)
  console.log('PASS 이전 공유·복사 대기 후 현재 카드 재시도 안내, 권한 거절 시 자동 저장 없음')
  await save.dblclick()
  await effects(2, 4)
  await save.focus()
  for (let i = 0; i < 3; i++) await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await effects(3, 4)
  console.log('PASS 더블클릭과 길게 누른 Enter는 각각 한 건만 다운로드')
  await click('dismiss')
  await page.setViewportSize({ width: 667, height: 375 })
  await click('share')
  await preview()
  const steps = []
  for (const key of [...Array(6).fill('Tab'), ...Array(5).fill('Shift+Tab')]) {
    await page.keyboard.press(key)
    steps.push(
      await page.evaluate(() => {
        const r = document.activeElement.getBoundingClientRect()
        return {
          target: document.activeElement.id || document.activeElement.tagName,
          header: document.querySelector('.pophead').getBoundingClientRect().bottom,
          top: r.top,
          bottom: r.bottom,
        }
      }),
    )
  }
  for (const id of ['show-weight', 'save-card', 'send-card']) {
    const entries = steps.filter((s) => s.target === id)
    assert.equal(entries.length, 2, JSON.stringify(steps))
    assert.ok(
      entries.every((s) => s.top >= s.header && s.bottom <= 375),
      JSON.stringify(entries),
    )
  }
  await click('dismiss')
  console.log('PASS 가로 화면에서 Tab과 Shift+Tab으로 체중과 저장·공유 버튼이 헤더에 가려지지 않음')

  // 처음 조건으로 다시 열어 7번 띠의 개인정보와 배치를 확인한다.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  await page.locator('#result.block button').click()
  await click('profile')
  await page.fill('#kg0', '14.25')
  await page.locator('form .primary').click()
  await click('share')
  assert.ok((await preview()).equals(original), 'The 7th pitch card revealed a private weight change')
  assert.doesNotMatch((await printed()).alt, /14\.25/)
  await nightBand()
  await weight.check()
  await preview()
  assert.match((await printed()).labels, /14\.25\s*kg/)
  await nightBand()
  await click('dismiss')
  // 가장 긴 이름 두 개와 체중을 모두 표시한다.
  const longNames = ['가나다라마바사아자차카타', '파하거너더러머버서어저처']
  await click('profile')
  await click('count:2')
  for (const [i, name] of longNames.entries()) {
    await page.fill('#name' + i, name)
    await page.fill('#kg' + i, '14.25')
  }
  await page.locator('form .primary').click()
  await click('share')
  await preview()
  assert.match(await text(), /7번 · 규정상 후보/)
  const hidden = await printed()
  for (const name of longNames) assert.ok(!(hidden.labels + hidden.alt).includes(name))
  await nightBand()
  await page.locator('#show-name').check()
  await preview()
  await weight.check()
  await preview()
  const shown = await printed()
  for (const name of longNames) assert.ok(shown.labels.includes(name + ' 14.25kg'))
  await nightBand()
  await click('dismiss')
  console.log('PASS 7번 밤바다 띠의 라벨·alt·겹침 없음, 긴 이름 2마리, 다른 자리 미노출')
  assert.deepEqual(errors, [])
  console.log('PASS 11kg·14.25kg 미동의 PNG 동일, 동의한 소수 체중만 표기, 외부 요청 없음')
} finally {
  await browser?.close()
  server.kill()
  rmSync(temp, { recursive: true, force: true })
}
