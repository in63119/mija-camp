import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { busanWeeks, cleanTeam, duoHash, matchTeams, pickPair, readDuo } from '../src/duo.mjs'
import { evaluate } from '../src/rules.mjs'

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'))
const camps = load('camps')
const campOf = (key) => camps.find((camp) => camp.key === key)
const weeks = ['2026-12-27', '2026-12-20']
const [latest, last] = weeks

const team = (gear, weights, extra = {}) => ({
  weights: [weights].flat(),
  gear,
  height: '',
  length: '',
  vehicle: 'unknown',
  ...extra,
})
const camper = team('camper', '11')
const tent = team('tent', '8')

const answer = (model, week, keys, extra = {}) => ({
  slug: campOf('01').slug,
  questionId: 'q',
  regionId: 'busan',
  method: 'v1.0',
  status: 'ok',
  model,
  week,
  places: keys.map((key, i) => ({ id: campOf(key).id, name: campOf(key).name, rank: i + 1 })),
  ...extra,
})
const dataOf = (answers = [], list = weeks) => ({ answers, camps, weeks: list })
const at = (key, a, b, data = dataOf()) => matchTeams(data, a, b).find(({ camp }) => camp.key === key)
const sites = (...ns) => ns.map((n) => ({ n, state: 'pass' }))

test('C1 초대와 답장 링크가 왕복한다', () => {
  assert.equal(duoHash(camper), '#duo=1_c_11___u')
  assert.equal(duoHash(camper, tent), '#duo=1_c_11___u_t_8___u')
  assert.deepEqual(readDuo(duoHash(camper)), { a: cleanTeam(camper), b: null })
  const a = team('camper', '14.999999999999999999', { height: '.5', length: '5.490', vehicle: 'small' })
  const b = team('tent', ['8', '8.10', '3', '15.0'])
  const read = readDuo(duoHash(a, b))
  assert.deepEqual(read, { a: cleanTeam(a), b: cleanTeam(b) })
  assert.equal(read.a.weights[0], '14.999999999999999999')
  assert.deepEqual(read.b.weights, ['8', '8.10', '3', '15.0'])
  for (const vehicle of ['unknown', 'small', 'large', 'caravan'])
    assert.equal(readDuo(duoHash(team('camper', '1', { vehicle }))).a.vehicle, vehicle)
})

test('C1 가장 긴 링크도 읽고 그보다 길면 거부한다', () => {
  const long = '1'.repeat(32)
  const full = team('camper', Array(4).fill(long), { length: long })
  const hash = duoHash(full, full)
  assert.equal(hash.length, 346)
  assert.ok(readDuo(hash))
  assert.equal(readDuo(hash + '1'), null)
})

test('C2 이름과 숨은 값은 사본에서 빠지고 원본은 그대로다', () => {
  const source = { ...team('tent', ['8', '3'], { height: '38', length: '5.4', vehicle: 'large' }), names: ['두부', ''] }
  const copy = structuredClone(source)
  const clean = cleanTeam(source)
  assert.deepEqual(clean, { ...team('tent', ['8', '3']), names: ['', ''] })
  assert.notEqual(clean.weights, source.weights)
  assert.deepEqual(source, copy)
  assert.equal(duoHash(source), '#duo=1_t_8-3___u')
  assert.equal(cleanTeam(team('tent', '8', { height: '38' })).height, '38')
})

test('C2 잘못된 프로필은 고치지 않고 거부한다', () => {
  const bad = [
    null,
    undefined,
    [],
    'x',
    {},
    team('tent', []),
    team('tent', Array(5).fill('1')),
    team('tent', [11]),
    team('tent', '0'),
    team('tent', '-1'),
    team('tent', '1e3'),
    team('tent', '1'.repeat(33)),
    team('car', '8'),
    team('camper', '8', { vehicle: 'bus' }),
    team('tent', '8', { length: '<b>' }),
    team('tent', ['8', '3'], { height: '<b>' }),
    { ...tent, extra: 1 },
    { ...tent, names: ['<b>'] },
    { ...tent, names: [] },
    { ...tent, names: null },
  ]
  for (const value of bad) {
    assert.equal(cleanTeam(value), null)
    assert.equal(duoHash(value), null)
    if (value != null) assert.equal(duoHash(tent, value), null)
  }
})

test('C2 위변조한 링크는 거부한다', () => {
  const bad = [
    null,
    {},
    '',
    '#duo=',
    '#duo=1_',
    'duo=1_t_8___u',
    '#duo=2_t_8___u',
    '#duo=01_t_8___u',
    '#duo=1_t_8___s',
    '#duo=1_t_8__5.4_u',
    '#duo=1_t_8-3_38__u',
    '#duo=1_t_8___u_',
    '#duo=1_t_8___u_x',
    '#duo=1_t_8___u&a=1',
    '#duo=1_t_8___u\n',
    '#duo=1_t_%38___u',
    '#duo=1_t_８___u',
    '#duo=1_t_ 8___u',
    '#duo=1_t_<b>___u',
    '#duo=1_t_8-___u',
    '#duo=1_t_1-1-1-1-1___u',
    '#duo=1_tent_8___u',
    '#duo=1_constructor_8___u',
    '#duo=1_t_8___u_t_0___u',
    '#duo=1_t_8___u_t_8___u_t_8___u',
    '#duo=1_t_' + '1'.repeat(1e5) + '___u',
  ]
  for (const hash of bad) assert.equal(readDuo(hash), null, String(hash).slice(0, 60))
})

test('C3 32곳을 key순으로 모두 주고 기존 판정을 바꾸지 않는다', () => {
  const data = { ...dataOf(), camps: [...camps].reverse() }
  const matches = matchTeams(data, camper, tent)
  assert.equal(matches.length, 32)
  assert.deepEqual(matches.map(({ camp }) => camp.key), camps.map(({ key }) => key).sort())
  assert.equal(data.camps[0].key, '32')
  for (const { camp, left, right } of matches) {
    assert.deepEqual(left, evaluate(camp.key, camper))
    assert.deepEqual(right, evaluate(camp.key, tent))
  }
})

test('C3 양팀·한 팀·모름·금지를 구별한다', () => {
  assert.equal(at('01', camper, tent).state, 'pair')
  assert.deepEqual(at('01', camper, tent).pair, [7, 6])
  assert.deepEqual(at('01', tent, camper).pair, [7, 6])
  assert.equal(at('07', tent, tent).state, 'both')
  assert.equal(at('07', tent, tent).pair, null)
  assert.equal(at('07', tent, camper).state, 'single')
  assert.equal(at('07', camper, tent).state, 'single')
  assert.equal(at('16', tent, tent).state, 'check')
  assert.equal(at('02', camper, tent).state, 'block')
  // 답장이 없는 초대는 후보로 세지 않는다.
  assert.equal(at('01', camper, null).state, 'check')
  assert.equal(at('01', camper, null).pair, null)
})

test('C3 순서를 바꾸면 번호도 팀을 따라간다', () => {
  const large = team('camper', '8', { vehicle: 'large', length: '5.5' })
  assert.deepEqual(at('17', tent, large).pair, [101, 111])
  assert.deepEqual(at('17', large, tent).pair, [111, 101])
})

test('C3 황방산은 111번을 먼저 고르고 104번은 불가피할 때만 쓴다', () => {
  const large = team('camper', '8', { vehicle: 'large', length: '5.5' })
  // 두 팀이 모두 대형이면 맞는 자리가 두 곳뿐이다.
  assert.equal(at('17', large, large).state, 'pair')
  assert.deepEqual(at('17', large, large).pair, [111, 104])
  assert.deepEqual(pickPair('17', sites(104), sites(104, 111)), [104, 111])
  assert.deepEqual(pickPair('17', sites(104), sites(103, 104)), [104, 103])
  assert.equal(pickPair('17', sites(104), sites(104)), null)
  // 111번을 상대에게 넘겨 104번을 피할 수 있으면 그렇게 한다.
  assert.deepEqual(pickPair('17', sites(101, 104, 111), sites(104, 111)), [101, 111])
  assert.deepEqual(pickPair('17', sites(104, 111), sites(101, 104, 111)), [111, 101])
  assert.deepEqual(pickPair('17', sites(105, 104, 103), sites(105, 104, 103)), [103, 105])
  // 다른 시설의 같은 번호에는 적용하지 않는다.
  assert.deepEqual(pickPair('10', sites(111, 104), sites(111, 104)), [104, 111])
})

test('C3 같은 번호는 고르지 않고 가능한 다른 조합을 찾는다', () => {
  assert.equal(pickPair('17', sites(1), sites(1)), null)
  assert.equal(pickPair('17', [], sites(1)), null)
  assert.deepEqual(pickPair('17', sites(1), sites(1, 2)), [1, 2])
  assert.deepEqual(pickPair('17', sites(1, 2), sites(1)), [2, 1])
  assert.deepEqual(pickPair('17', sites(10, 9), sites(10, 9)), [9, 10])
  assert.deepEqual(pickPair('17', sites(6, 7), sites(6, 7)), [6, 7])
  assert.equal(pickPair('01', sites(7), sites(7)), null)
  assert.deepEqual(pickPair('01', sites(6), sites(6, 7)), [6, 7])
  assert.deepEqual(pickPair('01', sites(7), sites(17, 18)), [7, 17])
  assert.equal(pickPair('01', sites(7), [{ n: 6, state: 'check' }]), null)
})

test('C4 체중 경계를 반올림하지 않는다', () => {
  const states = (key, values) => values.map((kg) => at(key, tent, team('tent', kg)).state)
  const near = ['14.999999999999999999', '15', '15.1']
  assert.deepEqual(states('01', near), ['pair', 'single', 'single'])
  assert.deepEqual(states('12', near), ['both', 'single', 'single'])
  assert.deepEqual(states('11', near), ['both', 'both', 'both'])
  assert.deepEqual(at('10', team('tent', '15'), team('tent', '15')).state, 'check')
  assert.deepEqual(at('10', team('tent', '15.1'), team('tent', '15.1')).state, 'block')
  assert.deepEqual(states('07', ['8', '8.1']), ['both', 'single'])
})

test('C4 전장 5.5m와 여러 마리 경계', () => {
  const small = (length) => team('camper', '8', { vehicle: 'small', length })
  assert.equal(at('17', small('5.49'), tent).state, 'pair')
  assert.deepEqual(at('17', small('5.49'), tent).pair, [101, 102])
  assert.equal(at('17', small('5.5'), tent).state, 'check')
  assert.equal(at('17', small('5.5'), tent).pair, null)
  assert.equal(at('01', camper, team('tent', ['8', '3'])).state, 'pair')
  assert.equal(at('01', camper, team('tent', ['8', '3', '3'])).state, 'single')
  assert.equal(at('01', camper, team('tent', ['8', '15'])).state, 'single')
  assert.equal(at('07', tent, team('tent', ['8', '3'])).state, 'check')
})

test('C5 최신 주와 정확히 7일 전 답변만 원본 행으로 준다', () => {
  const now = answer('a', latest, ['01'])
  const before = answer('a', last, ['02', '01'])
  const data = dataOf([
    now,
    before,
    answer('b', latest, ['01']),
    answer('b', latest, ['01']),
    answer('c', latest, ['01'], { status: 'empty' }),
    answer('d', latest, ['01'], { slug: 'places-campsites--ulsan' }),
    answer('e', latest, ['02']),
    answer('f', latest, [], { places: null }),
    null,
  ])
  const port = at('01', camper, tent, data)
  assert.equal(port.now.length, 1)
  assert.equal(port.now[0], now)
  assert.equal(port.before.length, 1)
  assert.equal(port.before[0], before)
  // 답변에 없어도 규정 판정은 같고, 답변에 있어도 금지는 금지다.
  assert.equal(at('01', camper, tent).state, port.state)
  assert.equal(at('02', camper, tent, data).state, 'block')
  assert.equal(at('02', camper, tent, data).now.length, 1)

  const gap = dataOf([now, answer('a', '2026-12-13', ['01'])], [latest, '2026-12-13'])
  assert.deepEqual(at('01', camper, tent, gap).before, [])
  assert.equal(busanWeeks(gap, matchTeams(gap, camper, tent)).compared, 0)
})

test('C5 비교할 수 없는 답변은 증감에서 뺀다', () => {
  const both = (model, extra) => [answer(model, last, ['01']), answer(model, latest, ['01'], extra)]
  const data = dataOf([
    null,
    ...both('same'),
    answer('new', last, ['02']),
    answer('new', latest, ['02', '01']),
    answer('missing', latest, ['01']),
    ...both('twice'),
    answer('twice', latest, ['02']),
    ...both('method', { method: 'v2.0' }),
    ...both('empty', { status: 'empty', places: [] }),
    ...both('unextracted', { places: [] }),
    ...both('broken', { places: [null] }),
    ...both('region', { regionId: 'seoul' }),
    ...both('question', { questionId: 'other' }),
    ...both('ulsan').map((row) => ({ ...row, slug: 'places-campsites--ulsan' })),
  ])
  const result = busanWeeks(data, matchTeams(data, camper, tent))
  assert.deepEqual(result.weeks, [last, latest])
  assert.deepEqual(result.pairs.filter(({ reason }) => !reason).map(({ model }) => model), ['same', 'new'])
  assert.equal(result.compared, 2)
  assert.equal(result.excluded, 8)
  assert.equal(result.before.count, 1)
  assert.equal(result.after.count, 2)
  const fresh = result.pairs.find(({ model }) => model === 'new')
  assert.deepEqual(fresh.before.matches, [])
  assert.deepEqual(fresh.after.matches.map(({ camp }) => camp.key), ['01'])
  assert.equal(data.answers[fresh.after.index], fresh.after.row)
})

test('C5 번호를 모르는 시설은 주간 후보로 세지 않는다', () => {
  const data = dataOf([answer('a', last, ['07']), answer('a', latest, ['07'])])
  const matches = matchTeams(data, tent, tent)
  assert.equal(matches.find(({ camp }) => camp.key === '07').state, 'both')
  const result = busanWeeks(data, matches)
  assert.equal(result.compared, 1)
  assert.equal(result.after.count, 0)
})

test('C5 한 팀이 제한된 시설은 다른 팀이 확인 필요여도 주간에서 제한이다', () => {
  const { a, b } = readDuo('#duo=1_c_8___u_c_8.1___u')
  const saved = load('answers')
  const answers = Array.isArray(saved) ? saved : saved.answers
  const data = dataOf(answers, weeks)
  for (const [x, y] of [[a, b], [b, a]]) {
    const matches = matchTeams(data, x, y)
    const seven = matches.find(({ camp }) => camp.key === '07')
    assert.deepEqual([seven.left.state, seven.right.state].sort(), ['block', 'check'])
    assert.equal(seven.state, 'check')
    const { before } = busanWeeks(data, matches).pairs.find(({ model }) => model === 'serpapi/google-ai-overview')
    assert.deepEqual(before.items.map(({ camp }) => camp?.key).sort(), ['02', '03', '05', '07'])
    assert.deepEqual(before.items.map(({ verdict }) => verdict.state), Array(4).fill('block'))
    assert.equal(before.state, 'none')
    assert.deepEqual(before.matches, [])
  }
})

test('C5 제한된 팀이 없으면 주간에서도 확인 필요로 남는다', () => {
  const data = dataOf([answer('a', last, ['07']), answer('a', latest, ['07'])])
  const two = team('tent', ['8', '3'])
  for (const [x, y, states] of [
    [tent, two, ['pass', 'check']],
    [two, tent, ['check', 'pass']],
    [two, two, ['check', 'check']],
  ]) {
    const matches = matchTeams(data, x, y)
    const seven = matches.find(({ camp }) => camp.key === '07')
    assert.deepEqual([seven.left.state, seven.right.state], states)
    const [{ after }] = busanWeeks(data, matches).pairs
    assert.equal(after.items[0].verdict.state, 'check')
    assert.equal(after.state, 'unknown')
  }
})

test('C5 실제 답변은 12월 20일 4건에서 27일 6건이 된다', () => {
  const saved = load('answers')
  const answers = Array.isArray(saved) ? saved : saved.answers
  const data = dataOf(answers, [...new Set(answers.map(({ week }) => week))].sort().reverse())
  const result = busanWeeks(data, matchTeams(data, camper, tent))
  assert.deepEqual(result.weeks, ['2026-12-20', '2026-12-27'])
  assert.equal(result.before.count, 4)
  assert.equal(result.after.count, 6)
})
