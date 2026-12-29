import assert from 'node:assert/strict'
import { test } from 'node:test'
import raw from '../data/answers.json' with { type: 'json' }
import camps from '../data/camps.json' with { type: 'json' }
import { harborState, soldoutBody, soldoutCard } from '../src/availability.mjs'
import { busan } from '../src/evidence.mjs'

const profile = (gear, ...weights) => ({ weights, gear, height: '', length: '', vehicle: 'unknown' })
const camper = profile('camper', '11')
const real = () => structuredClone({ ...raw, camps })
const port = { scope: 'port', kg: null }
const seat = { scope: 'seat', kg: null }
const answersOf = (data) => data.answers.filter((row) => row.slug === busan && data.weeks.includes(row.week))
const counts = ({ lights }) =>
  ['kept', 'lost', 'blank'].map((kind) => lights.filter((light) => light === kind).length)
const lightsIn = (html) =>
  [...html.matchAll(/<i data-light="(kept|lost|blank)"><span><\/span><\/i>/g)].map((m) => m[1])
const punchesIn = (html) => [...html.matchAll(/class="punch-(kept|lost|blank)"/g)].map((m) => m[1])
const scoreIn = (html) =>
  [...html.match(/<div class="soldout-score">.*?<\/div>/s)[0].matchAll(/<b>(\d+)<i>/g)].map((m) =>
    Number(m[1]),
  )

test('실제 원장: 닫힌 항구는 후보 20건을 켜고, 열면 20건이 모두 꺼진다', () => {
  const closed = harborState(real(), camper)
  assert.deepEqual(counts(closed), [20, 0, 4])
  assert.equal(closed.kicker, '부산 AI 답변 24건 • 4주')
  assert.equal(closed.title, '후보가 있는 답변 20건')
  assert.equal(closed.action, '부산항 빼보기')
  assert.match(closed.note, /만석은 가정/)
  assert.match(closed.status, /비교를 닫았어요.*20건/)

  const open = harborState(real(), camper, port)
  assert.deepEqual(counts(open), [0, 20, 4])
  assert.equal(open.title, '부산항을 빼면 0건')
  assert.equal(open.action, '원래대로')
  assert.match(open.note, /모두 부산항뿐.*전체 답변 24건 중 13건은 직접 문의가 필요해요/)
  assert.match(open.status, /20건에서 0건/)
  assert.deepEqual(scoreIn(soldoutBody(real(), camper, port).html), [20, 0])
})

test('실제 원장: A7만 마감이면 20건이 그대로 켜져 있다', () => {
  const state = harborState(real(), camper, seat)
  assert.deepEqual(state.lights, harborState(real(), camper).lights)
  assert.equal(state.title, 'A7만 마감이면 20건 그대로')
  assert.match(state.note, /규정상 후보 자리가 6면 더/)
})

test('실제 원장: 텐트 8.1kg 예시는 23건에서 17건이고 개인 조건은 그대로다', () => {
  const data = real()
  const mine = { ...camper, names: ['콩이'] }
  const [beforeData, beforeMine] = structuredClone([data, mine])
  const state = harborState(data, mine, { scope: 'port', kg: '8.1' })
  assert.deepEqual(counts(state), [17, 6, 1])
  assert.equal(state.title, '부산항을 빼면 17건')
  assert.match(state.kicker, /^예시 텐트 8\.1kg • /)
  assert.match(state.note, /6건은 부산항이 유일한 후보/)
  assert.match(state.status, /^예시 .*23건에서 17건/)
  assert.deepEqual([data, mine], [beforeData, beforeMine])
  assert.equal(harborState(data, mine).title, '후보가 있는 답변 20건')
})

test('후보 없음, 추출 없음, 무응답은 서로 다르게 적고 불을 켜지 않는다', () => {
  const none = real()
  const { id, name } = camps.find(({ key }) => key === '01')
  for (const row of answersOf(none)) Object.assign(row, { status: 'ok', places: [{ id, name, rank: 1 }] })
  const unextracted = real()
  for (const row of answersOf(unextracted)) Object.assign(row, { status: 'ok', places: [] })
  const silent = real()
  for (const row of answersOf(silent)) Object.assign(row, { status: 'empty', places: [] })
  for (const [data, who, title] of [
    [none, profile('tent', ''), '확인된 후보가 없어요'],
    [unextracted, camper, '추출된 장소가 없어요'],
    [silent, camper, '아직 답변이 없어요'],
  ])
    for (const selected of [null, port, seat]) {
      const state = harborState(data, who, selected)
      assert.equal(state.title, title)
      assert.deepEqual(counts(state), [0, 0, 24], title)
      assert.notEqual(state.action, '부산항 빼보기')
    }
  assert.match(harborState(unextracted, camper).note, /보류.*추출 장소 없음 24건/)
  assert.match(harborState(silent, camper).note, /보류.*답변 없음 24건/)
  for (const data of [unextracted, silent])
    assert.doesNotMatch(harborState(data, camper, port).status, /0건에서 0건/)
  assert.deepEqual(harborState({ ...real(), answers: [] }, camper).lights, [])
})

test('일부만 무응답·미추출이면 측정 수와 답변 수를 나눈다', () => {
  const data = real()
  const [first, second] = answersOf(data)
  Object.assign(first, { status: 'empty', places: [] })
  second.places = []
  for (const selected of [null, port]) {
    const { kicker, note, lights } = harborState(data, camper, selected)
    assert.equal(kicker, '부산 AI 측정 24건 중 답변 23건 • 4주')
    assert.match(note, /답변 없음 1건, 추출 장소 없음 1건/)
    assert.equal(lights.length, 24)
  }
})

test('카드를 다시 조합해도 불빛, 구멍 표시, 점수, 상태 안내가 같은 판정이다', () => {
  const data = real()
  for (const who of [camper, profile('tent', '8'), profile('camper', '15')])
    for (const scope of ['port', 'seat'])
      for (const kg of [null, '8', '8.1', '10']) {
        const selected = { scope, kg, key: 'x' }
        const state = harborState(data, who, selected)
        const body = soldoutBody(data, who, selected)
        const card = soldoutCard(data, who, selected)
        const [kept, lost] = counts(state)
        assert.deepEqual(lightsIn(card), state.lights)
        assert.deepEqual(punchesIn(body.html), state.lights)
        assert.deepEqual(scoreIn(body.html), [kept + lost, kept])
        assert.equal(body.status, state.status)
        for (const key of ['kicker', 'title', 'note', 'action'])
          assert.ok(card.includes(`>${state[key]}</`), key)
      }
  assert.deepEqual(lightsIn(soldoutCard(data, camper)), harborState(data, camper).lights)
})

test('항구 마크업은 summary 안의 span이고 불빛만 보조기술에서 숨긴다', () => {
  const summary = soldoutCard(real(), camper).match(/<summary id="soldout-title">.*?<\/summary>/s)[0]
  assert.match(summary, /부산항이 만석이라면\?/)
  assert.match(summary, /class="soldout-peek"/)
  assert.match(summary, /<span class="harbor"><span class="harbor-kicker">/)
  assert.match(summary, /<span class="harbor-grid" aria-hidden="true"><i data-light/)
  assert.equal(summary.split('aria-hidden="true"><i data-light').length, 2)
  assert.doesNotMatch(summary, /<button|<a |<div|<p[ >]/)
  assert.match(summary, /<\/span> <strong class="harbor-title">[^<]+<\/strong> <span/)
  assert.equal(lightsIn(summary).length, 24)
})

test('원래 후보가 없는 답변은 남은 후보의 분모에 포함하지 않는다', () => {
  const data = real()
  const { id, name } = camps.find(({ key }) => key === '06')
  const who = profile('tent', '8.1')
  const before = harborState(data, who, port)
  const answers = answersOf(data)
  // 주별 원장 순서에 의존하지 않도록 부산항이 있는 답변 전부에 삼락을 추가한다.
  const busanId = camps.find(({ key }) => key === '01').id
  for (const { places } of answers)
    if (places.some((c) => c.id === busanId) && !places.some((c) => c.id === id))
      places.push({ id, name, rank: places.length + 1 })
  const changed = harborState(data, who, port)
  assert.deepEqual(counts(before), [17, 6, 1])
  assert.deepEqual(counts(changed), [23, 0, 1])
  assert.match(changed.note, /후보가 있던 23건/)
  assert.doesNotMatch(changed.note, /모든 답변에/)
})

test('자료가 없을 때는 0건 대 0건 도표를 그리지 않는다', () => {
  for (const status of ['ok', 'empty']) {
    const data = real()
    for (const row of answersOf(data)) Object.assign(row, { status, places: [] })
    const { html } = soldoutBody(data, camper, port)
    assert.match(html, /punch-empty/)
    assert.doesNotMatch(html, /class="soldout-score"/)
  }
})
