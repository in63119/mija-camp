import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { KEY } from '../src/remember.mjs'

// 브라우저에서 공유·다운로드로 넘기는 최종 경계만 기록한다.
const server = spawn(process.execPath, ['src/serve.mjs'], { env: { ...process.env, PORT: '0' } })
let browser
try {
  const url = (await once(server.stdout, 'data'))[0].toString().trim()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  })
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } })
  ctx.setDefaultTimeout(4000)
  const errors = []
  await ctx.route('**/*', (r) => {
    if (r.request().url().startsWith('data:') || new URL(r.request().url()).origin === url)
      return r.continue()
    errors.push('외부 요청')
    return r.abort()
  })
  const open = async (mute = false) => {
    const p = await ctx.newPage()
    p.on('pageerror', (e) => errors.push(e.message))
    await p.addInitScript((missing) => {
      if (missing) window.addEventListener('storage', (e) => e.stopImmediatePropagation(), true)
      window.effects = { downloads: 0, shares: 0 }
      HTMLAnchorElement.prototype.click = function () {
        if (this.download && this.href.startsWith('data:image/png')) window.effects.downloads++
      }
      navigator.canShare = () => true
      navigator.share = async ({ files }) => {
        if (files.length !== 1 || files[0].type !== 'image/png' || !files[0].size) throw Error('파일 불일치')
        window.effects.shares++
      }
    }, mute)
    await p.goto(url)
    return p
  }
  const edit = (p) => p.locator('header [data-do=profile]').click()
  const change = async (p, name, kg = '9.25') => {
    await edit(p)
    await p.fill('#name0', name)
    await p.fill('#kg0', kg)
    await p.check('#remember')
    await p.click('#settings .primary')
  }
  const erase = (p) => p.click('[data-do=forget]')
  const close = (p) => p.keyboard.press('Escape')
  const raw = (p) => p.evaluate((key) => localStorage.getItem(key), KEY)
  const read = (p) => p.innerText('#memory-note')
  const failures = []
  const check = (what, ok) => {
    if (!ok) failures.push(what)
  }
  const stranger = await open()
  const b = await open()
  await change(b, '처음')
  for (const muted of [false, true]) {
    const a = muted ? await open(true) : stranger
    await edit(a)
    await change(b, a === stranger ? '두번째' : '세번째')
    const latest = await raw(b)
    await erase(a)
    check('다른 탭의 저장값 보호 ' + (a === stranger ? '미동의' : '알림 유실'), (await raw(b)) === latest)
    await close(a)
    if ((await raw(b)) !== latest) await change(b, '복구')
  }
  await change(b, '보리')
  for (const id of ['save-card', 'send-card', 'show-weight']) {
    const a = await open(true)
    const prepare = async () => {
      await a.locator('main [data-do=share]').first().click()
      await a.check('#show-name')
      await a.check('#show-weight')
      await a.locator('#send-card:visible').waitFor()
      assert.match(await a.locator('#card-preview').getAttribute('alt'), /보리 9.25kg/)
    }
    await prepare()
    for (const selector of ['#save-card', '#send-card']) await a.click(selector)
    const count = () => a.evaluate(() => window.effects)
    assert.deepEqual(await count(), { downloads: 1, shares: 1 })
    if (id === 'send-card') await change(b, '새이름')
    else {
      await edit(b)
      await erase(b)
      await close(b)
    }
    await a.click('#' + id)
    await a.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
    check(id + ' 예전 엽서 폐기', (await a.locator('#modal[open]').count()) === 0)
    const result = await count()
    check(id + ' 저장·공유 추가 전달 0건', result.downloads === 1 && result.shares === 1)
    await a.close()
    await change(b, '보리')
  }
  // 같은 저장값을 쓰던 두 탭에서 알림이 누락돼도 이전 조건으로 예약처를 열면 안 된다.
  for (const action of ['.to-seven', '.personal-places li.pass .go-place', '.booking a']) {
    await change(b, '봄', '8.1')
    const a = await open(true)
    if (action.includes('go-place')) await a.click('.news-open')
    if (action === '.booking a') await a.click('.to-seven')
    await a.locator(action).first().waitFor()
    await a.evaluate(() => {
      window.link = 0
      document.addEventListener('click', (e) => {
        if (!e.target.closest('a[href]')) return
        window.link++
        e.preventDefault()
      })
    })
    await change(b, '여름', '16.2')
    await a.locator(action).first().click()
    check(action + ' 최신 프로필', (await a.innerText('header .edit b')).replace(/\s+/g, ' ') === '여름 · 16.2kg')
    check(action + ' 예약처 이동 안 함', !(await a.evaluate(() => window.link)))
    check(action + ' 이전 후보 폐기', (await a.locator('dialog[open],.booking a,#result.pass').count()) === 0)
    await a.close()
  }
  await change(b, '보리')
  const revoked = await open()
  await revoked.locator('main [data-do=share]').first().click()
  await revoked.check('#show-name')
  await revoked.locator('#send-card:visible').waitFor()
  await revoked.evaluate(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError')
      },
    })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => (window.leaked = true) },
    })
  })
  await edit(b)
  await erase(b)
  await close(b)
  await revoked.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'))
    document.querySelector('dialog[open] [data-do=copy]')?.click()
  })
  check(
    '복원 후 읽기 차단 시 엽서 폐기',
    (await revoked.locator('dialog[open]').count()) === 0 && !(await revoked.evaluate(() => window.leaked)),
  )
  await revoked.close()
  check('삭제 성공 메시지', /지웠/.test(await read(b)))
  await change(b, '보리')
  const known = await raw(b)
  await b.evaluate(() => {
    Storage.prototype.removeItem = () => {
      throw new DOMException('denied', 'SecurityError')
    }
  })
  await edit(b)
  await erase(b)
  await b.click('#settings .primary')
  check('삭제 실패 안내', /지우지 못/.test(await read(b)))
  check('실패 후 기존 기록 불변', (await raw(b)) === known)
  const locked = await open()
  await edit(locked)
  await locked.evaluate(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError')
      },
    })
  })
  await erase(locked)
  await locked.click('#settings .primary')
  check('읽기 권한까지 사라진 경우 삭제 실패 안내 유지', /지우지 못/.test(await read(locked)))
  await locked.reload()
  check('권한 복구 후 기록 잔존 확인', (await raw(locked)) === known)
  await locked.close()
  const recovering = await open()
  await edit(recovering)
  await recovering.evaluate(() => {
    const old = Object.getOwnPropertyDescriptor(window, 'localStorage')
    window.restore = () => Object.defineProperty(window, 'localStorage', old)
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('blocked', 'SecurityError')
      },
    })
  })
  await erase(recovering)
  await recovering.click('#settings .primary')
  check('삭제 여부 미확인', /지우지 못/.test(await read(recovering)))
  await b.evaluate(() => localStorage.clear())
  await recovering.evaluate(() => {
    window.restore()
    document.dispatchEvent(new Event('visibilitychange'))
  })
  check('권한 복원과 빈 값 확인 뒤 오류 해제', !/지우지 못/.test(await read(recovering)))
  assert.equal(await raw(recovering), null)
  await recovering.close()
  const independent = await browser.newContext({ reducedMotion: 'reduce' })
  independent.setDefaultTimeout(4000)
  const car = await independent.newPage()
  await car.goto(url)
  await edit(car)
  await car.selectOption('#vehicle', 'caravan')
  await car.fill('#length', '5.4321')
  await car.click('#settings .primary')
  assert.equal(await raw(car), null)
  await edit(car)
  await car.click('[data-do=reset]')
  assert.equal(await car.inputValue('#length'), '')
  await car.click('#settings [data-do="gear:tent"]')
  await car.check('#remember')
  await car.click('#settings .primary')
  const stored = JSON.parse(await raw(car)).profile
  check('초기화한 차량 미저장', stored.gear === 'tent' && stored.vehicle === 'unknown' && !stored.length)
  await car.reload()
  await edit(car)
  await car.click('#settings [data-do="gear:camper"]')
  check('초기화한 전장 재등장 방지', (await car.inputValue('#length')) === '')
  await independent.close()
  await ctx.close()
  assert.deepEqual(errors, [])
  assert.deepEqual(failures, [])
  console.log(
    'PASS C7·8 삭제 성공·실패 안내, 다른 탭의 새 값 보존, 알림 유실 후 이전 엽서 폐기, PNG 저장·공유 각 정상 1회와 추가 0회',
  )
} finally {
  await browser?.close()
  server.kill()
}
