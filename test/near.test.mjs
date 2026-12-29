import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nearBack, nearby, nearCard, ranges } from '../src/near.mjs'
import { evaluate } from '../src/rules.mjs'
import { create, workspace } from '../src/view.mjs'

const ulsan = 'places-campsites--ulsan'
const busan = 'places-campsites--busan'
const gemini = 'google/gemini-3.5-flash-lite'
const gpt = 'openai/gpt-6-luna'
const weeks = ['2026-12-27', '2026-12-20']
const lodge = {
  id: 'lodge',
  key: '17',
  slug: ulsan,
  name: '황방산 오토야영장',
  checked: '2026-12-29',
  links: [
    ['현황', 'https://example.com/status'],
    ['수칙', 'https://example.com/rules'],
    ['예약', 'https://example.com/booking'],
  ],
}
const camps = [
  { ...lodge, id: 'port', key: '01', slug: busan, name: '부산항' },
  { ...lodge, id: 'other', key: '19', name: '강동' },
  lodge,
]
const place = (id, rank, name = id) => ({ id, name, rank })
const answer = (week, model, places, more = {}) => ({ slug: ulsan, week, model, status: 'ok', places, ...more })
const base = [
  answer(weeks[0], gpt, [place('other', 1), place('lodge', 4)]),
  answer(weeks[0], gemini, [place('other', 1), place('lodge', 3)]),
  answer(weeks[1], gpt, [place('lodge', 1)]),
  answer(weeks[1], gemini, [place('other', 1)]),
]
const snapshot = (answers = base, more = {}) => ({ weeks, camps, answers, ...more })
const dog = (more = {}) => ({
  weights: ['11'],
  gear: 'camper',
  height: '',
  length: '',
  vehicle: 'unknown',
  ...more,
})
const small = dog({ vehicle: 'small', length: '5.49' })
const large = (length) => dog({ vehicle: 'large', length })
const plain = (html) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

test('C2 등장 수와 최신 주의 가장 앞 순번', () => {
  const state = nearby(snapshot(), small)
  assert.deepEqual([state.total, state.count, state.silent, state.missing], [4, 3, 0, 0])
  assert.equal(state.best.rank, 3)
  assert.deepEqual(state.move.route, { slug: ulsan, week: weeks[0], model: gemini, id: 'lodge' })
  const html = nearCard(snapshot(), small)
  assert.match(plain(html), /최근 2주 울산 답변 4건 중 3건에 나왔어요 12\.27 주 Gemini 답변에서 3번째/)
  assert.ok(html.includes('https://www.genrank.com/ko-kr/q/' + ulsan))
  assert.match(plain(html), /공식 안내 2026\.12\.29 확인/)
})

test('C3 미입력·다견·카라반·불일치는 자리를 추천하지 않는다', () => {
  for (const [profile, label] of [
    [dog(), '차종·전장 확인 필요'],
    [dog({ vehicle: 'small' }), '차종·전장 확인 필요'],
    [dog({ length: '6' }), '차종·전장 확인 필요'],
    [dog({ weights: ['11', '5'], vehicle: 'small', length: '5' }), '여러 마리 동반은 문의 필요'],
    [dog({ vehicle: 'caravan', length: '5' }), '개인 카라반은 문의 필요'],
    [dog({ vehicle: 'small', length: '5.5' }), '운영사 확인 필요'],
    [large('5.49'), '운영사 확인 필요'],
  ]) {
    const state = nearby(snapshot(), profile)
    assert.deepEqual([state.sites, state.n, state.move], [[], null, null])
    const html = nearCard(snapshot(), profile)
    assert.ok(plain(html).includes(label), label)
    assert.ok(!html.includes('near-go'))
    assert.ok(!html.includes('example.com/booking'), '후보가 아니면 예약 링크를 내지 않는다')
    assert.ok(html.includes('tel:0527082833'))
  }
  assert.match(nearCard(snapshot(), dog()), /차종·전장 입력/)
})

test('C4 소형 16면은 101번, 대형 2면은 111번', () => {
  const state = nearby(snapshot(), small)
  assert.equal(ranges(state.sites), '101~103·105~110·112~118')
  assert.deepEqual([state.sites.length, state.n], [16, 101])
  for (const length of ['5.5', '5.51']) {
    const { sites, n } = nearby(snapshot(), large(length))
    assert.deepEqual([sites, n], [[104, 111], 111])
  }
  assert.equal(nearby(snapshot(), dog({ gear: 'tent' })).n, 101)
})

test('C5 전장 10m 이상은 여유 확인, 일반 구역 제한과 텐트 규정은 유지', () => {
  const states = (length) => [101, 104, 111].map((n) => evaluate('17', large(length), n).state)
  assert.deepEqual(states('9.99'), ['block', 'pass', 'pass'])
  for (const length of ['10', '10.0', '10.01', '12']) assert.deepEqual(states(length), ['block', 'check', 'check'])
  assert.equal(nearby(snapshot(), large('10')).move, null)
  const tent = dog({ gear: 'tent', vehicle: 'large', length: '12' })
  assert.equal(evaluate('17', tent, 101).state, 'pass')
  assert.equal(evaluate('17', tent, 104).state, 'block')
})

test('C6 이름·지역·답변 순서가 달라도 같은 시설만 찾는다', () => {
  const decoys = [
    answer(weeks[0], gpt, [place('twin', 1, lodge.name)]),
    answer(weeks[0], gemini, [place('lodge', 1)], { slug: busan }),
    answer('2026-11-01', gpt, [place('lodge', 1)]),
  ]
  const none = nearby(snapshot(decoys), small)
  assert.deepEqual([none.total, none.count, none.best, none.move], [1, 0, null, null])
  assert.deepEqual(nearby(snapshot(base.toReversed()), small).move, nearby(snapshot(), small).move)
  assert.equal(nearby(snapshot(base, { camps: camps.slice(0, 2) }), small), null)
  assert.equal(nearCard(snapshot(base, { camps: camps.slice(0, 2) }), small), '')
})

test('C6 열리는 답변에 황방산이 없으면 이동하지 않는다', () => {
  const twice = [answer(weeks[0], gpt, [place('other', 1)]), answer(weeks[0], gpt, [place('lodge', 2)])]
  const state = nearby(snapshot(twice), small)
  assert.deepEqual([state.count, state.move], [1, null])
  assert.match(nearCard(snapshot(twice), small), /열 수 있는 울산 답변이 없어요/)
})

test('C6 0건, 빈 답변, 누락을 구별하고 지난 자료를 알린다', () => {
  const card = (answers, more) => plain(nearCard(snapshot(answers, more), small))
  const zero = weeks.map((week) => answer(week, gpt, [place('other', 1)]))
  assert.match(card(zero), /울산 답변 2건 중 0건/)
  assert.match(card([]), /울산 답변 기록이 없어요/)
  const empty = weeks.map((week) => answer(week, gpt, [], { status: 'empty' }))
  assert.match(card(empty), /2건에서 장소를 확인하지 못했어요/)
  const mixed = card([empty[0], base[2], base[3]])
  assert.match(mixed, /3건 중 1건/)
  assert.match(mixed, /1건은 답변이나 장소 기록이 비어/)
  assert.match(mixed, /1건은 측정 기록이 빠져/)
  assert.match(mixed, /지난 답변을 보여 드려요/)
  assert.match(card(base, { refresh: { state: 'failed' } }), /갱신 실패 저장된 자료 기준/)
  assert.doesNotMatch(card(base, { refresh: { state: 'ok' } }), /저장된 자료 기준/)
})

test('C6 한 주의 모델 교체는 누락이 아니고 빠진 답변만 센다', () => {
  const four = ['2026-12-27', '2026-12-20', '2026-12-13', '2026-12-06']
  const full = four.flatMap((week) =>
    Array.from({ length: 6 }, (_, i) => answer(week, 'model-' + i, [place('lodge', 1)])),
  )
  const swapped = full.map((row, i) => (i === 8 ? { ...row, model: 'model-new' } : row))
  const missing = (answers) => nearby(snapshot(answers, { weeks: four }), small).missing
  assert.equal(missing(full), 0)
  assert.equal(missing(swapped), 0)
  assert.equal(missing(swapped.slice(1)), 1)
  assert.equal(missing([]), 0)
})

test('C6 대왕암은 유효한 답변의 등장 수와 운영사 수칙으로 비교한다', () => {
  const rules = 'https://example.com/daewangam'
  const rock = { ...lodge, id: 'rock', key: '21', name: '대왕암공원오토캠핑장', links: [['수칙', rules]] }
  const answers = [
    answer(weeks[0], gpt, [place('rock', 1), place('lodge', 2)]),
    answer(weeks[0], gemini, [place('rock', 1)]),
    answer(weeks[1], gpt, [place('rock', 1)], { status: 'empty' }),
    answer(weeks[1], gemini, [place('twin', 1, rock.name)]),
  ]
  const more = { camps: [...camps, rock] }
  for (const profile of [small, dog()]) {
    const html = nearCard(snapshot(answers, more), profile)
    assert.match(plain(html), /최근 2주 울산 측정 4건 중 답변 3건 · 황방산 등장 1건/)
    assert.match(plain(html), /대왕암은 2건에 등장해도 반려견 입실 금지예요\./)
    assert.doesNotMatch(plain(html), /건과 달리/)
    assert.ok(html.includes(`href="${rules}"`))
    assert.ok(!html.split('class="near-links"')[1].includes(rules))
    assert.ok(html.split('class="near-links"')[1].includes(lodge.links[1][1]), '황방산 동반 수칙')
    assert.doesNotMatch(plain(html), /[:;]/)
  }
  for (const data of [
    snapshot(answers),
    snapshot(base, more),
    snapshot(answers, { camps: [...camps, { ...rock, key: undefined }] }),
    snapshot(answers, { camps: [...camps, { ...rock, links: [] }] }),
    snapshot(answers, { camps: [...camps, { ...rock, slug: busan }] }),
  ])
    assert.doesNotMatch(nearCard(data, small), /대왕암/)
})

test('C6 접힌 제목은 후보, 복귀 안내는 부산임을 밝힌다', () => {
  const summary = plain(nearCard(snapshot(), large('6')).split('</summary>')[0])
  assert.match(summary, /규정상 후보 2면 104·111번/)
  assert.match(plain(nearBack({ week: weeks[1], model: gpt }, small)), /부산 12\.20 주 GPT 답변/)
})

test('C9 7번 바로가기는 울산 카드가 있을 때만 나온다', () => {
  const data = snapshot([answer(weeks[0], gpt, [place('port', 1)], { slug: busan })])
  const page = (pitch, near) => workspace(data, create(data, {}), dog(), pitch, true, '', '', near)
  assert.match(page(7, true), /<a class="near-jump" href="#near-title" tabindex="-1">만석이면 울산 보기 ↓<\/a>/)
  assert.match(plain(page(7, true)), /오토 A7 · 7번 만석이면 울산 보기/)
  assert.doesNotMatch(page(7, false), /near-jump/)
  assert.doesNotMatch(page(8, true), /near-jump/)
})

test('C7 복귀 버튼은 지금 조건으로 부산항 7번을 다시 판정한다', () => {
  const from = { slug: busan, week: weeks[1], model: gpt, id: 'port' }
  assert.match(plain(nearBack(from, small)), /12\.20 주 GPT 답변 · 지금 조건으로 규정상 후보/)
  assert.match(plain(nearBack(from, dog({ weights: ['15'] }))), /지금 조건으로 제한/)
})

test('C9 새 문구에 콜론과 세미콜론이 없다', () => {
  for (const profile of [dog(), small, large('6'), large('10'), dog({ gear: 'tent' })])
    assert.doesNotMatch(plain(nearCard(snapshot(), profile)), /[:;]/)
})
