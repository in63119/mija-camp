import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collect } from '../src/sync.mjs'

const key = 'mock-value-for-network-free-tests'
const weeks = ['2026-12-27', '2026-12-20', '2026-12-13', '2026-12-06']
const regions = ['busan', 'gg-gimpo', 'gg-guri', 'incheon', 'seoul-gangdong', 'ulsan']
const busan = 'places-campsites--busan'
const port = '10fcc8d9-47b9-4402-abd0-834cce1c6bbd'
const yeongdo = '3f61b302-58e3-4635-abd0-499ff4d011a1'

// API v2 /runs and /questions/{slug}/results. The IDs and the two Busan
// mentions are from the 12/27 GPT measurement. Edge cases are synthetic.
function fixture(url, weeks, port, yeongdo) {
  const { searchParams: q, pathname } = new URL(url)
  const slug = pathname.split('/').at(-2)
  const scope = q.get('scope') ?? (q.has('region_id') ? 'regional' : 'national')
  const meta = { language: 'ko', scope }
  if (pathname.endsWith('/runs')) {
    const runs = [...weeks, weeks[2], '2026-11-29', '2027-01-03', '2027-01-05'].map((week_start) => ({
      ...meta,
      week_start,
      status: 'completed',
    }))
    if (scope === 'national') runs[6].status = 'running'
    return { meta, runs: runs.reverse() }
  }
  const week_start = q.get('week')
  const models = [
    'openai/gpt-6-luna',
    'anthropic/claude-haiku-5.5',
    'google/gemini-3.5-flash-lite',
    'serpapi/google-ai-overview',
    'serpapi/naver-ai-mode',
    'serpapi/naver-ai-overview',
  ].map((model_id) => ({ model_id }))
  const responses = models.map(({ model_id }, i) => ({
    model_id,
    week_start,
    measured_at: week_start + 'T04:22:04+09:00',
    response_text: '원문 저장 금지',
    status: i === 5 ? 'empty' : 'ok',
    entities:
      i === 0
        ? [
            { id: port, name: '다시 언급', rank: 5, role: 'answer' },
            { id: port, name: '출처', rank: 1, role: 'source' },
            { id: port, name: '부산항 힐링야영장', rank: 2, role: 'answer' },
            { id: yeongdo, name: '영도마리노 오토캠핑장', rank: 1, role: 'answer' },
          ]
        : [],
  }))
  meta.region_id = scope === 'regional' ? yeongdo : null
  meta.methodology_version = '7.3'
  return {
    meta,
    question: { slug, id: port, region_id: meta.region_id, status: 'active' },
    methodology_version: '7.3',
    week_start,
    models,
    responses,
  }
}

function session(edit = () => {}) {
  const calls = []
  const fetchImpl = async (url, options) => {
    calls.push({ url: new URL(url), options })
    const data = fixture(url, weeks, port, yeongdo)
    edit(data, calls.length)
    return Response.json(data)
  }
  return { calls, run: (previous) => collect({ key, delay: 0, fetchImpl, previous }) }
}

test('최근 공통 완료 4주, 28개 질문, 168개 응답만 보존하고 순번과 ID를 유지한다', async () => {
  const { run, calls } = session()
  const result = await run()
  assert.deepEqual(result.weeks, weeks)
  assert.equal(new Date(result.captured).toISOString(), result.captured)
  assert.equal(result.answers.length, 168)
  assert.equal(new Set(result.answers.map((a) => [a.week, a.slug, a.model].join('|'))).size, 168)
  assert.equal(calls.length, 30)
  for (const { url, options } of calls) {
    assert.equal(options.method, 'GET')
    assert.equal(url.origin, 'https://www.genrank.com')
    assert.equal(url.searchParams.get('language'), 'ko')
    assert.equal(url.href.includes(key), false)
    assert.equal(options.headers.Authorization, 'Bearer ' + key)
    assert.equal(options.redirect, 'error')
    if (url.pathname.endsWith('/runs')) assert.equal(url.searchParams.get('weeks'), '8')
    else if (url.pathname.includes('places-campsites--')) {
      assert.equal(
        url.pathname,
        '/api/v2/questions/places-campsites--' + url.searchParams.get('region_id') + '/results',
      )
    } else {
      assert.equal(url.pathname, '/api/v2/questions/campsites-best-general-5/results')
      assert.equal(url.searchParams.has('region_id'), false)
    }
  }
  for (const week of weeks) {
    const questions = calls.filter((c) => c.url.searchParams.get('week') === week)
    assert.deepEqual(
      questions.map((c) => c.url.searchParams.get('region_id')).sort(),
      [...regions, null].sort(),
    )
  }
  assert.deepEqual(result.answers[0], {
    slug: busan,
    week: weeks[0],
    questionId: port,
    regionId: yeongdo,
    method: '7.3',
    model: 'openai/gpt-6-luna',
    at: '2026-12-27T04:22:04+09:00',
    status: 'ok',
    citations: [],
    places: [
      { id: yeongdo, name: '영도마리노 오토캠핑장', rank: 1 },
      { id: port, name: '부산항 힐링야영장', rank: 2 },
    ],
  })
  assert.deepEqual(result.answers[1].places, [])
  assert.equal(result.answers[1].status, 'ok')
  assert.equal(result.answers.filter((row) => row.status === 'empty').length, 28)
  assert.doesNotMatch(JSON.stringify(result), /원문 저장 금지|mock-value|response_text/)
})

test('같은 주 재사용, 손상된 그룹만 다시 요청, 주가 바뀌면 새 7개만 수집한다', async () => {
  const cached = await session().run()
  const expected = structuredClone(cached.answers)
  cached.answers[0].extra = '저장 금지'
  const same = session()
  assert.deepEqual((await same.run(cached)).answers, expected)
  assert.equal(same.calls.length, 2)
  const damaged = structuredClone(cached)
  damaged.answers.pop()
  damaged.answers[0].model = damaged.answers[1].model
  const recover = session()
  assert.deepEqual((await recover.run(damaged)).answers, expected)
  assert.equal(recover.calls.length, 4)
  const next = session((data) => {
    if (data.runs) data.runs.find((run) => run.week_start === '2027-01-03').status = 'completed'
  })
  const refreshed = await next.run(cached)
  assert.deepEqual(refreshed.weeks, ['2027-01-03', ...weeks.slice(0, 3)])
  assert.deepEqual(refreshed.answers.slice(42), expected.slice(0, 126))
  assert.equal(next.calls.length, 9)
  assert.ok(next.calls.slice(2).every((call) => call.url.searchParams.get('week') === '2027-01-03'))
  const late = session()
  await assert.rejects(late.run(refreshed), /이전 회차/)
  assert.equal(late.calls.length, 2)
})

test('중복 측정 주로 4주를 채우지 않고, 완료되지 않은 측정은 제외한다', async () => {
  const api = session((data) => {
    data.runs = data.runs.filter((run) => weeks.slice(0, 3).includes(run.week_start))
  })
  await assert.rejects(api.run(), /4주/)
  assert.equal(api.calls.length, 2)
})

test('측정 시각은 일요일 한국 시각 자정부터 다음 주 자정 직전까지 허용한다', async () => {
  const { run } = session((data, count) => {
    if (count !== 3) return
    data.responses[0].measured_at = '2026-12-26T15:00:00Z'
    data.responses[1].measured_at = '2027-01-02T14:59:59.999Z'
  })
  const { answers } = await run()
  assert.equal(answers[0].at, '2026-12-26T15:00:00Z')
  assert.equal(answers[1].at, '2027-01-02T14:59:59.999Z')
})

test('응답 필드로 키를 되돌려 받으면 결과를 반환하지 않는다', async () => {
  const { run } = session((data, count) => {
    if (count === 30) data.responses[0].entities[2].name = key
  })
  await assert.rejects(run(), /민감 정보/)
})

for (const [scenario, damage, reason] of [
  [
    '질문 범위 오류',
    (d) => {
      d.meta.scope = 'national'
    },
    /범위/,
  ],
  [
    '질문 지역 오류',
    (d) => {
      d.meta.region_id = port
    },
    /지역/,
  ],
  [
    '측정 방법 불일치',
    (d) => {
      d.meta.methodology_version = '8'
    },
    /방법/,
  ],
  [
    '질문 불일치',
    (d) => {
      d.question.slug = 'elsewhere'
    },
    /질문/,
  ],
  [
    '인덱스 불일치',
    (d) => {
      d.meta.language = 'en'
    },
    /한국어/,
  ],
  [
    '주 불일치',
    (d) => {
      d.week_start = weeks[2]
    },
    /주 불일치/,
  ],
  [
    '이전 주 결과',
    (d) => {
      d.responses[2].week_start = weeks[2]
    },
    /주 또는 모델/,
  ],
  ['부분 결과', (d) => d.responses.pop(), /응답 수/],
  [
    '중복 결과',
    (d) => {
      d.responses[4] = d.responses[5]
    },
    /모델 누락 또는 중복/,
  ],
  [
    '다른 모델',
    (d) => {
      d.responses[1].model_id = 'other'
    },
    /모델 불일치/,
  ],
  ['누락된 모델', (d) => d.models.pop(), /모델 또는 응답/],
  [
    '응답 실패',
    (d) => {
      d.responses[1].status = 'failed'
    },
    /측정 실패/,
  ],
  [
    '빈 응답과 장소 충돌',
    (d) => {
      d.responses[0].status = 'empty'
    },
    /장소 목록/,
  ],
  [
    '장소 목록 누락',
    (d) => {
      delete d.responses[3].entities
    },
    /추출 목록/,
  ],
  [
    '장소 ID 오류',
    (d) => {
      d.responses[0].entities[0].id = '잘못된 ID'
    },
    /장소 필드/,
  ],
  [
    '순번 0',
    (d) => {
      d.responses[0].entities[0].rank = 0
    },
    /장소 필드/,
  ],
  [
    '순번 소수',
    (d) => {
      d.responses[0].entities[0].rank = 1.2
    },
    /장소 필드/,
  ],
  [
    '다른 장소의 순번 중복',
    (d) => {
      d.responses[0].entities[2].rank = 1
    },
    /순번 중복/,
  ],
  [
    '이전 주 마지막 시각',
    (d) => {
      d.responses[0].measured_at = '2026-12-26T14:59:59.999Z'
    },
    /측정 시각/,
  ],
  [
    '다음 주 첫 시각',
    (d) => {
      d.responses[0].measured_at = '2027-01-02T15:00:00Z'
    },
    /측정 시각/,
  ],
  [
    '시각 누락',
    (d) => {
      delete d.responses[0].measured_at
    },
    /측정 시각/,
  ],
]) {
  test(scenario + ' 처리 시 추가 요청 없이 중단한다', async () => {
    const api = session((data, count) => {
      if (count === 3) damage(data)
    })
    await assert.rejects(api.run(), reason)
    assert.equal(api.calls.length, 3)
  })
}

test('응답 지연 중 다음 요청을 시작하지 않고 연결·본문·한도·리다이렉트 오류에 키나 본문을 출력하지 않는다', async () => {
  const pending = Promise.withResolvers()
  let requests = 0
  const result = collect({
    key,
    delay: 0,
    fetchImpl: () => {
      requests++
      return pending.promise
    },
  })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(requests, 1)
  pending.reject(new Error(key))
  await assert.rejects(result, /연결/)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(requests, 1)
  for (const response of [
    new Response(key),
    new Response(key, { status: 429 }),
    new Response(key, { status: 503 }),
    Response.redirect('https://example.org'),
    new Response(key, { headers: { 'x-genrank-stale': '2026-12-01T10:00:00Z' } }),
  ]) {
    await assert.rejects(collect({ key, delay: 0, fetchImpl: async () => response }), (error) => {
      assert.ok(!error.stack.includes(key))
      assert.match(error.message, /JSON|HTTP 429|HTTP 503|HTTP 302|이전 응답/)
      return true
    })
  }
})

// Execute the real CLI and atomic writes in an isolated directory. No network
// or real timer waits in the children. Pause at the last response via IPC.
function sandbox(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'dubu-sync-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  mkdirSync(join(cwd, 'src'))
  copyFileSync(new URL('../genrank-api.js', import.meta.url), join(cwd, 'genrank-api.js'))
  copyFileSync(new URL('../src/sync.mjs', import.meta.url), join(cwd, 'src', 'sync.mjs'))
  copyFileSync(new URL('../src/references.mjs', import.meta.url), join(cwd, 'src', 'references.mjs'))
  const dir = join(cwd, 'data')
  mkdirSync(dir)
  const file = join(dir, 'answers.json')
  const lock = join(dir, '.sync.lock')
  const preload = `
    import timers from 'node:timers/promises'
    import { syncBuiltinESMExports } from 'node:module'
    timers.setTimeout = async ms => console.error('WAIT', ms)
    syncBuiltinESMExports()
    let calls = 0
    globalThis.fetch = async (url, options) => {
      if (options.headers.Authorization !== 'Bearer ${key}') throw new Error('Missing test header')
      console.error('FETCH', ++calls)
      const data = (${fixture})(url, ${JSON.stringify(weeks)}, '${port}', '${yeongdo}')
      if (process.send && calls === 9) {
        process.send('hold')
        await new Promise(resolve => process.once('message', resolve))
        data.responses[0].status = 'failed'
        process.disconnect()
      }
      return Response.json(data, { headers: { 'X-RateLimit-Limit': '10' } })
    }`
  const args = [
    '--import',
    'data:text/javascript;base64,' + Buffer.from(preload).toString('base64'),
    'src/sync.mjs',
  ]
  function run(input = key + '\n') {
    return spawnSync(process.execPath, args, { cwd, env: {}, encoding: 'utf8', input, timeout: 5000 })
  }
  async function paused() {
    const child = spawn(process.execPath, args, {
      cwd,
      env: { GENRANK_API_KEY: key },
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    })
    t.after(() => {
      if (child.exitCode === null) child.kill()
    })
    let log = ''
    child.stderr.on('data', (chunk) => {
      log += chunk
    })
    const done = once(child, 'close').then(([status]) => ({ status, log }))
    const [message] = await once(child, 'message', { signal: AbortSignal.timeout(5000) })
    assert.equal(message, 'hold')
    return { child, done }
  }
  return { file, lock, run, paused }
}

test(
  'CLI 잠금, 저장 직전 실패와 중단, 한 줄 파이프 재시도, 원자 교체',
  { timeout: 15000 },
  async (t) => {
    const { file, lock, run, paused } = sandbox(t)
    const previous = await session().run()
    previous.weeks = [...weeks.slice(1), '2026-11-29']
    for (const row of previous.answers) {
      if (row.week === weeks[0]) {
        row.week = '2026-11-29'
        row.at = '2026-11-29T00:00:00+09:00'
      }
    }
    const original = JSON.stringify(previous)
    writeFileSync(file, original)
    const missing = run('')
    assert.equal(missing.status, 1)
    assert.doesNotMatch(missing.stderr, /FETCH/)
    assert.equal(existsSync(lock), false)

    for (const stop of ['fail', 'interrupt']) {
      const { child, done } = await paused()
      assert.ok(existsSync(lock))
      const blocked = run()
      assert.equal(blocked.status, 1)
      assert.match(blocked.stderr, /수집 중입니다/)
      assert.doesNotMatch(blocked.stderr, /FETCH|mock-value/)
      assert.equal(readFileSync(file, 'utf8'), original)
      if (stop === 'fail') child.send('release')
      else child.kill('SIGINT')
      const { status, log } = await done
      assert.equal(status, stop === 'fail' ? 1 : 130)
      assert.equal(log.match(/FETCH/g)?.length, 9)
      assert.equal(log.match(/WAIT 6100/g)?.length, 8)
      assert.doesNotMatch(log, /mock-value|원문 저장 금지/)
      if (stop === 'fail') assert.match(log, /측정 실패/)
      assert.equal(readFileSync(file, 'utf8'), original)
      assert.equal(existsSync(lock), false)
    }
    const retry = run(key + '\n무시할 둘째 줄\n')
    assert.equal(retry.status, 0, retry.stderr)
    assert.equal(retry.stderr.match(/FETCH/g)?.length, 9)
    assert.match(retry.stderr, /28\/28 · GET 9/)
    assert.doesNotMatch(retry.stderr, /mock-value|원문 저장 금지/)
    assert.equal(existsSync(lock), false)
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    assert.deepEqual(saved.weeks, weeks)
    assert.equal(saved.answers.length, 168)
    assert.doesNotMatch(JSON.stringify(saved), /mock-value|원문 저장 금지/)
    const again = run()
    assert.equal(again.status, 0)
    assert.equal(again.stderr.match(/FETCH/g)?.length, 2)
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).answers, saved.answers)
  },
)

test('공통 완료 주에 빈 주가 있으면 기존 네 주 묶음을 유지한다', async () => {
  const previous = await session().run()
  const api = session((data, i) => {
    if (i === 2) data.runs = data.runs.filter((r) => r.week_start !== weeks[1])
  })
  await assert.rejects(api.run(previous), /연속/)
  assert.equal(api.calls.length, 2)
})
test('한 주만 지역·질문 ID가 다른 경우 같은 slug로 합산하지 않는다', async () => {
  for (const type of ['region', 'question']) {
    const api = session((d, i) => {
      if (i !== 10) return
      if (type === 'region')
        d.question.region_id = d.meta.region_id = '7f5ff099-8212-4103-bd73-89108fd6cf6a'
      else d.question.id = '989a18ad-8df5-4d06-b548-18a0c3e16d6f'
    })
    await assert.rejects(api.run(), /질문 또는 지역 ID/)
    assert.equal(api.calls.length, 10)
  }
})

test('인용을 수집하기 전 원장은 보완하고 확인된 빈 목록은 재사용한다', async () => {
  const previous = await session().run()
  for (const row of previous.answers) delete row.citations
  const upgrade = session((result, n) => {
    if (n === 3) result.responses[0].citations = [{ url: 'https://example.org/first' }]
  })
  const saved = await upgrade.run(previous)
  assert.equal(upgrade.calls.length, 30)
  assert.deepEqual(saved.answers[0].citations, ['https://example.org/first'])
  assert.deepEqual(saved.answers[1].citations, [])
  const verify = session()
  await verify.run(saved)
  assert.equal(verify.calls.length, 2)
  delete saved.answers[1].citations
  const repair = session()
  await repair.run(saved)
  assert.equal(repair.calls.length, 3)
})

test('원격·캐시 양쪽에서 인용 주소의 인증 정보·추적·중복을 제거한다', async () => {
  const valid = 'https://www.example.org/article?id=29'
  const hidden = ['sig=x&expires=22', 'JWT=x', 'code=x&state=x', 'X-Amz-Credential=x', 'access_token=x',
    'url=https%3A%2F%2Fexample.org%2F%3Ftoken%3Dx', 'apiKey=x', 'SAMLResponse=x',
      ...['session', 'signature', 'password', 'X-Amz-Signature'].map((p) =>
        'next=' + encodeURIComponent('https://example.org/app?item=8&' + p + '=x')),
      'next=' + encodeURIComponent(encodeURIComponent('https://example.org/?session=x'))]
    .map((q) => 'https://www.example.org/?' + q)
  const observed = [valid + '&utm_source=foo#tracking', valid, 'http://invalid.example/', 'javascript:x',
    'https://localhost/x', 'https://a:b@example.org', ...hidden]
  const api = session((result, n) => {
    if (n === 3) result.responses[0].citations = observed.map((url) => ({ url }))
  })
  const saved = await api.run()
  assert.deepEqual(saved.answers[0].citations, [valid])
  saved.answers[0].citations = observed
  const again = await session().run(saved)
  assert.deepEqual(again.answers[0].citations, [valid])
})

test('실제 기본 어댑터에서 새로 읽은 GET과 캐시를 분리하고 전량 조회에도 역행은 거부한다', async (t) => {
  const calls = []
  const log = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(opts.method, 'GET')
    assert.equal(opts.headers.Authorization, 'Bearer ' + key)
    calls.push(new URL(url).pathname)
    return Response.json(fixture(url, weeks, port, yeongdo))
  })
  const run = (previous, full) => collect({ previous, full, key, delay: 0, onCollected: (n) => log.push(n) })
  const original = await run()
  await run(original)
  await run(original, true)
  await assert.rejects(run({ ...original, weeks: ['2027-01-03'] }, true), /이전 회차/)
  assert.deepEqual(log, [{ runs: 2, results: 28 }, { runs: 2, results: 0 }, { runs: 2, results: 28 }])
  assert.equal(calls.filter((p) => p === '/api/v2/runs').length, 8)
  assert.equal(calls.filter((p) => p === '/api/v2/questions/places-campsites--busan/results').length, 8)
  assert.equal(calls.length, 64)
})

test('401·시간 초과·본문 유실은 성공 기록을 남기지 않고 키를 노출하지 않는다', async () => {
  for (const issue of [
    () => new Response(key, { status: 401 }),
    () => { throw new Error(key) },
    () => ({ status: 200, json: () => Promise.reject(new Error(key)) }),
  ]) {
    let sent = 0, logged = 0
    const run = (secret) => collect({
      key: secret,
      fetchImpl: () => { sent++; return issue() },
      onCollected: () => logged++,
    })
    await assert.rejects(run('  '), /GENRANK_API_KEY/)
    assert.equal(sent, 0)
    await assert.rejects(run(key), (e) => !e.stack.includes(key) && /401|JSON/.test(e.message))
    assert.equal(sent, 1)
    assert.equal(logged, 0)
  }
})
