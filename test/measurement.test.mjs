import assert from 'node:assert/strict'
import { test } from 'node:test'
import { regressed } from '../src/measurement.mjs'

const row = (overrides = {}) => ({
  slug: 'brand',
  week: '2026-W50',
  model: 'model-a',
  questionId: 'q1',
  at: '2026-12-10T09:00:00Z',
  status: 'ok',
  ...overrides,
})
const EARLIER = '2026-12-10T08:59:59Z'
const LATER = '2026-12-10T09:00:01Z'

test('1초 이른 빈 응답으로 바꾸면 퇴행이다', () => {
  assert.equal(regressed([row()], [row({ at: EARLIER, status: 'empty' })]), true)
})

test('다른 행이 최신이어도 하나만 과거면 퇴행이다', () => {
  const previous = [row(), row({ questionId: 'q2' })]
  const next = [row({ at: LATER }), row({ questionId: 'q2', at: EARLIER })]
  assert.equal(regressed(previous, next), true)
})

test('더 최신이거나 같은 시각의 정정은 허용한다', () => {
  assert.equal(regressed([row()], [row({ at: LATER })]), false)
  assert.equal(regressed([row()], [row({ status: 'empty' })]), false)
})

test('시간대 표기가 아니라 실제 시각으로 비교한다', () => {
  assert.equal(regressed([row()], [row({ at: '2026-12-10T18:00:00+09:00' })]), false)
  assert.equal(regressed([row()], [row({ at: '2026-12-10T04:00:00-05:00' })]), false)
  // 문자열로는 더 크지만 실제로는 1초 이르다.
  assert.equal(regressed([row()], [row({ at: '2026-12-10T17:59:59+09:00' })]), true)
})

test('키가 하나라도 다르면 과거 시각이어도 신규 측정이다', () => {
  for (const change of [
    { slug: 'other' },
    { week: '2026-W49' },
    { model: 'model-b' },
    { questionId: 'q2' },
  ]) {
    assert.equal(regressed([row()], [row(), row({ ...change, at: EARLIER })]), false)
  }
})

test('순서 차이와 빈 배열은 허용한다', () => {
  const a = row()
  const b = row({ questionId: 'q2', at: LATER })
  assert.equal(regressed([a, b], [b, a]), false)
  assert.equal(regressed([], [a]), false)
  assert.equal(regressed([a], []), false)
})

test('입력을 변경하지 않는다', () => {
  const previous = [row({ questionId: 'q2' }), row()]
  const next = [row({ at: LATER }), row({ questionId: 'q2', at: EARLIER })]
  const before = structuredClone({ previous, next })
  regressed(previous, next)
  assert.deepEqual({ previous, next }, before)
})
