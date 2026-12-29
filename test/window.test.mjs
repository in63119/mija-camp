import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { kstSunday, parseFeed, pinsOf } from '../src/live-feed.mjs'
import { due, slotOf } from '../src/window.mjs'

const ms = Date.parse
const HOUR = 3_600_000

test('slotOf: 구간 경계와 날짜 넘김', () => {
  for (const [now, slot] of [
    ['2026-12-29T00:16:59.999Z', '2026-12-28T18:17:00Z'],
    ['2026-12-29T00:17:00Z', '2026-12-29T00:17:00Z'],
    ['2026-12-29T06:16:59.999Z', '2026-12-29T00:17:00Z'],
    ['2026-12-29T06:17:00Z', '2026-12-29T06:17:00Z'],
    ['2026-12-29T12:17:00Z', '2026-12-29T12:17:00Z'],
    ['2027-01-01T00:00:00Z', '2026-12-31T18:17:00Z'],
  ]) assert.equal(slotOf(ms(now)), ms(slot), now)
})

test('due: 결과와 무관하게 구간당 한 번, 다음 구간에 다시', () => {
  const now = ms('2026-12-29T08:00:00Z')
  assert.equal(due(null, now), true)
  assert.equal(due({ checked: '2026-12-29T06:16:59.999Z' }, now), true)
  for (const state of ['ok', 'pending', 'failed']) {
    const feed = { state, checked: '2026-12-29T06:17:00Z' }
    assert.equal(due(feed, now), false)
    assert.equal(due(feed, ms('2026-12-29T12:16:59.999Z')), false)
    assert.equal(due(feed, ms('2026-12-29T12:17:00Z')), true)
  }
  assert.equal(due({ checked: '2026-12-29T15:18:00+09:00' }, now), false)
  assert.equal(due({ checked: '2026-12-30T00:00:00Z' }, now), false) // 시계 역전
  assert.equal(due({ checked: 'bad' }, now), false)
  assert.equal(due(null, NaN), false)
})

test('due: 보완 입력은 현재 구간 시작만 허용', () => {
  const now = ms('2026-12-29T08:00:00Z')
  for (const slot of ['2026-12-29T06:17:00Z', '2026-12-29T06:17:00.000Z']) {
    assert.equal(due(null, now, slot), true)
    assert.equal(due({ checked: '2026-12-29T07:00:00Z' }, now, slot), false)
  }
  for (const slot of ['2026-12-29T00:17:00Z', '2026-12-29T12:17:00Z', '2026-12-29T06:18:00Z', '2026-12-29', 'bad', '', null, 0])
    assert.equal(due(null, now, slot), false, String(slot))
})

test('CLI: 최초, 확인됨, 지난 구간, 잘못된 입력', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'window-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const script = fileURLToPath(new URL('../src/window.mjs', import.meta.url))
  // 실제 시계와 무관하게 자식 프로세스와 테스트가 같은 시각을 쓴다.
  const now = ms('2026-12-29T08:00:00Z')
  const clock = 'data:text/javascript,' + encodeURIComponent(`Date.now = () => ${now}`)
  const run = (...args) => {
    const { status, stdout } = spawnSync(process.execPath, ['--import', clock, script, ...args], { encoding: 'utf8' })
    return [status, stdout]
  }
  const pins = pinsOf(JSON.parse(readFileSync(new URL('../data/answers.json', import.meta.url), 'utf8')).answers)
  const save = (name, at) => {
    const checked = new Date(at).toISOString()
    const sunday = ms(kstSunday(new Date(at)) + 'T00:00:00Z')
    const weeks = [0, 1, 2, 3].map((n) => new Date(sunday - n * 168 * HOUR).toISOString().slice(0, 10))
    const answers = weeks.flatMap((week) => [...pins].flatMap(([slug, pin]) =>
      ['a', 'b', 'c', 'd', 'e', 'f'].map((model) => ({
        slug, week, ...pin, method: '1', model, at: week + 'T00:00:00+09:00', status: 'empty', places: [], citations: [],
      }))))
    const feed = { version: 1, state: 'ok', checked, captured: checked, weeks, answers }
    parseFeed(feed, pins)
    const path = join(dir, name)
    writeFileSync(path, JSON.stringify(feed))
    return path
  }

  assert.deepEqual(run('', ''), [0, 'true\n'])
  assert.deepEqual(run('', '2020-01-01T00:17:00Z'), [0, 'false\n'])
  assert.deepEqual(run('', '2026-12-29T06:17:00Z'), [0, 'true\n']) // 고정 시각의 구간
  assert.deepEqual(run(save('now.json', now), ''), [0, 'false\n'])
  assert.deepEqual(run(save('old.json', now - 7 * HOUR), ''), [0, 'true\n'])
  const broken = join(dir, 'broken.json')
  writeFileSync(broken, '{')
  const invalid = join(dir, 'invalid.json')
  writeFileSync(invalid, '{"checked":"2020-01-01T00:00:00Z"}')
  for (const path of [broken, invalid, join(dir, 'missing.json')]) assert.deepEqual(run(path, ''), [1, ''])
})
