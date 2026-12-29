import assert from 'node:assert/strict'
import { test } from 'node:test'
import raw from '../data/answers.json' with { type: 'json' }
import camps from '../data/camps.json' with { type: 'json' }
import { availability, firstShifts, soldoutBody, soldoutCard, withoutPort } from '../src/availability.mjs'
import { busan } from '../src/evidence.mjs'
import { parseSnapshot, pinsOf } from '../src/live-feed.mjs'
import { personal } from '../src/personal.mjs'
import { create, homeRoute, nav, workspace } from '../src/view.mjs'

const profile = (gear, ...weights) => ({ weights, gear, height: '', length: '', vehicle: 'unknown' })
const camper = profile('camper', '11')
const tent = (kg) => profile('tent', kg)
const real = () => structuredClone({ ...raw, camps })
const plain = (html) =>
  html
    .replace(/<svg.*?<\/svg>/gs, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
const keys = (spots) => spots.map(({ camp }) => camp.key).sort()

const [now, last] = ['2026-12-27', '2026-12-20']
const [claude, gpt] = ['anthropic/claude-haiku-5.5', 'openai/gpt-6-luna']
// ids의 순서가 순번이다. 'x'로 시작하면 원장에 없는 장소다.
function fixture(...answers) {
  const camp = (key, name) => ({
    id: 'id-' + key,
    key,
    name,
    slug: busan,
    label: '부산',
    kind: '조건부',
    checked: '2026-12-28',
    links: ['수칙', '배치도', '예약'].map((label) => [label, `https://example.com/${key}/${label}`]),
  })
  return {
    weeks: [now, last],
    camps: [camp('01', '부산항'), camp('02', '영도'), camp('06', '<삼락>'), camp('07', '화명'), camp('28', '구덕')],
    answers: answers.map(([week, model, ...ids]) => ({
      slug: busan,
      week,
      model,
      method: '7.3',
      status: 'ok',
      places: ids.map((key, i) => ({ id: 'id-' + key, name: '원문 ' + key, rank: i + 1 })),
    })),
  }
}

test('실제 원장: 11kg 캠핑카는 첫 장소 7건, 전체 20건, 후보 1곳이고 부산항을 빼면 0건', () => {
  const state = availability(real(), camper)
  assert.deepEqual([state.answered, state.first, state.total, state.unique], [24, 7, 20, 1])
  assert.deepEqual([state.after, state.tally.check, state.spots.length], [0, 13, 0])
  assert.deepEqual(state.seats, [1, 2, 3, 4, 5, 6])
  assert.equal(
    Object.values(state.tally).reduce((sum, n) => sum + n, 0),
    state.rows.length,
  )
})

test('실제 원장: 텐트 체중 경계마다 전후 답변 수와 남은 시설이 다르다', () => {
  for (const [kg, before, after, spots] of [
    ['8', 24, 19, ['06', '07']],
    ['8.1', 23, 17, ['06']],
    ['9.9', 23, 17, ['06']],
    ['10', 20, 0, []],
  ]) {
    const state = availability(real(), tent(kg))
    assert.deepEqual([state.total, state.after], [before, after], kg)
    assert.deepEqual(keys(state.spots), spots, kg)
    assert.deepEqual(state.seats, [1, 2, 3, 4, 5, 6, 17, 18], kg)
  }
})

test('실제 원장: 부산항만 빠지고 나머지 ID와 추출 순번은 그대로다', () => {
  const data = real()
  const port = camps.find(({ key }) => key === '01').id
  const { rows } = personal(data, tent('8'))
  withoutPort(rows).forEach((entry, i) => {
    assert.equal(entry.row, data.answers[entry.index])
    assert.deepEqual(
      entry.items,
      rows[i].items.filter(({ place }) => place.id !== port),
    )
    for (const { place } of entry.items) assert.ok(entry.row.places.includes(place))
  })
})

test('실제 원장: 구글 AI 개요 12.27 주의 첫 후보는 화명 3번째에서 삼락 5번째로 바뀐다', () => {
  const shift = firstShifts(real(), tent('8'), tent('8.1')).find(
    ({ row }) => row.model === 'serpapi/google-ai-overview',
  )
  assert.equal(shift.row.week, now)
  assert.deepEqual([shift.from.camp.key, shift.from.place.rank], ['07', 3])
  assert.deepEqual([shift.to.camp.key, shift.to.place.rank], ['06', 5])
})

test('후보·미확인·제한만·부산항뿐·무응답을 따로 센다', () => {
  const data = fixture(
    [now, claude, '01', '06'],
    [now, gpt, '02', '01', '28'],
    [last, claude, '01', '02'],
    [last, gpt, '01'],
    [now, 'other', '01', 'x1'],
    [now, 'silent'],
  )
  Object.assign(data.answers[5], { status: 'empty' })
  const state = availability(data, tent('9'))
  assert.deepEqual(state.tally, { pass: 1, check: 2, block: 1, only: 1, unextracted: 0, silent: 1 })
  assert.deepEqual([state.total, state.after, state.answered], [5, 1, 5])
  assert.equal(state.spots[0].place.rank, 2)
  // 수칙을 대조한 곳이 미검증보다 먼저다.
  assert.deepEqual(
    state.pending.map(({ place }) => place.id),
    ['id-28', 'id-x1'],
  )
})

test('실제 원장: 측정 24건에서 무응답 1건과 추출 없음 1건을 나누고 답변은 23건으로 센다', () => {
  const data = real()
  const [silent, unextracted] = personal(data, camper).rows
  Object.assign(silent.row, { status: 'empty', places: [] })
  unextracted.row.places = []
  const state = availability(data, camper)
  assert.deepEqual([state.rows.length, state.answered], [24, 23])
  assert.deepEqual([state.tally.silent, state.tally.unextracted], [1, 1])
  assert.equal(
    Object.values(state.tally).reduce((sum, n) => sum + n, 0),
    24,
  )
  const card = plain(soldoutCard(data, camper))
  assert.match(card, /부산 측정 24건 중 답변 23건을 우리 개 조건으로/)
  assert.match(card, /추출된 장소 없음 1건/)
  assert.match(card, /답변 없음 1건/)
  const route = personal(data, camper).rows.find(({ items }) => items.some(({ camp }) => camp?.key === '01')).row
  const view = create(data, { ...route, id: camps[0].id })
  assert.match(plain(workspace(data, view, camper, 7)), /부산 답변 23건, 우리 개라면/)
})

test('실제 원장: 수칙을 대조하지 않은 이름은 시설이 아니라 추출 항목으로 센다', () => {
  const html = plain(soldoutBody(real(), camper).html)
  assert.match(html, /수칙을 확인하지 못한 추출 항목 15개/)
  assert.doesNotMatch(html, /미검증 \d+곳/)
  // plain은 태그를 공백으로 바꾸므로 붙어 보이는지는 원래 HTML로 본다.
  assert.match(soldoutBody(real(), camper).html, /추출 항목 15개<\/b> \S/)
})

test('실제 원장: 장소 ID가 대문자로 와도 후보 답변 20건을 지킨다', () => {
  const upper = structuredClone(raw)
  for (const { places } of upper.answers) for (const place of places) place.id = place.id.toUpperCase()
  const parsed = parseSnapshot(upper, pinsOf(raw.answers))
  assert.deepEqual(parsed, parseSnapshot(raw, pinsOf(raw.answers)))
  assert.equal(availability({ ...parsed, camps }, camper).total, 20)
})

test('만석 가정의 전후 답변 수가 읽기 요약보다 먼저 나온다', () => {
  const html = plain(soldoutCard(real(), camper))
  const [title, peek, flow] = ['부산항이 만석이라면?', '20건 → 0건', '첫 장소만 7 건'].map((s) => html.indexOf(s))
  assert.ok(title >= 0 && title < peek && peek < flow, [title, peek, flow].join())
})

test('중복 장소는 앞선 순번으로 한 번만 세고, 이름이 같아도 ID가 다르면 빼지 않는다', () => {
  const data = fixture([now, gpt, '06', '01', 'x1'])
  const [row] = data.answers
  row.places.push({ ...row.places[0], rank: 9 }, { ...row.places[1], rank: 10 })
  row.places[2].name = '부산항'
  const state = availability(data, tent('8'))
  assert.deepEqual(
    state.rows[0].items.map(({ place }) => [place.id, place.rank]),
    [
      ['id-06', 1],
      ['id-x1', 3],
    ],
  )
  assert.deepEqual([state.spots.length, state.spots[0].count], [1, 1])
})

test('답변이나 체중이 비어도 후보를 만들지 않는다', () => {
  const none = availability(fixture(), camper)
  assert.deepEqual([none.total, none.after, none.rows.length, none.spots.length], [0, 0, 0, 0])
  assert.deepEqual(firstShifts(fixture(), tent('8'), tent('8.1')), [])
  assert.match(plain(soldoutCard(fixture(), camper)), /0건 → 0건/)
  for (const weights of [[], ['']]) {
    const state = availability(fixture([now, gpt, '01', '06']), { ...tent('8'), weights })
    assert.deepEqual([state.total, state.after, state.seats.length], [0, 0, 0])
  }
})

test('A7만 마감이면 답변 수를 지키고 다른 자리와 NOL을 보여 준다', () => {
  const { html, status } = soldoutBody(real(), camper, { scope: 'seat' })
  assert.match(plain(html), /다른 후보 자리 6면 1~6번/)
  assert.ok(html.includes(camps[0].links[2][1]))
  assert.match(status, /A7만 마감이라면 후보가 있는 답변 20건에서 20건/)
  const blocked = soldoutBody(real(), profile('camper', '15'), { scope: 'seat' }).html
  assert.match(plain(blocked), /다른 후보 자리가 없어요/)
  assert.ok(!blocked.includes(camps[0].links[2][1]))
})

test('부산항 전체 제외: 0건이면 미확인을 밝히고 울산 확인으로 잇는다', () => {
  const { html, status } = soldoutBody(real(), camper)
  assert.match(status, /20건에서 0건/)
  assert.match(plain(html), /미확인 포함 13건/)
  assert.match(html, /data-do="soldout-ulsan"/)
  assert.match(plain(html), /실제 마감 여부나 빈자리는 조회하지 않았어요/)
  assert.doesNotMatch(html, /data-do="soldout-go:/)
})

test('예시는 프로필을 바꾸지 않고 이동 버튼도 내지 않는다', () => {
  const data = real()
  const mine = { ...tent('8'), names: ['콩이'] }
  const before = structuredClone(mine)
  assert.equal(soldoutBody(data, mine).html.match(/data-do="soldout-go:/g).length, 2)
  for (const kg of ['8', '8.1', '10'])
    for (const scope of ['seat', 'port']) {
      const { html, status } = soldoutBody(data, mine, { scope, kg })
      assert.doesNotMatch(html, /data-do="(?:soldout-go|soldout-ulsan|directory)/)
      assert.match(html, /data-do="soldout-mine"/)
      assert.ok(status.startsWith('예시') && !html.includes('콩이'))
    }
  assert.deepEqual(mine, before)
  assert.match(plain(soldoutBody(data, camper, { kg: '8.1' }).html), /8kg 3번째 화명오토캠핑장 8\.1kg 5번째 삼락오토캠핑장/)
})

test('시설 이름을 이스케이프하고 임시 상태가 있을 때만 펼친다', () => {
  const data = fixture([now, gpt, '01', '06'])
  assert.match(soldoutBody(data, tent('8')).html, /&lt;삼락&gt;/)
  assert.doesNotMatch(soldoutBody(data, tent('8')).html, /<삼락>/)
  assert.doesNotMatch(soldoutCard(data, tent('8')), /<details[^>]* open/)
  assert.match(soldoutCard(data, tent('8'), { scope: 'port', kg: null }), /<details[^>]* open/)
})

test('첫 화면은 목적과 개인화 진입을 보이고 만석 비교는 7번에만 붙는다', () => {
  const data = real()
  const row = data.answers.find((r) => r.slug === busan && r.places.some(({ id }) => id === camps[0].id))
  const view = create(data, { ...row, id: camps[0].id })
  const eight = workspace(data, view, camper, 8, true, '', '', false, '<i id="after"></i>')
  assert.match(plain(eight), /우리 개와 함께 갈 캠핑 자리를 찾아요/)
  assert.doesNotMatch(eight, /id="after"/)
  // 저장한 조건으로 돌아와도 부산항 8번이면 목적과 출처가 남는다.
  for (const who of [camper, tent('8'), tent('15'), profile('camper', '15')]) {
    const landing = workspace(data, view, who, 8)
    assert.match(plain(landing), /우리 개와 함께 갈 캠핑 자리를 찾아요/)
    assert.match(landing, /class="scene-source"[^>]*>출처 GenRank\.com</)
  }
  for (const who of [camper, tent('8')])
    assert.match(workspace(data, view, who, 7, true, '', '', false, '<i id="after"></i>'), /id="after"/)
  // 만석 비교는 요약 바로 다음이다.
  for (const who of [camper, tent('8'), profile('camper', '15')])
    assert.match(
      workspace(data, view, who, 7, true, '<i id="news"></i>', '', false, '<i id="after"></i>'),
      /<i id="news"><\/i>\s*<i id="after"><\/i>/,
    )
  assert.match(plain(nav(camper, 32)), /우리 개로 바꾸기 미자 · 11kg/)
})

test('4주 동안 부산항이 없으면 대신 열린 홈에만 목적을 보인다', () => {
  const purpose = /우리 개와 함께 갈 캠핑 자리를 찾아요/
  const port = camps.find(({ key }) => key === '01').id
  const show = (data, route) => plain(workspace(data, create(data, route), camper, null))
  const built = real()
  for (const row of built.answers) if (row.slug === busan) row.places = row.places.filter(({ id }) => id !== port)
  const live = { ...parseSnapshot(built, pinsOf(built.answers)), camps }
  for (const data of [built, live]) {
    const home = homeRoute(data)
    assert.equal(home.id, null)
    const view = create(data, home)
    assert.ok(view.focus && view.focus.id !== port)
    assert.match(show(data, home), purpose)
    // 같은 질문의 다른 답변과 다른 질문은 그대로다.
    const others = data.answers.filter(
      (r) => r.places.length && !(r.slug === busan && r.week === home.week && r.model === home.model),
    )
    for (const row of [others.find((r) => r.slug === busan), others.find((r) => r.slug !== busan)])
      assert.doesNotMatch(show(data, { ...row, id: row.places[0].id }), purpose)
  }
  // 부산항이 나온 자료에서는 다른 장소를 열어도 목적을 붙이지 않는다.
  const data = real()
  const row = data.answers.find((r) => r.slug === busan && r.places[0] && r.places[0].id !== port)
  assert.doesNotMatch(show(data, { ...row, id: row.places[0].id }), purpose)
  // 장소가 하나도 없으면 빈 답변 안내를 유지한다.
  for (const r of built.answers) if (r.slug === busan) r.places = []
  const empty = show(built, homeRoute(built))
  assert.match(empty, /이 답변에서 확인할 수 있는 장소가 없어요/)
  assert.doesNotMatch(empty, purpose)
})
