import test from 'node:test'
import assert from 'node:assert/strict'
import { busan, summarize, comparisonPair, position } from '../src/evidence.mjs'
import { initial, create, workspace, gpt } from '../src/view.mjs'
import { notebook } from '../src/notebook.mjs'
import camps from '../data/camps.json' with { type: 'json' }
import raw from '../data/answers.json' with { type: 'json' }
const data = { ...raw, camps }
const homeRow = data.answers.find((r) => r.model === gpt && r.week === '2026-12-27' && r.slug === busan)
const port = camps.find((c) => c.name === '부산항 힐링야영장')
const arrive = (sample, row, pitch = 7, profile = initial()) =>
  workspace(sample, create(sample, { ...row, id: port.id }), profile, pitch)

test('부산 일반 질문만 집계하고 동일 서비스의 이전 주와 같은 주 첫 순번 사례를 대조한다', () => {
  const story = summarize(data)
  assert.deepEqual([story.bus.length, story.firstBlocked.length, story.next.length], [24, 17, 13])
  assert.equal(story.rows.filter((e) => e.rank === 1).length, 7)
  assert.equal(story.rows.filter((e) => e.state === 'absent').length, 4)
  const { current, other, peer } = comparisonPair(story, data.weeks, homeRow)
  assert.equal(current.first.name, '영도마리노 오토캠핑장')
  assert.equal(current.rank, 2)
  assert.equal(other.row.week, '2026-12-20')
  assert.equal(other.row.model, gpt)
  assert.equal(position(other), '목록에 없음')
  assert.equal(peer.row.model, 'serpapi/naver-ai-overview')
  assert.equal(peer.row.week, homeRow.week)
  assert.equal(position(peer), '1번째')
})

test('첫 순번 공백과 미검토 시설은 금지가 아니다. 추출 순번 4를 보존한다', () => {
  const r = {
    ...homeRow,
    places: [
      { ...homeRow.places[0], rank: 2 },
      { ...homeRow.places[1], rank: 4 },
    ],
  }
  const unknown = {
    ...r,
    week: data.weeks[1],
    places: [{ ...homeRow.places.at(-1), id: 'unreviewed-place', name: '<x&>', rank: 1 }, r.places[1]],
  }
  const sample = { ...data, answers: [r, unknown] }
  const story = summarize(sample)
  assert.equal(story.firstBlocked.length, 0)
  assert.equal(story.rows[1].facility, undefined)
  assert.equal(story.rows[0].first, undefined)
  assert.equal(story.rows[0].rank, 4)
  for (const row of sample.answers) {
    const body = arrive(sample, row)
    assert.match(body, /부산항 4번째/)
    assert.doesNotMatch(body, /첫 번째 캠핑장엔 미자가 못 가요/)
  }
  assert.match(arrive(sample, unknown), /&lt;x&amp;&gt;<\/b><span class="rule">.*수칙 확인/)
})

test('미응답, 장소 미추출, 부산항 없는 목록, 측정되지 않은 서비스는 따로 표시한다', () => {
  const sample = {
    ...data,
    answers: [
      homeRow,
      { ...homeRow, week: data.weeks[1], status: 'empty', places: [] },
      { ...homeRow, week: data.weeks[2], places: [] },
      { ...homeRow, week: data.weeks[3], model: 'service <other>', places: [homeRow.places[0]] },
    ],
  }
  const story = summarize(sample)
  assert.deepEqual(story.rows.map(position), ['2번째', '답변 없음', '추출 장소 없음', '목록에 없음'])
  assert.deepEqual([story.bus.length, story.firstBlocked.length, story.next.length], [3, 2, 1])
  const html = notebook(sample, story, comparisonPair(story, sample.weeks, homeRow))
  for (const word of ['무응답', '미추출', '측정 기록 없음', 'service &lt;other&gt;', '목록에 없음'])
    assert.ok(html.includes(word))
  assert.doesNotMatch(html, /service <other>/)
})

test('전주 서비스 교체 시 다른 주의 같은 서비스 혹은 같은 주의 실제 답변으로만 비교한다', () => {
  const r = { ...homeRow, week: raw.weeks[1] }
  const sample = { ...data, answers: [homeRow, r] }
  const pair = comparisonPair(summarize(sample), raw.weeks, r)
  assert.equal(pair.other.row, homeRow)
  assert.match(arrive(sample, r), /한 주 뒤에도/)
  const service = { ...homeRow, model: 'service <other>' }
  sample.answers = [homeRow, service]
  assert.match(arrive(sample, homeRow), /같은 주 service &lt;other&gt;/)
  assert.equal(comparisonPair(summarize(sample), raw.weeks, homeRow).peer, undefined)
})

test('7번 동반 후보일 때만 발견을 붙이고 부산항이 첫 번째인 답변은 자리 차이로 설명한다', () => {
  const row = data.answers.find(
    (r) => r.slug === busan && r.week === homeRow.week && r.model === 'serpapi/naver-ai-overview',
  )
  const html = arrive(data, row)
  assert.match(html, /첫 번째로 나와도, 자리마다 달라요/)
  assert.doesNotMatch(html, /첫 번째 캠핑장엔 미자가 못 가요/)
  assert.match(html, /캠핑카와 미자/)
  assert.match(arrive(data, homeRow), /id="reveal"/)
  for (const [n, profile] of [
    [8, {}],
    [1, {}],
    [7, { weights: ['15'] }],
    [7, { gear: 'tent' }],
    [7, { vehicle: 'caravan' }],
    [7, { weights: ['11', '7'] }],
  ]) {
    assert.doesNotMatch(arrive(data, homeRow, n, { ...initial(), ...profile }), /id="reveal"/)
  }
})

test('방법론 버전이 바뀐 기간만 비교의 한계를 표시한다', () => {
  const note = (methods) => {
    const sample = {
      ...data,
      answers: methods.map((method, i) => ({ ...homeRow, week: raw.weeks[i], method })),
    }
    return notebook(sample, summarize(sample))
  }
  assert.match(note(['7.3', '7.2', '7.2', '7.2']), /순서가 바뀐 이유까지 알 수 없어요/)
  assert.doesNotMatch(note(['7.3', '7.3', '7.3', '7.3']), /버전이 바뀌었어요/)
})
