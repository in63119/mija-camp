import assert from 'node:assert/strict'
import test from 'node:test'
import { routeCard, soldoutBody } from '../src/availability.mjs'
import { nearCard } from '../src/near.mjs'
import { periodOf, provenance, recordSource } from '../src/provenance.mjs'
import { initial, source } from '../src/view.mjs'
import { create, workspace } from '../src/view.mjs'
import { personalBody } from '../src/personal-view.mjs'

const busan = 'places-campsites--busan'
const ulsan = 'places-campsites--ulsan'
const weeks = ['2026-01-12', '2026-01-05', '2025-12-29', '2025-12-22']
const answer = (slug, week, places, more = {}) => ({
  slug,
  week,
  model: 'openai/gpt-6-luna',
  status: 'ok',
  at: week + 'T00:30:00Z',
  method: 'v2.1',
  citations: ['https://example.com/camp'],
  places,
  ...more,
})
const camp = (id, key, slug, name) => ({
  id,
  key,
  slug,
  name,
  label: name,
  checked: '2026-01-01',
  links: ['공지', '안내', '예약'].map((label) => [label, `https://example.com/${id}`]),
})
const data = {
  weeks,
  camps: [camp('port', '01', busan, '부산항'), camp('hwang', '17', ulsan, '황방산')],
  answers: weeks.flatMap((week) => [
    answer(busan, week, [{ id: 'port', name: '부산항', rank: 1 }]),
    answer(ulsan, week, [{ id: 'hwang', name: '황방산 당시 이름', rank: 3 }]),
  ]),
}
// 부산항에서 고를 자리가 없는 조건.
const heavy = { ...initial(), weights: ['40'] }
const count = (html, text) => html.split(text).length - 1

test('기간은 연도와 실제 측정한 주 수를 적는다', () => {
  assert.equal(periodOf(weeks.map((week) => ({ week }))), '2025.12.22~2026.01.12 · 4주')
  assert.equal(periodOf([{ week: weeks[0] }, { week: weeks[0] }]), '2026.01.12 주')
  assert.equal(periodOf([]), '측정 기록 없음')
})

test('행별 기록은 당시 순번·측정 정보·안전한 인용만 보여 준다', () => {
  const row = answer(
    busan,
    weeks[3],
    [
      { id: 'b', name: '<둘째>', rank: 4 },
      { id: 'a', name: '첫째', rank: 1 },
    ],
    { citations: ['https://example.com/a', 'javascript:alert(1)', 'http://example.com', 'https://www.genrank.com/old', '?'] },
  )
  for (const html of [provenance(row), recordSource('부산', [row])]) {
    assert.ok(html.indexOf('1번째 첫째') < html.indexOf('4번째 &#60;둘째&#62;'))
    assert.ok(html.includes('4번째 &#60;둘째&#62;'))
    for (const text of ['2025.12.22 09:30 KST', 'v2.1', 'openai/gpt-6-luna', '2025.12.22 주'])
      assert.ok(html.includes(text), text)
    assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), ['https://example.com/a'])
  }
})

test('답변 없음과 추출 장소 없음을 구분한다', () => {
  const silent = provenance(answer(busan, weeks[0], [], { status: 'empty' }))
  const none = provenance(answer(busan, weeks[0], []))
  assert.ok(silent.includes('답변 없음') && !silent.includes('추출 장소 없음'))
  assert.ok(none.includes('추출 장소 없음') && !none.includes('답변 없음'))
})

test('여러 기록에서는 표시한 답변의 인용 링크만 펼친다', () => {
  const rows = weeks.map((week) => answer(busan, week, []))
  const html = recordSource('부산', rows, { focus: rows[2] })
  assert.equal(count(html, 'class="record-row"'), 4)
  assert.equal(count(html, '<a '), 1)
  assert.ok(html.indexOf('표시한 답변 · 2025.12.29 주') < html.indexOf('2026.01.12 주 ·'))
})

test('대안과 만석 비교의 지역별 수치에 맞는 질문을 잇는다', () => {
  for (const html of [routeCard(data, heavy), soldoutBody(data, heavy).html]) {
    for (const [region, slug] of [['부산', busan], ['울산', ulsan]]) {
      const block = html.split('<div class="record-source">').find((part) => part.trim().startsWith(`<p><b>${region}</b>`))
      assert.ok(block, region)
      assert.ok(block.includes('2025.12.22~2026.01.12 · 4주'))
      assert.ok(block.includes(`href="${source(slug)}"`))
    }
    assert.ok(html.includes('3번째 황방산 당시 이름'))
  }
})

test('중첩 컨트롤, 중복 id, 만들어 낸 GenRank 주소가 없다', () => {
  for (const html of [routeCard(data, heavy), soldoutBody(data, heavy).html, nearCard(data, initial())]) {
    for (const [, , inner] of html.matchAll(/<(a|button|summary)\b[^>]*>([\s\S]*?)<\/\1>/g))
      assert.doesNotMatch(inner, /<(?:a|button|details|summary|input|select)\b/)
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
    assert.equal(new Set(ids).size, ids.length)
    for (const [url] of html.matchAll(/https:\/\/www\.genrank\.com[^"]*/g))
      assert.ok([source(busan), source(ulsan)].includes(url), url)
  }
})

test('울산 카드 기록만 확인한 비교 대상 ID로 좁히고 다른 요약은 전체를 유지한다', () => {
  const twin = { id: 'twin', name: '대왕암 동명 시설', rank: 2 }
  const rows = [
    answer(ulsan, weeks[0], [
      { id: 'rock', name: '대왕암 당시 이름', rank: 1 },
      twin,
      { id: 'hwang', name: '황방산 당시 이름', rank: 4 },
    ]),
    answer(ulsan, weeks[1], [twin]),
    answer(ulsan, weeks[2], []),
    answer(ulsan, weeks[3], [], { status: 'empty' }),
  ]
  const rock = camp('rock', '21', ulsan, '대왕암')
  const mixed = {
    ...data,
    camps: [...data.camps, rock],
    answers: [...data.answers.filter(({ slug }) => slug === busan), ...rows],
  }
  const dog = { weights: ['11'], gear: 'camper', height: '', length: '', vehicle: 'unknown' }
  const html = nearCard(mixed, dog)
  const records = html.split('class="record-row"').slice(1)
  assert.equal(records.length, 4)
  weeks.forEach((week, i) => assert.ok(records[i].includes(week.replaceAll('-', '.') + ' 주'), week))
  assert.ok(records[0].includes('1번째 대왕암 당시 이름'))
  assert.ok(records[0].includes('4번째 황방산 당시 이름'))
  const states = ['비교 대상 미등장', '추출 장소 없음', '답변 없음']
  states.forEach((text, i) => {
    for (const other of states) assert.equal(records[i + 1].includes(other), other === text, `${text} ${other}`)
  })
  assert.ok(!html.includes(twin.name))

  for (const camps of [data.camps, [...data.camps, { ...rock, links: [] }]]) {
    const card = nearCard({ ...mixed, camps }, dog)
    assert.ok(!card.includes('대왕암'))
    assert.ok(card.includes('4번째 황방산 당시 이름'))
  }
  for (const full of [provenance(rows[1]), routeCard(mixed, heavy), soldoutBody(mixed, heavy).html])
    assert.ok(full.includes('2번째 ' + twin.name))
})

const withUlsan = (rows) => ({
  ...data,
  answers: [...data.answers.filter(({ slug }) => slug === busan), ...rows],
})
const hwang = [{ id: 'hwang', name: '황방산 당시 이름', rank: 3 }]
const nearPart = (html) => html.split('class="soldout-near"')[1]

test('울산 집계는 무응답과 추출 없음을 나누고 두 카드의 수가 같다', () => {
  const mixed = withUlsan([
    answer(ulsan, weeks[0], hwang),
    answer(ulsan, weeks[1], hwang),
    answer(ulsan, weeks[2], []),
    answer(ulsan, weeks[3], [], { status: 'empty' }),
  ])
  const card = nearCard(mixed, heavy)
  const soldout = nearPart(soldoutBody(mixed, heavy).html)
  for (const html of [card, soldout]) {
    assert.ok(html.includes('최근 4주 울산 측정 4건 중 답변 3건 · 황방산 등장 2건'))
    assert.ok(!html.includes('울산 답변 4건'))
  }
  assert.ok(card.includes('답변 없음 1건 · 추출 장소 없음 1건'))
})

test('모두 답했으면 추출 없음이 있어도 기존 울산 문구를 유지한다', () => {
  const rows = weeks.map((week, i) => answer(ulsan, week, i ? hwang : []))
  const answered = withUlsan(rows)
  assert.ok(nearCard(answered, heavy).includes('황방산은 최근 4주 울산 답변 4건 중 3건에 나왔어요'))
  assert.ok(nearPart(soldoutBody(answered, heavy).html).includes('최근 4주 울산 답변 4건 중 3건에 등장'))
})

test('장소가 하나도 없을 때 전부 무응답과 전부 추출 없음을 구별한다', () => {
  const card = (more) => nearCard(withUlsan(weeks.map((week) => answer(ulsan, week, [], more))), heavy)
  const silent = card({ status: 'empty' })
  assert.ok(silent.includes('울산 측정 4건에서 장소를 확인하지 못했어요'))
  assert.ok(silent.includes('모든 측정에서 답변이 없었어요'))
  const none = card({})
  assert.ok(none.includes('울산 답변 4건에서 장소를 확인하지 못했어요'))
  assert.ok(!none.includes('모든 측정에서 답변이 없었어요'))
})

test('부산 대안이 확정이 아니면 황방산과 행동 버튼을 근거보다 먼저 낸다', () => {
  const dog = { weights: ['15'], gear: 'camper', height: '', length: '5', vehicle: 'small' }
  for (const [profile, label] of [
    [dog, '울산 101번 확인하기'],
    [{ ...dog, length: '', vehicle: 'unknown' }, '차종·전장 입력'],
  ]) {
    const html = routeCard(data, profile)
    const order = ['<h3>울산 황방산</h3>', label, 'class="record-source"', '<h3>부산의 다른 장소</h3>'].map((text) =>
      html.indexOf(text),
    )
    assert.ok(!order.includes(-1), label)
    assert.deepEqual(order, order.toSorted((a, b) => a - b), label)
  }
})

test('울산 카드의 수집 기록만 버튼으로 열고 summary는 카드 제목 하나다', () => {
  const card = nearCard(data, initial())
  assert.equal(count(card, '<summary'), 1)
  assert.equal(count(card, '<details'), 1)
  const toggle = card.match(/<button[^>]*data-do="near-record"[^>]*>/)?.[0]
  assert.ok(toggle?.includes('aria-expanded="false"'))
  const id = toggle.match(/aria-controls="([^"]+)"/)[1]
  assert.ok(card.includes(`<div id="${id}" hidden>`))
  const other = recordSource('울산', data.answers.filter(({ slug }) => slug === ulsan))
  assert.ok(other.includes('<details><summary>수집 당시 기록'))
  assert.ok(!other.includes('near-record'))
})

test('개인 요약의 답변 수에서 무응답을 뺀다', () => {
  const answers = data.answers.map((row) =>
    row.slug === busan && row.week === weeks[3] ? { ...row, status: 'empty', places: [] } : row,
  )
  const { html } = personalBody({ ...data, answers }, initial(), { index: 0, example: null })
  assert.match(html, /personal-basis">[^<]*답변 3건</)
})

test('보던 장소가 사라진 상태와 원래 빈 답변을 구별한다', () => {
  const gone = '보던 장소가 새 자료에서 사라졌어요'
  const none = '이 답변에서 확인할 수 있는 장소가 없어요'
  const cleared = { ...create(data, { slug: busan }), focus: undefined }
  const lost = workspace(data, cleared, initial(), null)
  assert.ok(lost.includes(gone) && lost.includes('다른 장소를 골라 주세요') && !lost.includes(none))
  const blank = {
    ...data,
    answers: data.answers.map((row) =>
      row.slug === busan && row.week === weeks[0] ? { ...row, places: [] } : row,
    ),
  }
  const empty = workspace(blank, create(blank, { slug: busan }), initial(), null)
  assert.ok(empty.includes(none) && !empty.includes(gone))
})
