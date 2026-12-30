import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { boundary } from '../src/boundary.mjs'
import { busanWeeks, duoHash, matchTeams, teamRows } from '../src/duo.mjs'
import { reminder } from '../src/revisit.mjs'

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'))
const camps = load('camps')
const campOf = (key) => camps.find((camp) => camp.key === key)
const counts = ({ found, unknown, none, missing }) => [found, unknown, none, missing]
const team = (gear, weight) => ({ weights: [weight], gear, height: '', length: '', vehicle: 'unknown' })

// 실제 자료의 주차가 바뀌어도 유효한 합성 자료.
const weeks = ['2030-01-27', '2030-01-20', '2030-01-13', '2030-01-06']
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
const sample = () => ({
  camps,
  weeks,
  answers: [
    ...weeks.map((week) => answer('a', week, ['01'])),
    answer('b', weeks[0], ['02']),
    answer('b', weeks[1], ['16']),
    answer('b', weeks[2], ['02', '01']),
    answer('b', weeks[3], ['16', '01']),
  ],
})
// 마지막 행(b, 가장 오래된 주, 후보 있음)만 바꾼 자료.
const replaceLast = (...rows) => {
  const data = sample()
  return { ...data, answers: [...data.answers.slice(0, -1), ...rows] }
}

test('C1 실제 4주 답변은 14.9kg에서 15.0kg이 되면 20/1/3에서 0/13/11이 된다', (t) => {
  const saved = load('answers')
  const answers = Array.isArray(saved) ? saved : saved.answers
  const list = [...new Set(answers.map(({ week }) => week))].sort().reverse()
  if (list[0] !== '2026-12-27' || list.length !== 4) return t.skip('고정한 주차의 자료가 아니다')
  const data = { answers, camps, weeks: list }
  const under = boundary(data, '14.9')
  const at = boundary(data, '15.0')
  assert.deepEqual(counts(under), [20, 1, 3, 0])
  assert.deepEqual(counts(at), [0, 13, 11, 0])
  assert.deepEqual([under.combinations, at.combinations], [56, 0])
  assert.deepEqual([under.pair, at.pair], [[7, 6], null])
  assert.deepEqual(boundary(data, '14.9'), under)
  const over = boundary(data, '15.1')
  assert.deepEqual([over.found, over.unknown + over.none, over.combinations], [0, 24, 0])
})

test('C1 합성 4주를 모두 세고 되돌리면 처음 결과와 같다', () => {
  const data = sample()
  const copy = structuredClone(data)
  const under = boundary(data, '14.9')
  assert.equal(under.rows.length, 8)
  assert.deepEqual(counts(under), [6, 1, 1, 0])
  assert.deepEqual(counts(boundary(data, '15.0')), [0, 2, 6, 0])
  assert.deepEqual(boundary(data, '14.9'), under)
  assert.deepEqual(data, copy)
})

test('C1 부산항 배정은 체중 문자열을 반올림하지 않는다', () => {
  for (const [weight, combinations, pair] of [
    ['14.9', 56, [7, 6]],
    ['14.999999999999999999', 56, [7, 6]],
    ['15', 0, null],
    ['15.0', 0, null],
    ['15.1', 0, null],
  ]) {
    const result = boundary(sample(), weight)
    assert.equal(result.combinations, combinations, weight)
    assert.deepEqual(result.pair, pair, weight)
    assert.equal(result.port.camp.key, '01')
    assert.equal(result.port.state, pair ? 'pair' : 'single')
  }
  for (const weight of ['', '0', '-1', '15kg', '1e1', 15, null, undefined])
    assert.equal(boundary(sample(), weight), null, String(weight))
})

test('C2 읽을 수 없거나 빠진 답변은 0건이 아니라 missing으로 센다', () => {
  const oldest = weeks[3]
  const cases = {
    없음: [],
    '빈 답변': [answer('b', oldest, [], { status: 'empty' })],
    미추출: [answer('b', oldest, [])],
    중복: [answer('b', oldest, ['01']), answer('b', oldest, ['02'])],
    '깨진 장소': [answer('b', oldest, [], { places: [null] })],
    'null 행': [null],
  }
  for (const [name, rows] of Object.entries(cases))
    assert.deepEqual(counts(boundary(replaceLast(...rows), '14.9')), [5, 1, 1, 1], name)
})

test('C2 서비스나 답변 전체가 빠져도 missing이 남는다', () => {
  const data = sample()
  const others = data.answers.filter(({ model }) => model === 'a')
  const elsewhere = answer('b', weeks[0], ['01'], { slug: 'places-campsites--ulsan' })
  assert.deepEqual(counts(boundary({ ...data, answers: [...others, elsewhere] }, '14.9')), [4, 0, 0, 4])
  assert.deepEqual(counts(boundary({ ...data, answers: [] }, '14.9')), [0, 0, 0, 4])
})

// 실시간 자료처럼 질문·주마다 서비스 6개가 있는 자료. rename은 새 model id를, 빼려면 null을 준다.
const ulsan = 'places-campsites--ulsan'
const standard = (rename = ({ model }) => model) => ({
  camps,
  weeks,
  answers: weeks
    .flatMap((week) =>
      [campOf('01').slug, ulsan].flatMap((slug) =>
        ['a', 'b', 'c', 'd', 'e', 'f'].map((model) => answer(model, week, ['01'], { slug })),
      ),
    )
    .map((row) => ({ ...row, model: rename(row) }))
    .filter(({ model }) => model),
})

test('C2 model id가 바뀌어도 자료 부족으로 세지 않는다', () => {
  const swap = (when) => (row) => (row.model === 'f' && when(row) ? 'new' : row.model)
  const cases = {
    그대로: undefined,
    '최신 주 전체': swap(({ week }) => week === weeks[0]),
    '최신 주 부산만': swap(({ week, slug }) => week === weeks[0] && slug !== ulsan),
    '최신 주 울산만': swap(({ week, slug }) => week === weeks[0] && slug === ulsan),
    '모든 주 울산만': swap(({ slug }) => slug === ulsan),
    '매주 다른 id': ({ model, week }) => model + week,
  }
  for (const [name, rename] of Object.entries(cases))
    assert.deepEqual(counts(boundary(standard(rename), '14.9')), [24, 0, 0, 0], name)

  // 축소 표본에서도 주가 다른 id는 합치지 않고, 범위 밖의 주는 보지 않는다.
  const data = sample()
  const answers = data.answers.map((row) =>
    row.model === 'b' && row.week === weeks[0] ? { ...row, model: 'new' } : row,
  )
  answers.push(...['x', 'y', 'z'].map((model) => answer(model, '2029-12-30', ['01'])))
  assert.deepEqual(counts(boundary({ ...data, answers }, '14.9')), [6, 1, 1, 0])
})

test('C2 model id가 바뀐 자료에서도 실제로 빠진 답변은 센다', () => {
  const drop = (when) => (row) =>
    row.slug !== ulsan && when(row) ? null : row.model === 'f' && row.week === weeks[0] ? 'new' : row.model
  const cases = [
    [drop(({ model, week }) => model === 'a' && week === weeks[0]), [23, 0, 0, 1]],
    [drop(({ model }) => model === 'a'), [20, 0, 0, 4]],
    [drop(({ week }) => week === weeks[1]), [18, 0, 0, 6]],
    [drop(() => true), [0, 0, 0, 24]],
    // 한 주에 모든 질문에서 빠진 서비스도 다른 주의 폭으로 알아낸다.
    [({ model, week }) => (model === 'a' && week === weeks[0] ? null : model), [23, 0, 0, 1]],
  ]
  for (const [rename, expected] of cases)
    assert.deepEqual(counts(boundary(standard(rename), '14.9')), expected)
})

test('C2 이름이나 순번이 없는 장소로 후보를 만들지 않는다', () => {
  const { id, name } = campOf('01')
  const bad = [
    { id },
    { id, name },
    { id, rank: 1 },
    { id, name: ' ', rank: 1 },
    { id, name, rank: 0 },
    { id, name, rank: '1' },
    { name, rank: 1 },
  ]
  for (const place of bad) {
    const label = JSON.stringify(place)
    const oldest = replaceLast(answer('b', weeks[3], [], { places: [place] }))
    const result = boundary(oldest, '14.9')
    assert.deepEqual(counts(result), [5, 1, 1, 1], label)
    for (const { items } of result.rows)
      for (const item of items) assert.ok(item.place.name && item.place.rank, label)

    // 최신 주의 언급 기록과 주간 비교에도 나타나지 않는다.
    const data = sample()
    data.answers = data.answers.map((row) =>
      row.model === 'b' && row.week === weeks[0] ? { ...row, places: [place] } : row,
    )
    const matches = matchTeams(data, team('camper', '11'), team('tent', '14.9'))
    assert.deepEqual(
      matches.find(({ camp }) => camp.key === '01').now.map(({ model }) => model),
      ['a'],
      label,
    )
    assert.equal(busanWeeks(data, matches).compared, 1, label)
  }
})

test('C2 답변이 바뀌면 건수도 바뀐다', () => {
  assert.deepEqual(counts(boundary(replaceLast(answer('b', weeks[3], ['02'])), '14.9')), [5, 1, 2, 0])
})

test('C2 teamRows는 모든 주를 주고 busanWeeks는 그중 최근 두 주를 비교한다', () => {
  const data = sample()
  const matches = matchTeams(data, team('camper', '11'), team('tent', '14.9'))
  const rows = teamRows(data, matches)
  assert.deepEqual([...new Set(rows.map(({ row }) => row.week))].sort(), [...weeks].sort())
  const result = busanWeeks(data, matches)
  assert.deepEqual(result.weeks, [weeks[1], weeks[0]])
  assert.deepEqual([result.compared, result.before.count, result.after.count], [2, 1, 1])
})

const hash = duoHash(team('camper', '11'), team('tent', '14.9'))
const url = 'https://example.com/' + hash
const noon = new Date('2026-12-31T03:00:00Z') // 한국 12월 31일 정오
const unfold = (ics) => ics.replaceAll('\r\n ', '')
const field = (ics, name) =>
  unfold(ics)
    .split('\r\n')
    .find((line) => line.startsWith(name + ':'))
    ?.slice(name.length + 1)
const startOf = (date, now = noon) => {
  const ics = reminder(date, url, typeof now === 'string' ? new Date(now) : now)
  return ics && field(ics, 'DTSTART')
}

test('C6 전날 오전 9시(KST)에 울리는 단일 일정을 만든다', () => {
  const ics = reminder('2027-01-10', url, noon)
  assert.equal(field(ics, 'DTSTART'), '20270109T000000Z')
  assert.equal(field(ics, 'DTSTAMP'), '20261231T030000Z')
  assert.equal(field(ics, 'URL'), url)
  assert.equal(field(ics, 'TRIGGER'), 'PT0S')
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'))
  assert.ok(ics.endsWith('END:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n'))
  assert.equal(ics.split('BEGIN:VEVENT').length, 2)
  assert.equal(ics.split('BEGIN:VALARM').length, 2)
})

test('C6 날짜 경계와 윤년을 지킨다', () => {
  assert.equal(startOf('2026-12-30'), null)
  assert.equal(startOf('2026-12-31'), null)
  assert.equal(startOf('2027-01-02'), '20270101T000000Z')
  // UTC로는 12월 31일이지만 한국은 이미 1월 1일이다.
  assert.equal(startOf('2027-01-01', '2026-12-31T15:00:00Z'), null)
  assert.equal(startOf('2027-01-02', '2026-12-31T15:00:00Z'), '20270101T000000Z')
  assert.equal(startOf('2028-02-29'), '20280228T000000Z')
  assert.equal(startOf('2028-03-01'), '20280229T000000Z')
  assert.equal(startOf('2027-03-01'), '20270228T000000Z')
  for (const date of [
    '2027-02-29',
    '2100-02-29',
    '2027-02-30',
    '2027-04-31',
    '2027-13-01',
    '2027-00-10',
    '2027-01-00',
    '2027-1-10',
    '20270110',
    '2027-01-10\n',
    ' 2027-01-10',
    '2027-01-10T00:00:00Z',
    '',
    null,
    undefined,
    20270110,
  ])
    assert.equal(startOf(date), null, String(date))
})

test('C6 전날 9시가 지났으면 그날 남은 시간에 알리고, 남지 않았으면 거절한다', () => {
  const at = (now) => startOf('2027-01-01', now)
  assert.equal(at('2026-12-30T23:59:59.999Z'), '20261231T000000Z')
  assert.equal(at('2026-12-31T00:00:00Z'), '20261231T001000Z')
  assert.equal(at('2026-12-31T03:01:00Z'), '20261231T031500Z')
  assert.equal(at('2026-12-31T14:45:00Z'), '20261231T145500Z')
  assert.equal(at('2026-12-31T14:45:01Z'), null)
  assert.equal(at('2026-12-31T14:59:59Z'), null)
  assert.equal(reminder('2027-01-10', url, new Date(NaN)), null)
  assert.equal(reminder('2027-01-10', url, null), null)
})

test('C7 같은 날짜와 조건은 UID가 같고 다르면 갈린다', () => {
  const uid = (date, link, now = noon) => field(reminder(date, link, now), 'UID')
  const base = uid('2027-01-10', url)
  assert.ok(base)
  assert.equal(uid('2027-01-10', url, new Date('2027-01-09T05:00:00Z')), base)
  assert.notEqual(uid('2027-01-11', url), base)
  const other = duoHash(team('camper', '11'), team('tent', '15.0'))
  assert.notEqual(uid('2027-01-10', 'https://example.com/' + other), base)
})

test('C7 긴 링크도 UTF-8 75바이트 안에서 접고 이름은 넣지 않는다', () => {
  const long = '1'.repeat(32)
  const big = {
    ...team('camper', long),
    weights: Array(4).fill(long),
    length: long,
    names: ['두부', '', '', ''],
  }
  const link = 'https://example.com/' + duoHash(big, big)
  const ics = reminder('2027-01-10', link, noon)
  assert.doesNotMatch(ics.replaceAll('\r\n', ''), /[\r\n]/)
  for (const line of ics.split('\r\n')) {
    assert.ok(Buffer.byteLength(line) <= 75, line)
    assert.equal(Buffer.from(line).toString(), line)
  }
  assert.equal(field(ics, 'URL'), link)
  assert.ok(field(ics, 'DESCRIPTION').endsWith('\\n' + link))
  assert.ok(!unfold(ics).includes('두부'))
})

test('C7 첫 화면의 두 팀 결과가 아닌 링크는 거부한다', () => {
  const bad = [
    null,
    undefined,
    {},
    '',
    hash,
    '/' + hash,
    'https://example.com/',
    'https://example.com/' + duoHash(team('camper', '11')),
    'https://example.com/#duo=1_c_11___u_t_0___u',
    'https://example.com/#top',
    'https://example.com/path' + hash,
    'https://example.com/?a=1' + hash,
    'https://example.com/?' + hash,
    'https://user:pw@example.com/' + hash,
    'javascript:alert(1)' + hash,
    'data:text/html,x' + hash,
    'ftp://example.com/' + hash,
    'file:///' + hash,
    ' ' + url,
    url + ' ',
    url + '\r\nATTENDEE:mailto:x@example.com',
    'https://exam\nple.com/' + hash,
    url + '&x=1',
    'https://example.com/../' + hash,
  ]
  for (const link of bad) assert.equal(reminder('2027-01-10', link, noon), null, String(link))
  assert.ok(reminder('2027-01-10', 'http://localhost:3000/' + hash, noon))
})
