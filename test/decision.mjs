// 12월 공개 데이터로 재현한다. 실제 예약처와 클립보드에 접근하지 않는다.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'

const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
})
const url = 'http://mija.test/'
const body = readFileSync('dist/index.html', 'utf8')
const port = JSON.parse(readFileSync('data/camps.json', 'utf8')).find(c => c.key === '01')
try {
  for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [820, 1180], [1366, 840]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    const errors = []
    page.setDefaultTimeout(4000)
    page.on('pageerror', e => errors.push(e.message))
    await page.route('**/*', route => {
      if (route.request().url() === url) return route.fulfill({ body, contentType: 'text/html' })
      errors.push('예상하지 않은 외부 요청')
      return route.abort()
    })
    const el = selector => page.locator(selector)
    const act = id => el(`[data-do="${id}"]`)
    const fit = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    await page.goto(url)
    await el('.to-seven').click()
    await el('.card-open').click()
    const message = await el('textarea').inputValue()
    assert.match(message, /24건 중 후보가 있는 답변은 20건, 부산항을 빼면 0건/)
    assert.match(message, /A7이 찼다면 1·2·3·4·5·6번/)
    assert.doesNotMatch(message, /11kg/)
    await page.keyboard.press('Escape')
    await el('.soldout-jump').click()
    await fit()
    assert.equal(await el('.punch-lost').count(), 20)
    await act('weight-preview').press('Enter')
    assert.equal(await el('.soldout-shift:focus').count(), 1)
    assert.match(await el('.soldout-shift').innerText(), /화명오토캠핑장[\s\S]+삼락오토캠핑장/)
    assert.match(await el('.soldout-drop').innerText(), /8kg 이하/)
    assert.equal(await el('.punch-kept').count(), 17)
    assert.equal(await el('.punch-lost').count(), 6)
    assert.equal(await act('soldout-ulsan').count(), 0)
    await fit()
    await act('soldout-mine').click()
    await act('soldout-scope:seat').click()
    assert.equal(await el('.punch-kept').count(), 20)
    assert.equal(await el('.spare-pitches button').count(), 6)
    await fit()
    await act('spare:6').click()
    assert.equal(await el('.slot[aria-pressed=true]').innerText(), '6')
    assert.equal(await el('#result a.primary').getAttribute('href'), port.links[2][1])
    assert.match(await el('header [data-do=profile]').innerText(), /11kg/)
    assert.deepEqual(errors, [])
    // 첫 클릭으로 화면이 바뀌어도 같은 위치에서 두 번째 버튼이 동작하면 안 된다.
    await page.goto(url)
    await el('.to-seven').click()
    await el('.soldout-jump').click()
    await act('soldout-scope:seat').click()
    await act('spare:6').dblclick()
    assert.equal(await el('#modal[open]').count(), 0)
    assert.equal(await el('.slot[aria-pressed=true]').innerText(), '6')
    assert.ok(await el('#right:focus').count())
    await page.goto(url)
    await el('.to-seven').click()
    await el('.soldout-jump').click()
    await act('weight-preview').dblclick()
    assert.equal(await el('.soldout-shift:focus').count(), 1)
    assert.equal(await el('#modal[open]').count(), 0)
    assert.equal(await el('.punch-kept').count(), 17)
    assert.deepEqual(errors, [])
    await page.close()
    console.log('PASS', width, '7번 공유 → 만석 → 100g 근거 → 내 조건 → A7만 마감 → 6번·공식 예약 링크')
  }
} finally {
  await browser.close()
}
