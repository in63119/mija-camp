import assert from 'node:assert/strict'
import { test } from 'node:test'
import { describe as statusOf, monitor } from '../src/live-client.mjs'
import { FEED_URL, parseFeed, pinsOf, relation, relocate } from '../src/live-feed.mjs'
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
