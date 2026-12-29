import assert from 'node:assert/strict'
import { test } from 'node:test'
import raw from '../data/answers.json' with { type: 'json' }
import camps from '../data/camps.json' with { type: 'json' }
import { busan } from '../src/evidence.mjs'
import { landscape, palette } from '../src/landscape.mjs'
import { evaluate } from '../src/rules.mjs'

const added = new Map([
  ['27', ['133b48d2-758d-4b22-8715-ffa48546e1d3', '금지', 2]],
  ['28', ['5094b979-f8f3-4030-9ad1-e4e99fd2ff80', '보류', 2]],
  ['29', ['ed8f8057-243d-40bc-881b-cbe46ce20d99', '금지', 1]],
  ['30', ['1bf79778-b652-4e53-86a2-346ff46c6fb5', '금지', 2]],
  ['31', ['314c150c-442e-4e3e-bb89-aad311e7bc90', '금지', 1]],
  ['32', ['fa340539-6df2-49a2-822e-91bb8cea5f43', '금지', 1]],
])
// 2026-12-29에 공식 사이트에서 다시 확인한 기존 시설
const rechecked = new Map([
  ['17', 'camping.junggu.ulsan.kr'],
  ['21', 'daewangam.donggu.ulsan.kr'],
])
const byKey = (key) => camps.find((c) => c.key === key)
const profiles = ['camper', 'tent'].flatMap((gear) =>
  [['3'], ['11'], ['15'], ['3', '4', '5'], ['']].map((weights) => ({
    weights,
    gear,
    vehicle: 'unknown',
    height: '',
    length: '',
  })),
)

test('시설 32곳은 번호와 ID가 겹치지 않고 정적 문서는 41개다', () => {
  assert.deepEqual(
    camps.map((c) => c.key),
    Array.from({ length: 32 }, (_, i) => String(i + 1).padStart(2, '0')),
  )
  assert.equal(new Set(camps.map((c) => c.slug + c.id)).size, 32)
  const slugs = new Set(camps.map((c) => c.slug))
  assert.equal(2 + slugs.size + camps.length, 41)
  assert.equal(camps.filter((c) => c.slug === busan).length, 13)
})

test('신규 6곳은 정해진 ID·질문·확인일과 근거를 가진다', () => {
  for (const [key, [id, kind, links]] of added) {
    const c = byKey(key)
    assert.deepEqual([c.id, c.kind, c.links.length], [id, kind, links], key)
    assert.deepEqual([c.slug, c.label, c.checked], [busan, '부산', '2026-12-29'], key)
    assert.match(c.car, /미확인/, key)
    for (const field of ['name', 'dog', 'tip']) assert.ok(c[field], key + field)
  }
  for (const c of camps.filter((c) => !added.has(c.key)))
    assert.equal(c.checked, rechecked.has(c.key) ? '2026-12-29' : '2026-12-28', c.key)
})

test('다시 확인한 울산 2곳은 공식 사이트를 첫 근거로 둔다', () => {
  for (const [key, host] of rechecked) {
    const c = byKey(key)
    assert.equal(c.slug, 'places-campsites--ulsan', key)
    assert.equal(new URL(c.links[0][1]).hostname, host, key)
  }
})

test('근거 링크는 70개이고 모두 https다', () => {
  const urls = camps.flatMap((c) => c.links.map(([label, url]) => (assert.ok(label), url)))
  assert.equal(urls.length, 70)
  for (const url of urls) assert.equal(new URL(url).protocol, 'https:')
  const fresh = [...added.keys()].flatMap((key) => byKey(key).links.map(([, url]) => url))
  assert.equal(fresh.length, 9)
  assert.equal(new Set(fresh).size, 9)
})

test('신규 시설은 저장된 부산 답변에 같은 ID와 이름으로 나온다', () => {
  for (const key of added.keys()) {
    const c = byKey(key)
    const places = raw.answers
      .filter((r) => r.slug === busan && raw.weeks.includes(r.week))
      .flatMap((r) => r.places)
      .filter((p) => p.id === c.id)
    assert.ok(places.length, key + ' 답변에 없음')
    assert.deepEqual([...new Set(places.map((p) => p.name))], [c.name], key)
  }
})

test('금지 5곳은 어떤 조건에서도 제한이고 구덕은 어떤 조건에서도 확인 필요다', () => {
  for (const key of added.keys())
    for (const profile of profiles) {
      const result = evaluate(key, profile)
      const note = key + JSON.stringify(profile)
      assert.equal(result.state, key === '28' ? 'check' : 'block', note)
      assert.deepEqual([result.sites, result.suggest], [[], null], note)
      // 장비 반입은 확인하지 못했으므로 금지라고 단정하지 않는다.
      assert.doesNotMatch(result.reason, /반입도 금지/, note)
    }
  const gudeok = evaluate('28', profiles[1])
  assert.match(gudeok.reason, /2026\.12\.01~2027\.02\.28.*휴장.*3월 1일/)
  assert.match(gudeok.ask, /재개장.*반려견.*캠핑카/)
  assert.match(byKey('28').car, /10인 이상 대형텐트 불가/)
})

test('풍경과 표제는 32곳이 모두 다르다', () => {
  assert.equal(new Set(camps.map((c) => landscape(c.key, 'x'))).size, 32)
  assert.equal(new Set(camps.map((c) => palette(c.key).label)).size, 32)
  for (const key of added.keys()) assert.notEqual(palette(key).label, palette('00').label)
})
