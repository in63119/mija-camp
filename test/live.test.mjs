import assert from 'node:assert/strict'
import { test } from 'node:test'
import raw from '../data/answers.json' with { type: 'json' }
import { describe as statusOf, monitor, refreshOf, watchWeek } from '../src/live-client.mjs'
import { FEED_URL, isPastWeek, isStale, parseFeed, parseSnapshot, pinsOf, relation, relocate } from '../src/live-feed.mjs'
import { refreshFlag, refreshStatus } from '../src/provenance.mjs'
import { nextFeed } from '../src/publish-live.mjs'

const HOUR = 3_600_000
const KEY = 'grk_test+secret/value'
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const addDays = (day, n) => new Date(Date.parse(day) + n * 24 * HOUR).toISOString().slice(0, 10)

function snapshot(latest = '2026-12-20', captured = latest + 'T06:00:00.000Z') {
  const weeks = [0, 7, 14, 21].map((n) => addDays(latest, -n))
  const answers = weeks.flatMap((week) =>
    Array.from({ length: 7 }, (_, q) =>
      Array.from({ length: 6 }, (_, m) => ({
        slug: 'question-' + q,
        week,
        questionId: uuid(100 + q),
        regionId: q === 6 ? null : uuid(200 + q),
        method: '7.3',
        model: 'vendor/model-' + m,
        at: week + 'T03:00:00+00:00',
        status: m === 5 ? 'empty' : 'ok',
        places: m === 5 ? [] : [{ id: uuid(300 + q), name: '캠핑장 ' + q, rank: 1 }],
        citations: ['https://www.busan.go.kr/camp'],
      })),
    ).flat(),
  )
  return { weeks, captured, answers }
}
const seed = snapshot()
const pins = pinsOf(seed.answers)
const feedOf = (data, checked, state = 'ok') => ({ version: 1, state, checked, ...data })
const published = parseFeed(feedOf(seed, '2026-12-20T07:00:00.000Z'), pins)
const run = (options) =>
  nextFeed({ key: KEY, seed, previous: published, now: () => new Date('2026-12-27T08:00:00Z'), ...options })
const contentOf = ({ weeks, captured, answers }) => ({ weeks, captured, answers })

test('C6 새 주를 발행하고 이전 공개 자료를 수집기에 넘긴다', async () => {
  const next = snapshot('2026-12-27')
  let received
  const feed = await run({ collect: async (options) => ((received = options), next) })
  assert.equal(feed.state, 'ok')
  assert.equal(feed.checked, '2026-12-27T08:00:00.000Z')
  assert.deepEqual(contentOf(feed), next)
  assert.equal(received.key, KEY)
  assert.deepEqual(received.previous, contentOf(published))
})

test('C6 이전 공개 자료가 없을 때만 내장본에서 시작한다', async () => {
  let received
  await run({ previous: null, collect: async (o) => ((received = o.previous), snapshot()) })
  assert.deepEqual(received, seed)
})

test('C7 이번 주가 아직 없으면 pending이다', async () => {
  const same = snapshot('2026-12-20', '2026-12-27T07:59:00.000Z')
  const feed = await run({ collect: async () => same })
  assert.equal(feed.state, 'pending')
  assert.equal(feed.captured, same.captured)
})

test('C7 뒤처진 결과는 이전 자료를 덮지 않는다', async () => {
  const feed = await run({ collect: async () => snapshot('2026-12-13') })
  assert.equal(feed.state, 'pending')
  assert.deepEqual(contentOf(feed), contentOf(published))
})

test('C7 실패, 일부 유실, 형식 오류는 상태만 바꾸고 원문을 남기지 않는다', async (t) => {
  const broken = (edit) => async () => {
    const next = snapshot('2026-12-27')
    edit(next)
    return next
  }
  const cases = {
    예외: async () => {
      throw new Error('upstream ' + KEY)
    },
    유실: broken((d) => d.answers.pop()),
    중복: broken((d) => (d.answers[1] = structuredClone(d.answers[0]))),
    '다른 질문 ID': broken((d) => (d.answers[0].questionId = uuid(999))),
    '다른 지역 ID': broken((d) => (d.answers[0].regionId = null)),
    '다른 주의 시각': broken((d) => (d.answers[0].at = '2026-12-20T03:00:00Z')),
    '키 노출': broken((d) => (d.answers[0].places[0].name = KEY)),
    '미래 주': async () => snapshot('2027-01-03'),
  }
  for (const [name, collect] of Object.entries(cases))
    await t.test(name, async () => {
      const feed = await run({ collect })
      assert.equal(feed.state, 'failed')
      assert.deepEqual(contentOf(feed), contentOf(published))
      assert.ok(!JSON.stringify(feed).includes('grk_'))
      assert.ok(!JSON.stringify(feed).includes('upstream'))
    })
  await t.test('키 없음', async () => {
    const feed = await run({ key: ' ', collect: () => assert.fail('요청하면 안 된다') })
    assert.equal(feed.state, 'failed')
  })
})

test('C7 수집 시각보다 1ms라도 늦은 측정을 거부한다', () => {
  const next = snapshot()
  next.answers[0].at = '2026-12-20T06:00:00.000Z' // captured와 같다
  assert.doesNotThrow(() => parseSnapshot(next, pins))
  next.answers[0].at = '2026-12-20T06:00:00.001Z'
  assert.throws(() => parseSnapshot(next, pins), { message: 'invalid feed' })
  assert.throws(() => parseFeed(feedOf(next, '2026-12-20T07:00:00.000Z'), pins), { message: 'invalid feed' })
})

test('C7 실제 원장에 같은 주의 미래 측정이 섞이면 기존 자료를 지킨다', async () => {
  const publish = (next) =>
    run({ seed: raw, previous: null, now: () => new Date('2026-12-29T02:00:00Z'), collect: async () => next })
  assert.equal((await publish(structuredClone(raw))).state, 'ok')
  const next = structuredClone(raw)
  next.answers[0].at = '2027-01-02T14:59:00Z'
  const feed = await publish(next)
  assert.equal(feed.state, 'failed')
  assert.deepEqual(contentOf(feed), parseSnapshot(raw, pinsOf(raw.answers)))
})

test('C7 확인 시각보다 1ms라도 늦은 수집은 기존 자료를 두고 failed로 발행한다', async () => {
  const collectAt = (captured) => run({ collect: async () => snapshot('2026-12-27', captured) })
  assert.equal((await collectAt('2026-12-27T08:00:00.000Z')).state, 'ok')
  const feed = await collectAt('2026-12-27T08:00:00.001Z')
  assert.equal(feed.state, 'failed')
  assert.equal(feed.checked, '2026-12-27T08:00:00.000Z')
  assert.deepEqual(contentOf(feed), contentOf(published))
})

test('C7 손상된 이전 공개 자료를 내장본으로 덮지 않는다', async () => {
  await assert.rejects(run({ previous: { version: 1 }, collect: () => assert.fail('요청하면 안 된다') }))
})

test('화면은 믿을 수 없는 자료를 거부하고 비공개 링크와 모르는 필드를 버린다', () => {
  const good = () => structuredClone(feedOf(seed, '2026-12-20T07:00:00.000Z'))
  const bad = [
    (f) => (f.version = 2),
    (f) => (f.state = 'done'),
    (f) => (f.checked = '2026-12-20'),
    (f) => (f.checked = '2026-12-20T05:00:00Z'), // 성공보다 이른 시도
    (f) => (f.checked = '2026-12-27T07:00:00Z'), // 지난 주를 ok라고 한다
    (f) => (f.weeks[3] = '2026-11-22'),
    (f) => (f.answers[0].method = '7.2'),
    (f) => (f.answers[0].status = 'error'),
    (f) => (f.answers[0].places[0].rank = 0),
    (f) => (f.answers[0].places[0].id = 'x'),
    (f) => (f.answers[0].citations = [{ url: 'https://www.busan.go.kr' }]),
    (f) => (f.answers[0].model = 'grk_abc'),
    (f) => (f.answers[5].places = [{ id: uuid(1), name: 'x', rank: 1 }]), // empty인데 장소가 있다
  ]
  for (const edit of bad) {
    const feed = good()
    edit(feed)
    assert.throws(() => parseFeed(feed, pins), { message: 'invalid feed' }, String(edit))
  }
  const feed = good()
  feed.extra = '운영 정보'
  feed.answers[0].raw = '원문'
  feed.answers[0].citations = ['javascript:alert(1)', 'https://a.kr/?token=1', 'https://www.busan.go.kr/camp']
  assert.deepEqual(parseFeed(feed, pins), published)
})

test('C6 실제 원장의 주별 방법론을 그대로 받아들인다', () => {
  const parsed = parseSnapshot(raw, pinsOf(raw.answers))
  assert.equal(parsed.answers.length, 168)
  assert.deepEqual(
    parsed.weeks.map((week) => [...new Set(parsed.answers.filter((r) => r.week === week).map((r) => r.method))]),
    [['7.3'], ['7.2'], ['7.1'], ['7.0']],
  )
})

test('C6 방법론은 같은 질문과 주 안에서만 같으면 된다', () => {
  const next = snapshot()
  for (const row of next.answers.slice(0, 6)) row.method = '8' // 첫 질문의 최신 주
  assert.equal(parseSnapshot(next, pins).answers[0].method, '8')
  next.answers[5].method = '7.3'
  assert.throws(() => parseSnapshot(next, pins), { message: 'invalid feed' })
  for (const method of ['v7', '7.', '', ' 7.3', '7.3\n', 7.3, null]) {
    const bad = snapshot()
    for (const row of bad.answers) row.method = method
    assert.throws(() => parseSnapshot(bad, pins), { message: 'invalid feed' }, String(method))
  }
})

test('C7 앞뒤 공백이 있는 모델과 같은 모델의 중복을 거부한다', () => {
  assert.equal(parseSnapshot(snapshot(), pins).answers[0].model, 'vendor/model-0')
  for (const model of ['vendor/model-0 ', ' vendor/model-0', 'vendor/model-0\n', '\u00a0vendor/model-0', ' ', '', null]) {
    const spaced = snapshot()
    spaced.answers[0].model = model
    assert.throws(() => parseSnapshot(spaced, pins), { message: 'invalid feed' }, JSON.stringify(model))
    const feed = feedOf(spaced, '2026-12-20T07:00:00.000Z')
    assert.throws(() => parseFeed(feed, pins), { message: 'invalid feed' }, JSON.stringify(model))
  }
  const twice = snapshot()
  twice.answers[1].model = twice.answers[0].model
  assert.throws(() => parseSnapshot(twice, pins), { message: 'invalid feed' })
})

test('C7 대소문자만 다른 장소, 겹치거나 뒤집힌 순번을 거부한다', () => {
  const id = 'abcdef00-0000-4000-8000-000000000001'
  const withPlaces = (...places) => {
    const next = snapshot()
    next.answers[0].places = places.map(([id, rank]) => ({ id, name: '캠핑장', rank }))
    return () => parseSnapshot(next, pins)
  }
  assert.doesNotThrow(withPlaces([id, 1], [uuid(1), 3])) // 빠진 순번은 그대로 둔다
  assert.throws(withPlaces([id, 1], [id.toUpperCase(), 2]), { message: 'invalid feed' })
  assert.throws(withPlaces([id, 1], [uuid(1), 1]), { message: 'invalid feed' })
  assert.throws(withPlaces([id, 2], [uuid(1), 1]), { message: 'invalid feed' })
})

test('같은 자료, 뒤처진 자료, 새 자료를 구분한다', () => {
  const later = '2026-12-20T07:00:00.000Z'
  const shuffled = { ...snapshot('2026-12-20', later), answers: [...seed.answers].reverse() }
  assert.equal(relation(seed, shuffled), 'same')
  assert.equal(relation(seed, snapshot('2026-12-13')), 'behind')
  assert.equal(relation(seed, snapshot('2026-12-27')), 'new')
  const edited = snapshot('2026-12-20', later)
  edited.answers[0].places = []
  assert.equal(relation(seed, edited), 'new')
  assert.equal(relation(seed, { ...edited, captured: seed.captured }), 'behind')
})

test('보던 장소를 새 자료에서 찾는다', () => {
  const next = snapshot('2026-12-27')
  const route = { slug: 'question-0', week: '2026-12-13', model: 'vendor/model-1', id: uuid(300) }
  const find = (r) => relocate(next, '2026-12-20', r)
  assert.deepEqual(find(route), route)
  assert.equal(find({ ...route, week: '2026-12-20' }).week, '2026-12-27') // 최신 주를 보던 중
  assert.equal(find({ ...route, week: '2026-11-29' }).week, '2026-12-27') // 사라진 주
  assert.equal(find({ ...route, id: uuid(999) }), null)
  next.answers.find((r) => r.slug === route.slug && r.model === route.model).places = []
  assert.deepEqual(find({ ...route, week: '2026-12-20' }), { ...route, week: '2026-12-20' })
})

const flush = () => new Promise((resolve) => setImmediate(resolve))
function watch(t, { online = () => true } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-12-20T08:00:00Z') })
  const calls = []
  const seen = []
  const feeds = monitor({
    parse: (value) => parseFeed(value, pins),
    onChange: (state) => seen.push({ ...state }),
    online,
    fetchImpl: (url, options) =>
      new Promise((resolve, reject) => {
        const text = (body) => resolve({ ok: true, text: async () => body })
        calls.push({ url, options, text, reject, send: (feed) => text(JSON.stringify(feed)) })
      }),
  })
  return { feeds, calls, seen }
}

test('고정 주소를 사용자 정보 없이 조회한다', async (t) => {
  const { feeds, calls } = watch(t)
  feeds.check()
  const { signal, ...options } = calls[0].options
  assert.equal(calls[0].url, FEED_URL)
  assert.ok(signal instanceof AbortSignal)
  assert.deepEqual(options, {
    method: 'GET',
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
  })
})

test('C8 2초 뒤 지연을 알리고 12초에 멈추며 늦은 응답을 버린다', async (t) => {
  const { feeds, calls } = watch(t)
  feeds.check()
  t.mock.timers.tick(1_999)
  assert.equal(feeds.state.slow, false)
  t.mock.timers.tick(1)
  assert.equal(feeds.state.slow, true)
  t.mock.timers.tick(10_000)
  assert.equal(feeds.state.error, 'timeout')
  assert.equal(calls[0].options.signal.aborted, true)
  calls[0].send(published)
  await flush()
  assert.equal(feeds.state.phase, 'error')
  assert.equal(feeds.state.feed, null)
})

test('C9 실패한 뒤 다시 확인하면 이전 요청의 응답을 무시한다', async (t) => {
  const { feeds, calls } = watch(t)
  feeds.check()
  calls[0].text('{')
  await flush()
  assert.equal(feeds.state.error, 'failed')
  feeds.check({ manual: true })
  feeds.check({ manual: true })
  const newer = { ...published, checked: '2026-12-20T07:30:00.000Z' }
  calls[2].send(newer)
  await flush()
  calls[1].reject(new Error('late'))
  await flush()
  assert.equal(feeds.state.phase, 'done')
  assert.equal(feeds.state.feed.checked, newer.checked)
  // 캐시가 더 오래된 파일을 줘도 되돌아가지 않는다.
  feeds.check()
  calls[3].send(published)
  await flush()
  assert.equal(feeds.state.feed.checked, newer.checked)
})

test('C9 오프라인이면 요청하지 않는다', (t) => {
  const { feeds, calls } = watch(t, { online: () => false })
  feeds.check()
  assert.equal(calls.length, 0)
  assert.equal(feeds.state.error, 'offline')
})

test('C11 자동 확인을 이어 가고, 수집이 멈추면 오래됐다고 알린다', async (t) => {
  const { feeds, calls } = watch(t)
  feeds.check()
  calls[0].send(published) // 1시간 전에 확인한 자료
  await flush()
  assert.equal(statusOf(feeds.state).tone, 'ok')
  feeds.resume()
  assert.equal(calls.length, 1)
  t.mock.timers.tick(6 * HOUR)
  assert.equal(calls.length, 2)
  calls[1].send(published)
  await flush()
  t.mock.timers.tick(HOUR + 1_000) // 8시간이 지나는 때 한 번 더 확인한다
  assert.equal(calls.length, 3)
  calls[2].send(published)
  await flush()
  assert.match(statusOf(feeds.state).title, /늦어지고/)
  feeds.resume()
  assert.equal(calls.length, 3)
  t.mock.timers.tick(60_000)
  feeds.resume()
  assert.equal(calls.length, 4)
})

test('상태마다 안내가 있고, 조용한 자동 확인은 읽지 않는다', () => {
  const now = Date.parse('2026-12-20T08:00:00Z')
  const done = { phase: 'done', slow: false, error: '', manual: false, feed: published }
  assert.equal(statusOf(done, false, now).say, '')
  assert.notEqual(statusOf({ ...done, manual: true }, false, now).say, '')
  assert.equal(statusOf(done, true, now).tone, 'new')
  for (const state of ['pending', 'failed'])
    assert.equal(statusOf({ ...done, feed: { ...published, state } }, false, now).tone, 'warn')
  for (const error of ['offline', 'timeout', 'failed'])
    assert.ok(statusOf({ ...done, phase: 'error', error }, false, now).say)
})

test('새 자료를 제안할 때도 수집 실패를 알리고, 뒤처진 자료를 최신이라고 하지 않는다', () => {
  const now = Date.parse('2026-12-20T08:00:00Z')
  const done = { phase: 'done', slow: false, error: '', manual: false, feed: published }
  const failed = { ...done, feed: { ...published, state: 'failed' } }
  const offer = statusOf(failed, true, now)
  assert.equal(offer.tone, 'new')
  assert.match(offer.title, /새 자료가 도착.*자동 수집은 실패/)
  assert.doesNotMatch(statusOf(done, true, now).title, /실패/)
  assert.match(statusOf(done, true, now + 9 * HOUR).title, /새 자료가 도착.*늦어지고/)
  assert.match(statusOf(done, false, now, true).title, /화면보다 오래/)
  assert.equal(statusOf(failed, false, now, true).tone, 'warn')
})

// 1/2 토 21:17 KST에 ok로 확인한 12/27 주 자료
const saturday = parseFeed(feedOf(snapshot('2026-12-27'), '2027-01-02T12:17:00.000Z'), pins)
const before = Date.parse('2027-01-02T14:59:59.999Z') // 토 23:59 KST
const after = Date.parse('2027-01-02T15:31:00Z') // 일 00:31 KST
const doneWith = (feed) => ({ phase: 'done', slow: false, error: '', manual: false, feed })

test('C8 KST 일요일이 되면 8시간 안에 확인한 자료도 이번 주라고 하지 않는다', () => {
  assert.equal(isStale(saturday, after), false)
  assert.equal(isPastWeek(saturday.weeks, before), false)
  assert.equal(isPastWeek(saturday.weeks, before + 1), true)

  const early = refreshOf(saturday.weeks, saturday, { now: before })
  assert.equal(early.state, 'ok')
  assert.equal(refreshFlag({ refresh: early }), '')
  assert.equal(statusOf(doneWith(saturday), false, before).tone, 'ok')

  const late = refreshOf(saturday.weeks, saturday, { now: after })
  assert.deepEqual(late, { state: 'pending', attempted: saturday.checked })
  assert.equal(refreshFlag({ refresh: late }), '측정 대기')
  const text = statusOf(doneWith(saturday), false, after)
  assert.equal(text.tone, 'warn')
  assert.match(text.title, /이번 주 측정을 기다리고/)
  assert.ok(text.say)

  const failed = { ...saturday, state: 'failed' }
  assert.equal(refreshOf(failed.weeks, failed, { now: after }).state, 'failed')
})

test('C8 응답이 없어도 내장 자료의 주가 지났으면 대기로 표시한다', () => {
  const { weeks } = saturday
  assert.equal(refreshOf(weeks, null, { now: before }), undefined) // 이번 주 자료는 건드리지 않는다
  assert.equal(refreshOf(weeks, null, { now: after }).state, 'pending')
  const built = { state: 'ok', attempted: saturday.checked }
  assert.equal(refreshOf(weeks, null, { built, now: before }), built)
  assert.deepEqual(refreshOf(weeks, null, { built, now: after }), { ...built, state: 'pending' })
  const failed = { ...built, state: 'failed' }
  assert.equal(refreshOf(weeks, null, { built: failed, now: after }), failed)
})

test('C8 자료가 시계보다 앞서면 지난 주로 보지 않는다', () => {
  const now = Date.parse('2026-12-20T08:00:00Z')
  assert.equal(isPastWeek(saturday.weeks, now), false)
  assert.equal(refreshOf(saturday.weeks, null, { now }), undefined)
  assert.equal(refreshOf(saturday.weeks, saturday, { now }).state, 'ok')
})

test('C8 열린 탭에서 KST 일요일이 되는 순간 한 번만 알린다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: before - 90_000 })
  let calls = 0
  const look = watchWeek(() => calls++)
  t.mock.timers.tick(90_000)
  assert.equal(calls, 0)
  t.mock.timers.tick(1)
  assert.equal(calls, 1)
  look()
  t.mock.timers.tick(10 * 60_000)
  assert.equal(calls, 1)
  // 잠들어 타이머가 밀렸어도 돌아온 때 바로 안다.
  t.mock.timers.setTime(after + 7 * 24 * HOUR)
  look()
  assert.equal(calls, 2)
})

test('C10 제안 중에도 실패, 대기, 8시간 지연을 제안과 함께 알린다', () => {
  const shown = snapshot('2026-12-20')
  const cases = [
    [saturday, before, 'offered', /^새 자료가 도착했어요$/, '새 자료 있음'],
    [saturday, after, 'pending', /새 자료가 도착.*이번 주 측정은 기다리고/, '측정 대기 · 새 자료 있음'],
    [{ ...saturday, state: 'pending' }, before, 'pending', /새 자료가 도착.*기다리고/, '측정 대기 · 새 자료 있음'],
    [{ ...saturday, state: 'failed' }, before, 'failed', /새 자료가 도착.*실패/, '갱신 실패 · 새 자료 있음'],
    [saturday, after + 9 * HOUR, 'pending', /새 자료가 도착.*늦어지고/, '측정 대기 · 새 자료 있음'],
  ]
  for (const [feed, now, state, title, flag] of cases) {
    const refresh = refreshOf(shown.weeks, feed, { offered: true, now })
    assert.deepEqual(refresh, { state, attempted: feed.checked, offered: true })
    assert.match(statusOf(doneWith(feed), true, now).title, title)
    assert.equal(refreshFlag({ refresh }), flag)
    const text = refreshStatus({ ...shown, refresh })
    assert.match(text, /새 자료 있음/)
    assert.doesNotMatch(text, /마지막 성공/)
  }
})

test('적용하지 않은 새 자료가 있으면 화면 자료를 마지막 성공이라고 하지 않는다', () => {
  const attempted = '2026-12-27T08:00:00.000Z'
  const waiting = { ...seed, refresh: { state: 'offered', attempted, offered: true } }
  assert.equal(refreshFlag(waiting), '새 자료 있음')
  assert.match(refreshStatus(waiting), /저장 시각 2026\.12\.20 15:00 KST/)
  assert.match(refreshStatus(waiting), /최근 시도 2026\.12\.27 17:00 KST/)
  assert.doesNotMatch(refreshStatus(waiting), /마지막 성공/)
  const failed = refreshStatus({ ...seed, refresh: { state: 'failed', attempted, offered: true } })
  assert.match(failed, /갱신 실패/)
  assert.doesNotMatch(failed, /마지막 성공/)
})

test('새로 받은 묶음에 더 이른 원측정이 끼면 마지막 정상본을 유지한다', async () => {
  for (const week of ['2026-12-20', '2026-12-27']) {
    const next = snapshot(week, week + 'T07:00:00Z')
    const row = next.answers.find(r => r.week === '2026-12-20')
    Object.assign(row, { at: '2026-12-20T02:59:59Z', places: [], status: 'empty' })
    const feed = await run({ collect: async () => next })
    assert.equal(feed.state, 'failed')
    assert.deepEqual(contentOf(feed), contentOf(published))
    assert.equal(relation(seed, next), 'behind')
    row.at = '2026-12-20T03:00:00Z'
    const corrected = await run({ collect: async () => next })
    assert.notEqual(corrected.state, 'failed')
    assert.equal(relation(seed, corrected), 'new')
  }
})
