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
  }
  env.deps = {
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
})
