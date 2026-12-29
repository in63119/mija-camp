import { test } from 'node:test'
import assert from 'node:assert/strict'
import { evaluate } from '../src/rules.mjs'

const camper = { gear: 'camper', weights: ['11'], vehicle: 'unknown', length: '', height: '' }
const tent = { ...camper, gear: 'tent' }
const at = (id, options, n) => evaluate(id, { ...camper, ...options }, n)
const byState = (result, state) =>
  result.sites.filter((site) => site.state === state).map((site) => site.n)

test('부산항 7·8·17번에서 장비를 바꾸고 다시 되돌린다', () => {
  const auto = [1, 2, 3, 4, 5, 6, 7]
  assert.equal(at('01', camper, 7).state, 'pass')
  const eight = at('01', camper, 8)
  assert.equal(eight.state, 'block')
  assert.match(eight.reason, /반려견/)
  assert.equal(eight.suggest, 7)
  assert.equal(eight.sites.length, 40)
  assert.deepEqual(byState(eight, 'pass'), auto)
  const description = at('01', camper, 17)
  assert.equal(description.state, 'block')
  assert.match(description.reason, /오토 1~16/)
  assert.equal(description.suggest, null)
  assert.equal(at('01', camper, 18).suggest, null)
  assert.equal(at('01', tent, 17).state, 'pass')
  assert.deepEqual(byState(at('01', tent), 'pass'), [...auto, 17, 18])
  assert.deepEqual(byState(at('01', camper, 17), 'pass'), auto)
  assert.equal(at('01', camper, 17).state, 'block')
})

test('개별 체중과 마릿수를 함께 판정하며 소수 경계에서 반올림하지 않는다', () => {
  for (const weights of [['14.9', '14.9'], ['14.999999999999999999'], ['.2']]) {
    assert.equal(at('01', { weights }, 7).state, 'pass')
  }
  for (const weights of [['15'], ['15.0', ''], ['0', '15.1'], ['3', '3', ''], ['15.0000000000000001']]) {
    const result = at('01', { weights }, 7)
    assert.equal(result.state, 'block')
    assert.equal(result.suggest, null)
    assert.equal(byState(result, 'block').length, 40)
  }
})

test('미입력·0·비정상 입력이 있으면 후보와 추천을 만들지 않고 번호 자체 제한은 보존한다', () => {
  for (const weights of [
    [],
    [''],
    [' '],
    ['0'],
    ['-1'],
    ['0.00'],
    ['1e1'],
    ['9kg'],
    ['NaN'],
    ['11', null],
    [Infinity],
    [true],
    Array(1),
  ]) {
    const result = at('01', { weights }, 7)
    assert.equal(result.state, 'check')
    assert.deepEqual(byState(result, 'pass'), [])
    assert.equal(result.suggest, null)
    assert.equal(at('01', { weights }, 8).state, 'block')
    assert.equal(at('01', { weights }, 17).state, 'block')
  }
  assert.equal(at('01', { gear: null }, 7).state, 'check')
  assert.equal(at('01', camper, 41).state, 'check')
  assert.equal(at('90', camper).state, 'check')
})

test('일반 반려견 금지 18곳은 장비·입력 누락과 무관하고 안내견 예외와 영도 차량 금지를 유지한다', () => {
  const banned = '02 03 04 05 08 18 19 20 21 23 24 25 26 27 29 30 31 32'.split(' ')
  assert.equal(banned.length, 18)
  for (const id of banned) {
    for (const profile of [tent, camper, { weights: [] }]) {
      const result = evaluate(id, profile)
      assert.equal(result.state, 'block')
      assert.deepEqual(result.sites, [])
      assert.equal(result.suggest, null)
    }
  }
  assert.match(at('02', camper).reason, /안내견.*캠핑카/)
  assert.match(at('19', camper).reason, /울산/)
  assert.match(at('24', camper).reason, /서울/)
})

test('의성 9·10·14~16은 입차 금지, 나머지는 등록과 체급 주간 문의', () => {
  const result = at('09', { height: '40' }, 11)
  assert.deepEqual(byState(result, 'block'), [9, 10, 14, 15, 16])
  assert.deepEqual(byState(result, 'check'), [1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13])
  assert.match(result.ask, /40cm.*11번/)
  assert.match(at('09', { height: '39.9' }, 8).reason, /40cm 미만/)
  assert.match(at('09', { height: '40.0' }, 8).reason, /분류가 달라/)
  assert.match(at('09', { height: '40.1' }, 8).reason, /40cm 초과/)
  assert.equal(at('09', { weights: ['', '11', '9'] }, 9).state, 'block')
  assert.equal(at('09', { ...tent, weights: ['6', '7', '8'] }, 9).state, 'check')
})

test('김천 104번 제외, 15kg 경계 보류, 다른 한 마리가 초과하면 거절', () => {
  const result = at('10', { ...tent, weights: ['15'] }, 103)
  assert.match(result.reason, /이하.*이상/)
  assert.deepEqual(byState(result, 'check'), [101, 102, 103, 105, 106])
  assert.equal(at('10', { weights: ['15'] }, 104).state, 'block')
  assert.equal(at('10', { weights: ['15', '15.1'] }, 105).state, 'block')
  assert.match(at('10', { weights: ['14.9'] }, 105).reason, /증빙/)
})

test('부산과 전국 구역별 체중 기준, 기본 마릿수, 미확인 장비를 구분한다', () => {
  for (const [id, weight, state] of [
    ['06', '9.9', 'pass'],
    ['06', '10', 'block'],
    ['07', '8', 'pass'],
    ['07', '8.1', 'block'],
    ['11', '15', 'pass'],
    ['11', '15.1', 'pass'],
    ['12', '14.9', 'pass'],
    ['12', '15', 'block'],
    ['14', '10', 'pass'],
    ['14', '10.1', 'block'],
    ['15', '7', 'check'],
    ['15', '7.1', 'block'],
    ['16', '4', 'check'],
  ]) {
    assert.equal(at(id, { ...tent, weights: [weight] }).state, state, id + ' ' + weight)
  }
  assert.match(at('11', { weights: ['15'] }).reason, /A·B/)
  assert.match(at('11', { weights: ['15.1'] }).reason, /A 구역만/)
  assert.equal(at('06', { weights: ['9.9'] }).state, 'check')
  assert.equal(at('14', { weights: ['9'], vehicle: 'caravan' }).state, 'block')
  assert.equal(at('12', { ...tent, weights: ['5', '6'] }).state, 'pass')
  assert.equal(at('12', { ...tent, weights: ['5', '6', '7'] }).state, 'check')
})

test('루파니는 체고와 체중 둘 다 필요하며 여러 마리에게 같은 체고를 적용하지 않는다', () => {
  const profile = { ...tent, weights: ['10'], height: '40' }
  assert.equal(at('13', profile).state, 'pass')
  assert.equal(at('13', { ...profile, height: '41' }).state, 'block')
  assert.equal(at('13', { ...profile, height: '0' }).state, 'check')
  assert.equal(at('13', { ...profile, weights: ['10.1'], height: '' }).state, 'block')
  assert.equal(at('13', { ...profile, weights: ['10', '9'] }).state, 'check')
})

test('황방산은 길이와 차종을 함께 검사하고 대여 카라반을 항상 제외한다', () => {
  const small = { vehicle: 'small', length: '5.49999999999999999' }
  assert.equal(byState(at('17', small), 'pass').length, 16)
  assert.equal(at('17', small, 104).state, 'block')
  assert.equal(at('17', { gear: null }, 104).state, 'check')
  assert.equal(at('17', { ...small, weights: ['5', '6'] }, 101).state, 'check')
  assert.equal(at('17', { ...tent, vehicle: 'caravan', length: '6' }, 101).state, 'pass')
  assert.equal(at('17', tent, 111).state, 'block')
  for (const vehicle of ['small', 'unknown', 'caravan']) {
    assert.equal(at('17', { vehicle, length: '5.5' }, 104).state, 'check')
  }
  assert.deepEqual(byState(at('17', { vehicle: 'large', length: '5.50' }), 'pass'), [104, 111])
  assert.equal(at('17', { vehicle: 'large', length: '5.51' }, 101).state, 'block')
  assert.equal(at('17', { vehicle: 'large', length: '' }, 111).state, 'check')
  assert.deepEqual(byState(at('17', camper), 'block'), [201, 202, 203, 204])
})

test('청라의 자료 충돌을 보류하면서 양쪽 모두 불가한 조건은 제외한다', () => {
  assert.equal(at('22', { length: '6', weights: ['15', '15'] }).state, 'check')
  assert.equal(at('22', { length: '6.00000000000001' }).state, 'block')
  assert.equal(at('22', { ...tent, length: '7' }).state, 'check')
  assert.equal(at('22', { weights: ['15.1'] }).state, 'block')
  assert.equal(at('22', { weights: ['5', '', ''] }).state, 'block')
})

test('32곳에서 개별 번호와 목록의 판정이 일치하며 문의에 입력한 이름과 체중이 나오지 않는다', () => {
  const profile = Object.freeze({ ...camper, name: '비공개', weights: Object.freeze(['9.8765']) })
  for (const id of Array.from({ length: 32 }, (_, i) => String(i + 1).padStart(2, '0'))) {
    const result = evaluate(id, profile)
    assert.doesNotMatch(result.ask, /비공개|9\.8765/)
    for (const site of result.sites) {
      const selected = evaluate(id, profile, site.n)
      assert.equal(selected.state, site.state)
      assert.equal(selected.reason, site.reason)
      if (selected.suggest != null) assert.equal(evaluate(id, profile, selected.suggest).state, 'pass')
    }
  }
})
