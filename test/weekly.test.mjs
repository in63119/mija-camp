import assert from 'node:assert/strict'
import { test } from 'node:test'
import { busan } from '../src/evidence.mjs'
import { personal } from '../src/personal.mjs'
import { exampleProfile, personalBody } from '../src/personal-view.mjs'
import { compareWeeks, weeklyCard } from '../src/weekly.mjs'

// 모두 가상 데이터다. 실제 측정값을 검증하지 않는다.
const [now, last, older] = ['2026-12-27', '2026-12-20', '2026-12-13']
const models = [
  'anthropic/claude-haiku-5.5',
  'google/gemini-3.5-flash-lite',
  'openai/gpt-6-luna',
  'serpapi/google-ai-overview',
  'serpapi/naver-ai-mode',
  'serpapi/naver-ai-overview',
]
const mine = { weights: ['11'], gear: 'camper', height: '', length: '', vehicle: 'unknown' }
const camp = (key, name) => ({
  id: 'id-' + key,
  key,
  name,
  slug: busan,
  label: '부산',
  kind: '조건부',
  checked: '2026-12-28',
  links: [['공식 수칙', 'https://example.com/' + key]],
})
const place = (key, rank) => ({ id: 'id-' + key, name: '원문 ' + key, rank })

function fixture() {
  const week = (date, lists) =>
    lists.map((places, i) => ({ slug: busan, week: date, model: models[i], method: '7.3', status: 'ok', places }))
  return {
    weeks: [now, last, older],
    camps: [camp('01', '부산항'), camp('02', '금지 캠핑장'), camp('06', '삼락'), camp('07', '화명')],
    answers: [
      ...week(now, [
        [place('06', 1), place('01', 2)],
        [place('06', 1), place('01', 3), place('x', 4)],
        [place('01', 1)],
        [place('01', 1)],
        [place('01', 1)],
        [place('01', 1)],
      ]),
      ...week(last, [
        [place('01', 1)],
        [place('06', 1), place('01', 2), place('02', 3)],
        [place('01', 1)],
        [place('01', 1)],
        [place('06', 1)],
        [place('07', 1)],
      ]),
      ...week(older, [[place('01', 1)]]),
    ],
  }
}
const row = (data, week, model) => data.answers.find((r) => r.week === week && r.model === model)
const compare = (data, profile = mine) => compareWeeks(data, personal(data, profile).rows)
const counts = ({ before, after }) => [before.count, after.count]
const plain = (html) =>
  html
    .replace(/<svg.*?<\/svg>/gs, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
const body = (data, state = {}) => personalBody(data, mine, { index: 0, example: null, ...state }).html

test('11kg 캠핑카는 부산항 한 곳으로 4건에서 6건이 된다', () => {
  const data = fixture()
  const result = compare(data)
  assert.deepEqual(counts(result), [4, 6])
  assert.deepEqual([...result.before.camps.values()], ['부산항'])
  assert.deepEqual([...result.after.camps.values()], ['부산항'])
  assert.equal(result.excluded, 0)
  const text = plain(body(data))
  assert.match(text, /지난주와 비교 12\.20 → 12\.27 주/)
  assert.match(text, /후보가 있는 답변 4건 → 6건/)
  assert.match(text, /후보 한 곳 그대로 · 부산항/)
})

test('체중 예시는 같은 조건을 두 주에 적용하고 취소하면 처음 결과로 돌아온다', () => {
  const data = fixture()
  for (const [kg, expected] of [
    ['8', [6, 6]],
    ['8.1', [5, 6]],
    ['10', [4, 6]],
  ]) {
    assert.deepEqual(counts(compare(data, exampleProfile(mine, kg))), expected)
    assert.ok(plain(body(data, { example: kg })).includes(`답변 ${expected[0]}건 → ${expected[1]}건`))
  }
  assert.match(plain(body(data)), /답변 4건 → 6건/)
})

test('카드는 접힌 채 요약과 현재 답변 사이에 놓인다', () => {
  const html = body(fixture())
  const at = ['class="personal-summary"', 'class="weekly"', 'class="personal-now"'].map((s) => html.indexOf(s))
  assert.ok(at[0] >= 0 && at[0] < at[1] && at[1] < at[2])
  assert.match(html, /<\/details>\s*<p class="personal-now">/)
  assert.match(html, /<\/p>\s*<div class="personal-records">/)
  assert.doesNotMatch(html, /<details[^>]* open/)
})

test('시설 ID별 신규, 빠짐, 순번 변동, 유지를 구분하고 미검증을 제한으로 쓰지 않는다', () => {
  const data = fixture()
  const pair = compare(data).pairs.find((p) => p.model === models[1])
  assert.deepEqual(
    pair.changes.map(({ item, kind, from, to }) => [item.place.id, kind, from, to]),
    [
      ['id-06', 'same', 1, 1],
      ['id-01', 'moved', 2, 3],
      ['id-x', 'new', undefined, 4],
      ['id-02', 'gone', 3, undefined],
    ],
  )
  const text = plain(weeklyCard(data, personal(data, mine).rows))
  assert.match(text, /원문 x 미검증 신규 등장 · 4번째/)
  assert.match(text, /금지 캠핑장 제한 빠짐 · 지난주 3번째/)
  const tent = plain(weeklyCard(data, personal(data, { ...mine, weights: ['8', '8'], gear: 'tent' }).rows))
  assert.match(tent, /삼락 확인 필요 유지 · 1번째/)
})

test('비교할 수 없는 쌍은 양쪽 주의 집계에서 모두 빠진다', () => {
  const cases = {
    무응답: (data) => Object.assign(row(data, last, models[0]), { status: 'empty', places: [] }),
    미추출: (data) => (row(data, now, models[0]).places = []),
    '지난주 없음': (data) => data.answers.splice(data.answers.indexOf(row(data, last, models[0])), 1),
    '다른 질문': (data) => (row(data, last, models[0]).slug = 'other-question'),
    '다른 지역 ID': (data) => {
      row(data, last, models[0]).regionId = 'a'
      row(data, now, models[0]).regionId = 'b'
    },
    '주버전 차이': (data) => (row(data, last, models[0]).method = '6.9'),
  }
  for (const [name, change] of Object.entries(cases)) {
    const data = fixture()
    change(data)
    const result = compare(data)
    assert.deepEqual([result.compared, result.excluded], [5, 1], name)
    assert.deepEqual(counts(result), [3, 5], name)
    assert.match(plain(body(data)), /제외 1쌍/, name)
  }
})

test('모델 ID가 바뀌면 서로 짝짓지 않는다', () => {
  const data = fixture()
  row(data, now, models[0]).model = 'anthropic/new-model'
  const result = compare(data)
  assert.deepEqual([result.compared, result.excluded], [5, 2])
  assert.deepEqual(counts(result), [3, 5])
})

test('바로 전 주가 없으면 더 오래된 주와 비교하지 않는다', () => {
  const data = fixture()
  data.weeks = [now, older]
  const result = compare(data)
  assert.deepEqual([result.compared, result.excluded], [0, 6])
  assert.match(plain(body(data)), /비교할 수 있는 답변이 없어요/)
})

test('부버전 차이는 비교하면서 알리고, 버전 기록이 없으면 그 사실을 알린다', () => {
  const data = fixture()
  for (const r of data.answers) if (r.week === last) r.method = '7.2'
  assert.equal(compare(data).excluded, 0)
  assert.match(plain(body(data)), /측정 방법론 7\.2 → 7\.3/)
  // 서비스를 펼치지 않아도 보이는 공통 상세에도 있다.
  const [common] = body(data).split('class="weekly-model')
  assert.match(plain(common), /측정 방법론 7\.2 → 7\.3 · 서비스 6개/)
  for (const r of data.answers) delete r.method
  assert.equal(compare(data).excluded, 0)
  assert.match(plain(body(data)), /버전 기록이 없어/)
})

test('접힌 서비스도 후보 변동을 요약하고 근거 버튼은 장소 목록보다 앞선다', () => {
  const data = fixture()
  const html = weeklyCard(data, personal(data, mine).rows)
  assert.match(plain(html), /후보가 달라진 서비스 2개 네이버 AI탭, 네이버 AI 브리핑/)
  const cards = html.split('<details class="weekly-model').slice(1)
  const summary = (i) => plain(cards[i].split('</summary>')[0])
  assert.match(summary(0), /후보 순번 변동 부산항 지난주 1번째 → 이번 주 2번째/)
  assert.match(summary(4), /후보 달라짐 부산항 지난주 추출 목록에 없음 → 이번 주 1번째/)
  assert.doesNotMatch(summary(2), /달라짐|변동/)
  for (const card of cards) assert.ok(card.indexOf('class="weekly-proof"') < card.indexOf('<ul>'))
  // 후보인 부산항이 순번이 앞선 제한 장소보다 먼저 나온다.
  assert.match(cards[1].split('<ul>')[1], /^<li class="is-pass"><b>부산항</)
})

test('갱신 실패는 접힌 카드에도 보인다', () => {
  const data = { ...fixture(), refresh: { state: 'failed', attempted: '2026-12-28T00:00:00Z' } }
  const [summary] = weeklyCard(data, personal(data, mine).rows).split('</summary>')
  assert.match(plain(summary), /갱신 실패/)
})

test('조건이 바뀌어도 펼친 항목을 유지한다', () => {
  const html = body(fixture(), { example: '8', weekly: ['card', models[1]] })
  const opened = [...html.matchAll(/data-weekly="([^"]+)" open/g)].map((m) => m[1])
  assert.deepEqual(opened, ['card', models[1]])
})

test('근거 버튼은 정확한 답변을 가리키고, 그 답변에서만 복귀 버튼을 보인다', () => {
  const data = fixture()
  const html = body(data)
  const found = [...html.matchAll(/data-do="weekly:(\d+)"/g)].map((m) => Number(m[1]))
  const expected = models.flatMap((m) => [last, now].map((w) => data.answers.indexOf(row(data, w, m))))
  assert.deepEqual(found, expected)
  assert.doesNotMatch(html, /data-do="weekly-back"/)
  const index = expected[2]
  const selected = body(data, { index, from: index })
  assert.match(selected, /data-do="weekly-back"/)
  assert.match(selected, /id="personal-answer-title" tabindex="-1">Gemini · 12\.20 주</)
  assert.doesNotMatch(body(data, { index: 0, from: index }), /data-do="weekly-back"/)
  // 표의 기존 action은 답변마다 하나뿐이다.
  assert.equal(html.split(`data-do="answer:${index}"`).length, 2)
})
