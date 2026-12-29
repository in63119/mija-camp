import { weeklyCard } from '../src/weekly.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import raw from '../data/answers.json' with { type: 'json' }
import camps from '../data/camps.json' with { type: 'json' }
import { alternatives, digest, newsCard, othersCard } from '../src/arrival.mjs'
import { busan } from '../src/evidence.mjs'
import { personal } from '../src/personal.mjs'
import { create, workspace } from '../src/view.mjs'

const profile = (gear, ...weights) => ({ weights, gear, height: '', length: '', vehicle: 'unknown' })
const camper = profile('camper', '11')
const real = () => structuredClone({ ...raw, camps })
const plain = (html) =>
  html
    .replace(/<svg.*?<\/svg>/gs, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
const arrived = (data, who = camper, options = {}) => plain(newsCard(data, who, { arrived: true, ...options }))
const returned = (data, who = camper, options = {}) => plain(newsCard(data, who, { restored: true, ...options }))
const others = (data, who, example = null) => othersCard(data, who, personal(data, who).rows, { example })
const keys = (data, who) =>
  alternatives(personal(data, who).rows)
    .map(({ camp }) => camp.key)
    .sort()

// 가상 데이터. 두 서비스 중 하나만 이번 주에 부산항이 새로 나온다.
const [now, last, older] = ['2026-12-27', '2026-12-20', '2026-12-13']
const [claude, gpt] = ['anthropic/claude-haiku-5.5', 'openai/gpt-6-luna']
function fixture() {
  const camp = (key, name) => ({
    id: 'id-' + key,
    key,
    name,
    slug: busan,
    label: '부산',
    kind: '조건부',
    checked: '2026-12-28',
    // 부산항 화면은 세 번째 링크를 예약처로 쓴다.
    links: ['수칙', '배치도', '예약'].map((label) => [label, 'https://example.com/' + key]),
  })
  const row = (week, model, ...ids) => ({
    slug: busan,
    week,
    model,
    method: '7.3',
    status: 'ok',
    places: ids.map((key, i) => ({ id: 'id-' + key, name: '원문 ' + key, rank: i + 1 })),
  })
  return {
    weeks: [now, last, older],
    camps: [camp('01', '부산항'), camp('02', '영도'), camp('06', '<삼락>'), camp('28', '구덕')],
    answers: [
      row(now, claude, '01', '28'),
      row(now, gpt, '02', '01', 'x'),
      row(last, claude, '01'),
      row(last, gpt, '02', '06'),
      row(older, gpt, '06'),
    ],
  }
}

test('실제 원장: 24건 중 20건, 부산항 한 곳, 4건에서 6건', () => {
  const state = digest(real(), camper)
  assert.deepEqual([state.answered, state.total, state.camps.size], [24, 20, 1])
  assert.deepEqual([state.weekly.before.count, state.weekly.after.count, state.weekly.compared], [4, 6, 6])
  assert.deepEqual(state.changed.toSorted(), [gpt, 'serpapi/google-ai-overview'])
  assert.equal(state.target, state.changed[0])
  const text = arrived(real())
  assert.match(text, /후보가 나온 답변 24건 중 20건 · 확인된 캠핑장 부산항 힐링야영장 한 곳/)
  assert.match(text, /지난주 4건 → 이번 주 6건 \/ 매주 6건 · 12\.20 → 12\.27 주 · 장소 그대로/)
})

test('요약은 원장을 따라 바뀌고 고정 숫자를 쓰지 않는다', () => {
  const data = fixture()
  assert.match(arrived(data), /답변 5건 중 3건 .* 부산항 한 곳/)
  assert.match(arrived(data), /지난주 1건 → 이번 주 2건 \/ 매주 2건/)
  const tent = profile('tent', '8')
  assert.match(arrived(data, tent), /&lt;삼락&gt; 두 곳/)
  assert.match(arrived(data, tent), /장소 2곳 → 1곳/)
  data.answers[1].places = data.answers[1].places.slice(0, 1)
  assert.match(arrived(data), /답변 5건 중 2건/)
  assert.match(arrived(data), /지난주 1건 → 이번 주 1건/)
  assert.equal(digest(data, camper).target, 'card')
})

test('제한된 조건과 다견도 같은 계산으로 요약한다', () => {
  for (const who of [profile('camper', '15'), profile('camper', '5', '5', '5')]) {
    const text = arrived(real(), who)
    assert.match(text, /24건 중 0건 · 확인된 캠핑장 없음/)
    assert.match(text, /지난주 0건 → 이번 주 0건/)
    assert.doesNotMatch(text, /NOL|그대로/)
  }
  assert.match(arrived(real(), profile('camper', '11', '11')), /24건 중 20건/)
})

test('비교할 쌍이 없거나 일부가 빠지면 증감을 부풀리지 않는다', () => {
  const partial = fixture()
  Object.assign(partial.answers[3], { status: 'empty', places: [] })
  assert.match(arrived(partial), /지난주 1건 → 이번 주 1건 \/ 매주 비교한 1건, 제외 1쌍/)
  const none = fixture()
  none.weeks = [now, older]
  for (const text of [arrived(none), returned(none)]) {
    assert.match(text, /비교할 수 있는 답변이 없어요/)
    assert.doesNotMatch(text, /지난주 \d|그대로|달라진 AI/)
  }
})

test('갱신 대기나 실패면 저장된 주를 이번 주라고 하지 않는다', () => {
  for (const [state, label] of [
    ['pending', '측정 대기'],
    ['failed', '갱신 실패'],
  ]) {
    const data = { ...fixture(), refresh: { state, attempted: '2026-12-28T00:00:00Z' } }
    const moved = structuredClone(data)
    for (const answer of moved.answers)
      if (answer.week === now) answer.places = answer.places.filter((place) => place.id !== 'id-01')
    for (const text of [returned(moved), plain(weeklyCard(moved, personal(moved, camper).rows))]) {
      assert.match(text, /후보 시설 1곳 → 0곳 · 12\.27 주 없음/)
      assert.doesNotMatch(text, /이번 주|지난주/)
    }
    for (const text of [arrived(data), returned(data)]) {
      assert.match(text, new RegExp(label + ' · 저장된 자료 기준'))
      assert.match(text, /12\.20 주 1건 → 12\.27 주 2건/)
      assert.doesNotMatch(text, /이번 주 \d/)
    }
  }
})

test('재방문 요약은 달라진 AI와 같은 장소를 밝히고 오래된 주에서도 최신 두 주를 쓴다', () => {
  const text = returned(fixture())
  assert.match(text, /지난주와 비교 12\.20 → 12\.27 주/)
  assert.match(text, /후보 한 곳 그대로 · 부산항/)
  assert.match(text, /후보가 달라진 AI GPT/)
  assert.doesNotMatch(text, /별개로/)
  const old = returned(fixture(), camper, { week: older })
  assert.match(old, /지난주와 비교 12\.20 → 12\.27 주/)
  assert.match(old, /지금 보는 12\.13 주와 별개로/)
  assert.equal(newsCard(fixture(), camper, {}), '')
})

test('대안은 실제 답변의 후보만, 부산항을 빼고 한 번씩 고른다', () => {
  const data = real()
  for (const [who, expected] of [
    [camper, []],
    [profile('tent', '8'), ['06', '07']],
    [profile('tent', '8.1'), ['06']],
    [profile('tent', '10'), []],
    [profile('camper', '15'), []],
  ]) {
    assert.deepEqual(keys(data, who), expected, JSON.stringify(who))
    for (const { index, row, place, camp } of alternatives(personal(data, who).rows)) {
      assert.equal(row, data.answers[index])
      assert.equal(row.slug, busan)
      assert.ok(data.weeks.includes(row.week) && row.places.includes(place))
      assert.equal(place.id, camp.id)
    }
  }
})

test('가장 최근 답변을 고르고, 답변에서 사라지거나 다른 질문에만 있으면 뺀다', () => {
  const data = fixture()
  const tent = profile('tent', '8')
  const [spot] = alternatives(personal(data, tent).rows)
  assert.deepEqual([spot.row.week, spot.place.rank, spot.count], [last, 2, 2])
  for (const row of data.answers) if (row.places.some((p) => p.id === 'id-06')) row.slug = 'other-question'
  assert.deepEqual(keys(data, tent), [])
})

test('후보가 없으면 미확인과 제한을 나누고 확실한 다른 장비만 알린다', () => {
  const data = fixture()
  const text = plain(others(data, camper))
  assert.match(text, /확인된 대안이 없어요/)
  assert.match(text, /확인 필요 구덕/)
  assert.match(text, /미검증 1개 항목/)
  assert.match(text, /제한 2곳/)
  assert.doesNotMatch(text, /바꾸면/)
  const light = others(data, profile('camper', '8'))
  assert.match(plain(light), /텐트로 바꾸면 나오는 규정상 후보: &lt;삼락&gt;/)
  assert.doesNotMatch(light, /data-do="other:/)
  assert.match(plain(others(data, profile('camper', '15'))), /부산항도 이 조건에서는 제한돼요/)
})

test('예시에서는 이동과 조건 변경 버튼을 내지 않고 잔여석과 구분한다', () => {
  const data = fixture()
  const tent = profile('tent', '8')
  assert.match(others(data, tent), /data-do="other:id-06"/)
  assert.match(plain(others(data, tent)), /빈자리를 뜻하지 않아요/)
  assert.doesNotMatch(others(data, tent, '8'), /data-do=/)
  assert.doesNotMatch(others(data, profile('tent', '10'), '10'), /data-do=/)
})

test('비교 상대가 없는 7번, 제한된 7번, 빈 답변에도 요약이 한 번 들어간다', () => {
  const data = fixture()
  const place = (sample, row, pitch, who) => {
    const view = create(sample, { ...row, id: 'id-01' })
    return workspace(sample, view, who, pitch, true, '<i id="news"></i>')
  }
  const alone = { ...data, answers: [data.answers[0]] }
  const empty = { ...data, answers: [{ ...data.answers[0], places: [] }] }
  for (const [sample, pitch, who] of [
    [data, 7, camper],
    [data, 8, camper],
    [alone, 7, camper],
    [data, 7, profile('camper', '15')],
    [empty, null, camper],
  ])
    assert.equal(place(sample, sample.answers[0], pitch, who).split('<i id="news">').length, 2)
})
