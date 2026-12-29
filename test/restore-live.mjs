import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { parseFeed, pinsOf, FEED_URL } from '../src/live-feed.mjs'
// MIJA_LIVE=1 빌드 후 사용한다. GitHub 공개 문서 응답만 가로챈다.
const data = JSON.parse(fs.readFileSync('data/answers.json')),
  camps = JSON.parse(fs.readFileSync('data/camps.json'))
const { weeks, answers } = data
const id = (key) => camps.find((c) => c.key === key).id
const t = Date.parse(data.captured)
const f = (tick, mode) => {
  const changed = structuredClone(answers)
  for (const a of changed)
    if (a.slug.endsWith('--busan')) {
      if (mode === 1) a.places = a.places.filter((x) => x.id !== id('28'))
      if (mode === 2) a.places = []
      if (mode === 3) a.places = [{ id: id('02'), name: camps.find((c) => c.key === '02').name, rank: 1 }]
      if (mode === 4) a.places = a.places.filter((x) => x.id !== id('01'))
    }
  return parseFeed(
    {
      version: 1,
      state: 'ok',
      captured: new Date(t + tick * 60000).toISOString(),
      checked: new Date(t + tick * 60000).toISOString(),
      weeks,
      answers: changed,
    },
    pinsOf(answers),
  )
}
let b
const app = spawn(process.execPath, ['src/serve.mjs'], { env: { ...process.env, PORT: 0 } })
try {
  const url = String((await once(app.stdout, 'data'))[0]).trim()
  b = await chromium.launch({
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  })
  for (const what of ['gone', 'camp', 'both']) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
    p.setDefaultTimeout(3800)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    let payload = f(1, what === 'camp' ? 4 : 0),
      calls = 0
    await p.clock.install({ time: new Date(t + 3600000) })
    await p.route('**/*', (r) => {
      if (
        r
          .request()
          .url()
          .startsWith(url + '/')
      )
        return r.continue()
      assert.equal(r.request().url(), FEED_URL)
      calls++
      return r.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'text/plain',
        body: JSON.stringify(payload),
      })
    })
    const l = (s) => p.locator(s),
      tap = (s) => l(s).first().click()
    await p.goto(url + (what === 'camp' ? '/camp/01/' : '/'))
    if (what === 'camp') await tap('[data-do=live-apply]:enabled')
    await l('#live-title').filter({ hasText: '최신 자료까지' }).waitFor()
    if (what === 'camp') {
      assert.match(await l('#catalog-title').innerText(), /부산항/)
      assert.equal(await l('#result').count(), 0)
      assert.match(await l('#catalog').innerText(), /나오지 않았어요/)
      console.log('PASS deep link loses listing, keeps original rules')
      await p.close()
      continue
    }
    await tap('.slot[data-do="pitch:12"]')
    await tap('header .edit')
    await p.fill('#kg0', '15')
    await tap('#settings .primary')
    await tap('[data-do="route-busan:' + id('28') + '"]')
    assert.match(await l('h1').innerText(), /구덕/)
    const change = async (mode) => {
      payload = f(calls + 1, mode)
      await tap('[data-do=live-retry]')
      await tap('[data-do=live-apply]:enabled')
    }
    await change(what === 'gone' ? 1 : 2)
    if (what === 'gone') {
      assert.equal(await l('.slot[aria-pressed=true]').innerText(), '12')
      assert.match(await l('h1').innerText(), /부산항/)
      assert.equal(await l('.near-back').count(), 0)
    } else {
      assert.equal(await l('#result').count(), 0)
      await change(3)
      assert.equal(await l('#result').count(), 0, 'do not auto-select another facility on next refresh')
      assert.match(await l('#right').innerText(), /사라|고르|골라/)
      await tap('[data-do="place:' + id('02') + '"]')
      assert.match(await l('h1').innerText(), /영도/)
    }
    assert.equal(calls, what === 'gone' ? 2 : 3)
    assert.deepEqual(errors, [])
    console.log('PASS', what, calls)
    await p.close()
  }
} finally {
  app.kill()
  await b?.close()
}
