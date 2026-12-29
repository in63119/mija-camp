import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { opening } from '../src/opening.mjs'

const slug = 'places-campsites--busan'
const week = '2026-01-11'
const profile = { weights: ['11'], gear: 'camper', height: '', length: '', vehicle: 'unknown' }
// 원장에 없는 장소는 '확인 필요'라서 후보로 세지 않는다.
const port = (rank) => ({ id: 'port', name: '부산항', rank })
const other = (rank) => ({ id: 'other', name: '<미확인>', rank })
const answer = (places, extra = {}) => ({ slug, week, model: 'm', status: 'ok', places, ...extra })
const silent = answer([], { status: 'empty' })
const model = (...answers) => ({
  weeks: [week, '2026-01-04'],
  camps: [{ id: 'port', key: '01', slug, name: '부산항' }],
  answers,
})
const render = (data, who = profile) => {
  const html = opening(data, who)
  const text = html
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return { html, text }
}

test('첫 장소, 전체 답변, 서로 다른 시설을 단위와 함께 센다', () => {
  const { text } = render(
    model(
      answer([port(1)]),
      answer([other(1), port(2)]),
      answer([other(1), port(3), port(5)]),
      answer([other(1)]),
    ),
  )
  assert.match(text, /최근 2주 부산 답변 4건 · 규정상 후보/)
  assert.match(text, /첫 장소만 보면 2건을 놓쳐요/)
  assert.match(text, /첫 장소만 1건 끝까지 읽으면 3건 겹친 곳 빼면 1곳/)
})

test('다른 지역과 범위 밖의 주는 세지 않는다', () => {
  const { text } = render(
    model(answer([port(1)]), answer([port(1)], { slug: 'ulsan' }), answer([port(1)], { week: '2025-01-05' })),
  )
  assert.match(text, /부산 답변 1건/)
  assert.match(text, /끝까지 읽으면 1건/)
})

test('첫 장소와 전체가 같으면 놓친다고 하지 않는다', () => {
  const { text } = render(model(answer([port(1)]), answer([other(1)])))
  assert.match(text, /후보가 나온 답변은 첫 장소부터 후보예요/)
  assert.doesNotMatch(text, /놓쳐요/)
})

test('미응답과 추출 실패를 후보 없음과 구분한다', () => {
  const { text } = render(model(answer([other(1), port(2)]), answer([]), silent))
  assert.match(text, /부산 측정 3건 중 답변 2건/)
  assert.match(text, /장소가 추출되지 않은 답변 1건/)
  assert.match(text, /첫 장소만 0건 끝까지 읽으면 1건/)
})

test('후보 0건을 갈 곳이 없다고 단정하지 않는다', () => {
  for (const { text } of [
    render(model(answer([other(1)]))),
    render(model(answer([port(1)])), { ...profile, weights: ['16'] }),
  ]) {
    assert.match(text, /아직 확인된 후보가 없어요/)
    assert.match(text, /0건이 갈 곳이 없다는 뜻은 아니에요/)
    assert.match(text, /첫 장소만 0건 끝까지 읽으면 0건 겹친 곳 빼면 0곳/)
    assert.doesNotMatch(text, /놓쳐요/)
  }
})

test('읽을 장소가 없으면 0 대신 줄표를 쓴다', () => {
  for (const [data, title] of [
    [model(), /아직 읽을 답변이 없어요/],
    [model(silent), /아직 읽을 답변이 없어요/],
    [model(answer([])), /추출된 장소가 없어요/],
  ]) {
    const { text } = render(data)
    assert.match(text, title)
    assert.match(text, /첫 장소만 – 끝까지 읽으면 – 겹친 곳 빼면 –/)
  }
})

test('개인 판정을 여는 버튼 하나이고 장식은 읽지 않는다', () => {
  const data = model(answer([other(1), port(2)]))
  const before = structuredClone(data)
  const { html } = render(data)
  assert.equal(html.match(/<button /g).length, 1)
  assert.match(html, /<button type="button"[^>]* data-do="personal" aria-haspopup="dialog">/)
  const icons = html.match(/<svg[^>]*>/g)
  assert.ok(icons.length && icons.every((svg) => svg.includes('aria-hidden="true"')))
  // 버튼 안에는 구문 콘텐츠만 둘 수 있다.
  assert.doesNotMatch(html.match(/<button[\s\S]*<\/button>/)[0], /<(?:div|p|ol|ul|li|h\d|a)\b/)
  assert.doesNotMatch(html, /미확인>/)
  assert.deepEqual(data, before)
})

test('view.mjs를 직접 import하지 않는다', () => {
  const code = readFileSync(new URL('../src/opening.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(code, /from '\.\/view\.mjs'/)
})

test('한 곳으로 겹친다는 제목은 실제 부산항만 남는 조건에서만 쓴다', () => {
  const data = model(answer([port(1)]), answer([other(1), port(2)]))
  const title = profile => render(data, profile).html.match(/<strong class="opening-title">(.+?)<\/strong>/)[1].replace(/<[^>]*>/g, '')
  assert.equal(title(profile), '답변 2건, 후보는 부산항 한 곳')
  assert.doesNotMatch(title({ ...profile, weights: ['15'] }), /부산항 한 곳/)
  data.camps.push({ id: 'other', key: '06', slug, name: '삼락' })
  assert.doesNotMatch(title({ ...profile, weights: ['8'], gear: 'tent' }), /부산항 한 곳/)
  data.answers[0].places = [other(1)]
  data.answers[1].places = [other(2)]
  assert.doesNotMatch(title({ ...profile, weights: ['8'], gear: 'tent' }), /부산항 한 곳/)
})

test('8kg과 8.1kg에서도 첫 제목이 실제 답변 건수와 시설 수를 구분한다', () => {
  const data = {
    ...JSON.parse(readFileSync(new URL('../data/answers.json', import.meta.url))),
    camps: JSON.parse(readFileSync(new URL('../data/camps.json', import.meta.url))),
  }
  for (const [kg, expected] of [['8','답변 24건, 후보는 3곳'], ['8.1','답변 23건, 후보는 2곳']]) {
    const { html } = render(data, { ...profile, gear: 'tent', weights: [kg] })
    const title = html.match(/<strong class="opening-title">(.+?)<\/strong>/)[1].replace(/<[^>]*>/g, '')
    assert.equal(title, expected)
  }
})
