import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { busan } from '../src/evidence.mjs'
import { personal } from '../src/personal.mjs'

const json = (name) => JSON.parse(readFileSync(new URL('../data/' + name, import.meta.url), 'utf8'))
const real = () => ({ ...json('answers.json'), camps: json('camps.json') })

const profile = (gear, ...weights) => ({ weights, gear, vehicle: 'unknown', height: '', length: '' })
const camper = (...weights) => profile('camper', ...weights)
const tent = (...weights) => profile('tent', ...weights)

const rowAt = (result, week, model) => result.rows.find((r) => r.row.week === week && r.row.model === model)
const matchRank = (row, key) => row.matches.find((m) => m.camp.key === key)?.place.rank

test('C2 실제 24건: 11kg 한 마리와 캠핑카', () => {
  const data = real()
  const result = personal(data, camper('11'))
  assert.equal(result.rows.length, 24)
  assert.equal(result.first, 7)
  assert.equal(result.total, 20)
  assert.equal(result.unique, 1)
  for (const { index, row } of result.rows) {
    assert.equal(row, data.answers[index])
    assert.equal(row.slug, busan)
  }
  const claude = rowAt(result, '2026-12-13', 'anthropic/claude-haiku-5.5')
  assert.ok(claude)
  assert.equal(claude.state, 'found')
  assert.equal(matchRank(claude, '01'), 9)
})

test('C3 실제 24건: 텐트 체중 경계', () => {
  const data = real()
  for (const [weight, total] of [
    ['8', 24],
    ['8.1', 23],
    ['9.9', 23],
    ['10', 20],
  ])
    assert.equal(personal(data, tent(weight)).total, total, weight + 'kg')

  const gpt = (weight) => rowAt(personal(data, tent(weight)), '2026-12-20', 'openai/gpt-6-luna')
  assert.equal(matchRank(gpt('8'), '06'), 2)
  assert.equal(matchRank(gpt('8'), '07'), 5)
  assert.equal(matchRank(gpt('8.1'), '06'), 2)
  assert.equal(matchRank(gpt('8.1'), '07'), undefined)
  assert.equal(matchRank(gpt('10'), '06'), undefined)
})

test('C4 15kg 경계와 마릿수', () => {
  const data = real()
  const total = (...weights) => personal(data, camper(...weights)).total
  assert.equal(total('14.999999999999999999'), 20)
  assert.equal(total('15'), 0)
  assert.equal(total('15.1'), 0)
  assert.equal(total('11', '11'), 20)
  assert.equal(total('11', '15'), 0)
  assert.equal(total('11', '11', '11'), 0)
  assert.equal(personal(data, camper('15')).unique, 0)
})

const other = 'places-campsites--seoul'
const place = (id, rank) => ({ id, name: '장소 ' + id, rank })
const answer = (places, extra = {}) => ({
  week: 'w1',
  model: 'm',
  status: 'ok',
  slug: busan,
  places,
  ...extra,
})
const synthetic = () => ({
  weeks: ['w1'],
  camps: [
    { key: '01', id: 'port', slug: busan },
    { key: '02', id: 'banned', slug: busan },
    { key: '11', id: 'elsewhere', slug: other },
  ],
  answers: [
    answer([place('port', 1)], { slug: other }),
    answer([], { status: 'empty' }),
    answer([]),
    answer([place('port', 7), place('banned', 1), place('port', 4)]),
    answer([place('banned', 1)]),
    answer([place('banned', 1), place('mystery', 3)]),
    answer([place('elsewhere', 1)]),
    answer([place('port', 5), place('port', 1)]),
    answer([place('port', 1)], { week: 'w0' }),
  ],
})

test('C7 빈 응답·중복·순번 공백·미검증·다른 질문', () => {
  const result = personal(synthetic(), tent('5'))
  assert.deepEqual(
    result.rows.map((r) => [r.index, r.state]),
    [
      [1, 'empty'],
      [2, 'unextracted'],
      [3, 'found'],
      [4, 'none'],
      [5, 'unknown'],
      [6, 'unknown'],
      [7, 'found'],
    ],
  )
  const [empty, , gap, , mystery, elsewhere, repeated] = result.rows
  assert.deepEqual(empty.items, [])
  assert.deepEqual(
    gap.items.map((i) => [i.place.id, i.place.rank]),
    [
      ['banned', 1],
      ['port', 4],
    ],
  )
  assert.deepEqual(
    repeated.items.map((i) => i.place.rank),
    [1],
  )
  // 다른 질문의 캠프와 연결하지 않고, 모르는 장소를 제한으로 판정하지 않는다.
  for (const item of [mystery.items[1], elsewhere.items[0]]) {
    assert.equal(item.camp, undefined)
    assert.equal(item.verdict.state, 'check')
    assert.ok(item.verdict.reason)
  }
  const { first, total, unique, answered } = result
  assert.deepEqual({ first, total, unique, answered }, { first: 1, total: 2, unique: 1, answered: 6 })
})

test('C7 체중을 입력하지 않으면 확인 필요로 남긴다', () => {
  const result = personal(synthetic(), tent(''))
  assert.equal(result.total, 0)
  assert.equal(result.rows.find((r) => r.index === 7).state, 'unknown')
  assert.equal(result.rows.find((r) => r.index === 4).state, 'none')
})

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

test('C10 입력을 바꾸지 않고 같은 결과를 낸다', () => {
  const data = freeze(synthetic())
  const input = freeze(tent('5'))
  const result = personal(data, input)
  assert.deepEqual(data, synthetic())
  assert.deepEqual(input, tent('5'))
  assert.deepEqual(personal(data, input), result)
})
