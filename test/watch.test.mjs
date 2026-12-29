import assert from 'node:assert/strict'
import test from 'node:test'
import { watch } from '../ops/watch.mjs'

const ms = Date.parse
const SLOT = '2026-12-29T06:17:00.000Z'
const NEXT = '2026-12-29T12:17:00.000Z'
const old = { checked: '2026-12-29T00:20:00Z' }
const fresh = { checked: '2026-12-29T07:20:00Z' }
const fail = async () => { throw new Error('lost') }

function setup(overrides = {}) {
  const env = {
    time: ms('2026-12-29T07:17:00Z'),
    feed: old,
    running: false,
    claims: new Set(), // 재시작 뒤에도 남는 저장소 역할
    sent: [],
    released: [],
  }
  env.deps = {
    release: async (slot) => { env.released.push(slot); env.claims.delete(slot) },
    now: () => env.time,
    readFeed: async () => env.feed,
    busy: async () => env.running,
    claim: async (slot) => !env.claims.has(slot) && Boolean(env.claims.add(slot)),
    dispatch: async (slot) => { env.sent.push(slot) },
    ...overrides,
  }
  env.run = () => watch(env.deps)
  return env
}

test('1시간 경계부터 요청한다', async () => {
  const env = setup()
  env.time -= 1
  assert.equal(await env.run(), 'early')
  assert.equal(env.claims.size, 0)
  env.time += 1
  assert.equal(await env.run(), 'requested')
  assert.deepEqual(env.sent, [SLOT])
})

test('확인됨, 실행 중, 잘못된 자료면 선점하지 않는다', async () => {
  for (const [change, result] of [
    [{ feed: fresh }, 'checked'],
    [{ feed: { checked: '2026-12-30T00:00:00Z' } }, 'checked'],
    [{ running: true }, 'busy'],
    [{ running: undefined }, 'busy'],
    [{ feed: null }, 'unavailable'],
    [{ feed: { checked: 'bad' } }, 'unavailable'],
  ]) {
    const env = Object.assign(setup(), change)
    assert.equal(await env.run(), result)
    assert.equal(env.claims.size + env.sent.length, 0)
  }
})

test('조회나 선점이 실패하면 요청하지 않는다', async () => {
  for (const name of ['readFeed', 'busy', 'claim']) {
    const env = setup({ [name]: fail })
    assert.equal(await env.run(), 'unavailable')
    assert.deepEqual(env.sent, [])
  }
})

test('동시 실행과 재시작에도 한 번만, 다음 구간에는 다시 요청한다', async () => {
  const env = setup()
  assert.deepEqual((await Promise.all([env.run(), env.run()])).sort(), ['claimed', 'requested'])
  assert.equal(await env.run(), 'claimed')
  env.time = ms('2026-12-29T13:17:00Z')
  assert.equal(await env.run(), 'requested')
  assert.deepEqual(env.sent, [SLOT, NEXT])
})

test('선점 사이에 상태가 바뀌면 요청하지 않는다', async () => {
  for (const [change, result] of [
    [{ feed: fresh }, 'checked'],
    [{ running: true }, 'busy'],
    [{ time: ms(NEXT) }, 'changed'],
    [{ time: ms('2026-12-29T06:00:00Z') }, 'changed'],
    [{ time: ms('2026-12-29T06:30:00Z') }, 'early'],
  ]) {
    const env = setup({ claim: async () => Boolean(Object.assign(env, change)) })
    assert.equal(await env.run(), result)
    assert.deepEqual(env.sent, [])
  }
})

test('접수 후 응답을 잃어도 같은 구간에 다시 요청하지 않는다', async () => {
  const env = setup()
  env.deps.dispatch = async (slot) => { env.sent.push(slot); await fail() }
  assert.equal(await env.run(), 'uncertain')
  assert.equal(await env.run(), 'claimed')
  assert.deepEqual(env.sent, [SLOT])
  assert.deepEqual(env.released, [])
})

// 선점한 뒤의 첫 호출만 action으로 바꾼다.
function afterClaim(env, name, action) {
  const original = env.deps[name]
  let used = false
  env.deps[name] = async () => {
    if (used || env.claims.size === 0) return original()
    used = true
    return action()
  }
}

test('선점 후 조회가 일시 실패하면 해제하고 다음 매시 실행에서 한 번만 요청한다', async () => {
  for (const name of ['busy', 'readFeed']) {
    const env = setup()
    afterClaim(env, name, fail)
    assert.equal(await env.run(), 'unavailable')
    assert.deepEqual([env.released, [...env.claims], env.sent], [[SLOT], [], []])
    env.time = ms('2026-12-29T08:17:00Z')
    assert.equal(await env.run(), 'requested')
    env.time = ms('2026-12-29T09:17:00Z')
    assert.equal(await env.run(), 'claimed')
    assert.deepEqual([env.released, env.sent], [[SLOT], [SLOT]])
  }
})

test('선점 전 실패, 선점 경쟁 패배, 선점 결과 불명이면 해제하지 않는다', async () => {
  for (const [name, action, result] of [
    ['busy', fail, 'unavailable'],
    ['readFeed', fail, 'unavailable'],
    ['claim', async () => false, 'claimed'],
    ['claim', fail, 'unavailable'],
  ]) {
    const env = setup({ [name]: action })
    env.claims.add(SLOT) // 다른 실행의 선점
    assert.equal(await env.run(), result)
    assert.deepEqual([env.released, [...env.claims], env.sent], [[], [SLOT], []])
  }
})

test('해제 전 경쟁자는 막고, 해제 후 경쟁에서는 한 번만 요청한다', async () => {
  const env = setup()
  let reached
  let breakRead
  const paused = new Promise((resolve) => { reached = resolve })
  afterClaim(env, 'readFeed', () => new Promise((_, reject) => { breakRead = reject; reached() }))
  const first = env.run()
  await paused
  assert.equal(await env.run(), 'claimed')
  assert.deepEqual(env.released, [])
  breakRead(new Error('lost'))
  assert.equal(await first, 'unavailable')
  assert.deepEqual((await Promise.all([env.run(), env.run()])).sort(), ['claimed', 'requested'])
  assert.deepEqual([env.released, env.sent], [[SLOT], [SLOT]])
})

test('선점 후 구간이 넘어가면 이전 구간만 해제하고 새 구간을 요청한다', async () => {
  const env = setup()
  afterClaim(env, 'readFeed', async () => { env.time = ms(NEXT); return old })
  assert.equal(await env.run(), 'changed')
  assert.deepEqual([env.released, [...env.claims]], [[SLOT], []])
  env.time = ms('2026-12-29T13:17:00Z')
  assert.equal(await env.run(), 'requested')
  assert.deepEqual([env.released, env.sent], [[SLOT], [NEXT]])
})

test('해제가 실패하면 알리고 요청하지 않는다', async () => {
  const env = setup({ release: fail })
  afterClaim(env, 'busy', fail)
  assert.equal(await env.run(), 'unreleased')
  assert.equal(await env.run(), 'claimed')
  assert.deepEqual(env.sent, [])
})
