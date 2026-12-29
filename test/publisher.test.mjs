// 실제 CLI를 별도 프로세스에서 실행하고 외부 HTTP만 저장 응답으로 대체한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import data from '../data/answers.json' with { type: 'json' }

function replay() {
  let count = 0
  globalThis.fetch = async (url, options) => {
    console.log('GET', ++count)
    if (options.headers.Authorization !== 'Bearer ' + process.env.GENRANK_API_KEY ||
        options.method !== 'GET' || new URL(url).origin !== 'https://www.genrank.com') throw Error('request')
    if (count === Number(process.env.STOP)) return new Response(process.env.GENRANK_API_KEY, { status: 429 })
    const { pathname, searchParams: q } = new URL(url)
    const slug = pathname.split('/').at(-2)
    const scope = q.get('scope') ?? (q.has('region_id') ? 'regional' : 'national')
    const meta = { language: 'ko', scope }
    if (pathname === '/api/v2/runs')
      return Response.json({ meta, runs: seed.weeks.map(week_start => ({ ...meta, week_start, status: 'completed' })) })
    const week_start = q.get('week')
    const group = seed.answers.filter(row => row.slug === slug && row.week === week_start)
    const { regionId: region_id, questionId: id, method: methodology_version } = group[0]
    return Response.json({
      meta: { ...meta, region_id, methodology_version },
      question: { slug, id, region_id }, methodology_version, week_start,
      models: group.map(row => ({ model_id: row.model })),
      responses: group.map(row => ({
        week_start, model_id: row.model, measured_at: row.at, status: row.status, citations: row.citations,
        entities: (slug === 'places-campsites--busan' ? [] : row.places).map(place => ({ ...place, role: 'answer' })),
      })),
    })
  }
}

for (const [label, full, stop, expected] of [
  ['정상 캐시', false, 0, 2],
  ['수동 전량 재수집', true, 0, 30],
  ['마지막 결과 429', true, 30, 30],
]) test('발행기 · ' + label, t => {
  const dir = mkdtempSync(join(tmpdir(), 'mija-feed-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const latest = join(dir, 'latest.json')
  const summary = join(dir, 'summary.md')
  const key = 'synthetic-test-credential'
  const preload = `
    import timers from 'node:timers/promises'
    import { syncBuiltinESMExports } from 'node:module'
    import { readFileSync } from 'node:fs'
    const seed = JSON.parse(readFileSync('data/answers.json'))
    const sleep = timers.setTimeout
    timers.setTimeout = ms => ms < 10000 ? Promise.resolve() : sleep(ms)
    syncBuiltinESMExports()
    ;(${replay})()
  `
  const res = spawnSync(process.execPath, [
    '--import', 'data:text/javascript;base64,' + Buffer.from(preload).toString('base64'),
    'src/publish-live.mjs', latest,
  ], {
    encoding: 'utf8', timeout: 5000,
    env: { GENRANK_API_KEY: key, MIJA_FULL_REFRESH: full ? '1' : '0', STOP: String(stop), GITHUB_STEP_SUMMARY: summary },
  })
  assert.equal(res.status, 0, res.stderr)
  const feed = JSON.parse(readFileSync(latest))
  // 정상 응답에 장소가 없으면 반영한다. 마지막 요청만 실패해도 직전 묶음 그대로여야 한다.
  const updated = data.answers.map(row => row.slug === 'places-campsites--busan' ? { ...row, places: [] } : row)
  assert.notDeepEqual(updated, data.answers)
  assert.deepEqual(feed.answers, full && !stop ? updated : data.answers)
  assert.deepEqual(feed.weeks, data.weeks)
  assert.equal(res.stdout.match(/^GET /gm)?.length, expected)
  const log = res.stdout + res.stderr + JSON.stringify(feed)
  assert.ok(!log.includes(key))
  if (stop) {
    assert.equal(feed.state, 'failed')
    assert.equal(feed.captured, data.captured)
    assert.throws(() => readFileSync(summary), { code: 'ENOENT' })
  } else {
    assert.notEqual(feed.state, 'failed')
    const md = readFileSync(summary, 'utf8')
    assert.ok(md.includes('/api/v2/runs · 2'))
    assert.ok(md.includes('/api/v2/questions/{slug}/results · ' + (expected - 2)))
    assert.ok(md.includes(feed.checked) && md.includes('168건') && !md.includes(key))
  }
})
