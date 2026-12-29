import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { availability, harborState, withoutPort as exported } from '../src/availability.mjs'
import { opening } from '../src/opening.mjs'
import { leftOf, lightOf, withoutPort } from '../src/port-rows.mjs'

const json = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'))
const real = { ...json('answers'), camps: json('camps') }
const camper = { weights: ['11'], gear: 'camper', height: '', length: '', vehicle: 'unknown' }
const tent = { ...camper, gear: 'tent', weights: ['8.1'] }

const slug = 'places-campsites--busan'
const week = '2026-01-11'
const portCamp = real.camps.find((camp) => camp.key === '01' && camp.slug === slug)
// 8.1kg 텐트에서 부산항 말고 실제로 후보가 되는 시설
const altCamp = availability(real, tent).rows.flatMap(({ matches }) => matches)[0]?.camp
const port = (rank) => ({ id: portCamp.id, name: '부산항', rank })
const alt = (rank) => ({ id: altCamp.id, name: '대안', rank })
const unknown = (rank) => ({ id: 'not-in-ledger', name: '<미확인>', rank })
const answer = (places, extra = {}) => ({ slug, week, model: 'm', status: 'ok', places, ...extra })
const silent = () => answer([], { status: 'empty' })
const model = (...answers) => ({ weeks: [week, '2026-01-04'], camps: [portCamp, altCamp], answers })

const plain = (html) =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()

function preview(data, profile) {
  const html = opening(data, profile)
  const markup = html.match(/<details class="night-switch">[\s\S]*?<\/details>/)?.[0]
  if (!markup) return { html, markup: null }
  const part = (pattern) => plain(markup.match(pattern)[1])
  return {
    html,
    markup,
    lights: [...markup.matchAll(/<i data-light="([^"]*)"><span><\/span><\/i>/g)].map(([, kind]) => kind),
    kicker: part(/<span class="switch-kicker">(.*?)<\/span>/),
    lit: part(/<strong class="switch-head"><span class="when-lit">(.*?)<\/span>/),
    out: part(/<strong class="switch-head">.*?<span class="when-out">(.*?)<\/span>/),
    result: part(/<p class="switch-result">(.*?)<\/p>/),
  }
}

const portLights = (data, profile) => harborState(data, profile, { scope: 'port' }).lights
const countOf = (lights, kind) => lights.filter((light) => light === kind).length
const tallyOf = (lights) => ['lost', 'kept', 'blank'].map((kind) => countOf(lights, kind))

test('실제 답변 24건에서 후보 20건이 한 번에 사라진다', () => {
  const { lights, kicker, lit, out, result } = preview(real, camper)
  assert.deepEqual(tallyOf(lights), [20, 0, 4])
  assert.equal(kicker, '부산 AI 답변 24건 · 4주')
  assert.equal(lit, '후보가 있는 답변 20건')
  assert.equal(out, '부산항을 빼면 0건')
  assert.match(
    result,
    /^20건 모두 부산항 한 곳만 후보였어요\. 전체 답변 24건 중 13건은 직접 문의가 필요해요\./,
  )
})

test('8.1kg 텐트에서는 일부만 사라지고 모두라고 쓰지 않는다', () => {
  const { total, after } = availability(real, tent)
  const { lights, lit, out, result } = preview(real, tent)
  assert.ok(after > 0 && after < total)
  assert.equal(countOf(lights, 'lost'), total - after)
  assert.equal(countOf(lights, 'kept'), after)
  assert.equal(lit, `후보가 있는 답변 ${total}건`)
  assert.equal(out, `부산항을 빼면 ${after}건`)
  assert.ok(
    result.startsWith(`${total - after}건은 부산항 한 곳만 후보였고, ${after}건은 다른 후보가 남아요.`),
  )
  assert.doesNotMatch(result, /모두/)
})

test('사라지는 답변의 순번이 7번 항구와 같다', () => {
  for (const profile of [camper, tent, { ...tent, weights: ['8'] }]) {
    const { lights } = preview(real, profile)
    const { rows } = availability(real, profile)
    const lostRows = rows.filter(({ originalMatches, matches }) => originalMatches.length && !matches.length)
    assert.deepEqual(lights, portLights(real, profile))
    assert.deepEqual(
      rows.filter((_, i) => lights[i] === 'lost').map(({ index }) => index),
      lostRows.map(({ index }) => index),
    )
  }
})

test('다른 유일 후보, 미확인, 미추출, 미응답을 사라진 답변으로 세지 않는다', () => {
  const data = model(
    answer([port(1)]),
    answer([alt(1)]),
    answer([port(1), alt(2)]),
    answer([unknown(1)]),
    answer([]),
    silent(),
  )
  const { lights, kicker, lit, out, result } = preview(data, tent)
  assert.deepEqual(tallyOf(lights), [1, 2, 3])
  assert.deepEqual(lights, portLights(data, tent))
  assert.equal(kicker, '부산 AI 측정 6건 중 답변 5건 · 2주')
  assert.equal(lit, '후보가 있는 답변 3건')
  assert.equal(out, '부산항을 빼면 2건')
  assert.equal(
    result,
    '1건은 부산항 한 곳만 후보였고, 2건은 다른 후보가 남아요. 전체 답변 5건 중 1건은 직접 문의가 필요해요. 답변 없음 1건, 추출 장소 없음 1건.',
  )
})

test('부산항만 나온 답변이면 문의 안내를 붙이지 않는다', () => {
  assert.equal(preview(model(answer([port(1)])), tent).result, '1건은 부산항 한 곳만 후보였어요.')
  assert.equal(
    preview(model(answer([port(1)]), answer([port(2)])), tent).result,
    '2건 모두 부산항 한 곳만 후보였어요.',
  )
})

test('사라질 후보가 없으면 스위치를 내지 않는다', () => {
  const noLedger = { ...model(answer([port(1)])), camps: [altCamp] }
  for (const data of [
    model(),
    model(silent()),
    model(answer([])),
    model(answer([unknown(1)])),
    model(answer([alt(1)])),
    model(answer([port(1), alt(2)])),
    noLedger,
  ]) {
    const { html, markup } = preview(data, tent)
    assert.equal(markup, null)
    assert.match(html, /^<div class="opening">\s*<button /)
  }
})

test('답변과 장소의 순서를 뒤집어도 같은 답변을 같은 결과로 센다', () => {
  const reversed = { ...real, answers: [...real.answers].reverse() }
  for (const profile of [camper, tent]) {
    const before = preview(real, profile)
    const after = preview(reversed, profile)
    assert.deepEqual(tallyOf(after.lights), tallyOf(before.lights))
    assert.deepEqual(after.lights, portLights(reversed, profile))
    assert.equal(after.result, before.result)
  }
  const lights = (...places) => preview(model(answer([port(1)]), answer(places)), tent).lights
  assert.deepEqual(tallyOf(lights(port(1), alt(2))), [1, 1, 0])
  assert.deepEqual(lights(port(1), alt(2)), lights(alt(1), port(2)))
})

test('데이터와 조건을 바꾸지 않고, 다시 그려도 같다', () => {
  const data = structuredClone(real)
  const profile = structuredClone(tent)
  const once = opening(data, profile)
  opening(data, camper)
  assert.equal(opening(data, profile), once)
  assert.deepEqual(data, real)
  assert.deepEqual(profile, tent)
})

test('스위치는 닫힌 채 첫 자식이고 기존 버튼과 요약을 남긴다', () => {
  const { html, markup } = preview(real, camper)
  assert.match(html, /^<div class="opening"><details class="night-switch"><summary>/)
  assert.match(markup, /<span class="switch-grid" aria-hidden="true">/)
  assert.match(
    markup,
    /<span class="switch-act"><span class="when-lit">부산항 빼보기<\/span> <span class="when-out">다시 켜기<\/span><\/span>/,
  )
  assert.match(markup, /<span class="switch-caption">불빛 하나는 후보가 있는 답변 한 건 · 만석 가정<\/span>/)
  // summary 안에는 다른 조작 요소나 블록을 두지 않는다.
  assert.doesNotMatch(markup.match(/<summary>[\s\S]*<\/summary>/)[0], /<(?:button|a|div|p|ul|ol)\b/)
  assert.match(html, /<button type="button" class="opening-ticket" data-do="personal"/)
  assert.match(html, /<details><summary>판정 요약<\/summary>/)
})

test('추출된 장소 이름을 스위치에 옮기지 않는다', () => {
  const { markup } = preview(model(answer([port(1), unknown(2)])), tent)
  assert.doesNotMatch(markup, /not-in-ledger|<미확인>|&lt;미확인/)
})

test('공유 함수가 남은 결과를 구분하고 원래 순번을 지킨다', () => {
  const item = (key, rank, state) => ({
    place: { id: key, rank },
    camp: key ? { key } : undefined,
    verdict: { state },
  })
  const entry = (items, status = 'ok') => ({
    index: 5,
    row: { status },
    items,
    matches: items.filter(({ verdict }) => verdict.state === 'pass'),
  })
  const harbor = item('01', 1, 'pass')
  for (const [input, left, light] of [
    [entry([harbor]), 'only', 'lost'],
    [entry([harbor, item(null, 2, 'check')]), 'check', 'lost'],
    [entry([harbor, item('02', 2, 'block')]), 'block', 'lost'],
    [entry([harbor, item('02', 2, 'pass')]), 'pass', 'kept'],
    [entry([item('02', 1, 'pass')]), 'pass', 'kept'],
    [entry([item('01', 1, 'block')]), 'only', 'blank'],
    [entry([]), 'unextracted', 'blank'],
    [entry([], 'empty'), 'silent', 'blank'],
  ]) {
    const before = structuredClone(input)
    const [row] = withoutPort([input])
    assert.equal(row.left, left)
    assert.equal(leftOf(input.row, input.items, row.items, row.matches), left)
    assert.equal(lightOf(row, true), light)
    assert.equal(lightOf(row, false), light === 'blank' ? 'blank' : 'kept')
    assert.equal(row.index, 5)
    assert.deepEqual(input, before)
  }
  const [kept] = withoutPort([entry([harbor, item('02', 4, 'pass')])])
  assert.equal(kept.matches[0].place.rank, 4)
})

test('같은 함수를 다시 내보내고 순환 import를 만들지 않는다', () => {
  assert.equal(exported, withoutPort)
  const code = (name) => readFileSync(new URL(`../src/${name}.mjs`, import.meta.url), 'utf8')
  assert.doesNotMatch(code('port-rows'), /^\s*import\b|\bfrom\s+['"]/m)
  assert.doesNotMatch(code('opening'), /from '\.\/(?:view|availability)\.mjs'/)
})
