import assert from 'node:assert/strict'
import test from 'node:test'
import { exampleProfile } from '../src/personal-view.mjs'
import {
  KEY,
  checkProfile,
  cleanName,
  dogName,
  forget,
  named,
  recall,
  remember,
} from '../src/remember.mjs'
import { nav } from '../src/view.mjs'

const profile = {
  names: ['콩이'],
  weights: ['11.50'],
  gear: 'camper',
  height: '38.5',
  length: '5.4',
  vehicle: 'small',
}
function fake(value = null) {
  const box = { value, writes: 0 }
  const storage = {
    getItem: (key) => (key === KEY ? box.value : null),
    setItem(key, next) {
      assert.equal(key, KEY)
      box.writes++
      box.value = next
    },
    removeItem: () => (box.value = null),
  }
  return { box, storage, open: () => storage }
}
const record = (change = {}, version = 1) =>
  JSON.stringify({ version, profile: { ...profile, ...change } })

test('저장한 값은 문자열 그대로 돌아온다', () => {
  const { box, open } = fake()
  const saved = remember(profile, null, open)
  assert.equal(saved.state, 'ok')
  assert.equal(saved.raw, box.value)
  assert.deepEqual(recall(open), { state: 'ok', raw: box.value, profile })
  assert.equal(forget(null, open), null)
  assert.equal(box.value, saved.raw)
  assert.equal(forget(saved.raw, open), true)
  assert.equal(recall(open).state, 'empty')
})

test('어긋난 기록은 고치지 않고 거절한다', () => {
  const broken = [
    '',
    '{',
    'null',
    '[]',
    '1',
    JSON.stringify(profile),
    JSON.stringify({ version: 1, profile, extra: 1 }),
    JSON.stringify({ version: '1', profile }),
    ' '.repeat(1025),
    ...[
      { weights: '11' },
      { weights: [] },
      { weights: [11] },
      { weights: ['0'] },
      { weights: ['-1'] },
      { weights: ['1e3'] },
      { weights: ['1'.repeat(33)] },
      { weights: ['1', '1', '1', '1', '1'], names: ['', '', '', '', ''], height: '' },
      { weights: ['1', '2'], names: ['', ''] }, // 체고는 한 마리일 때만
      { names: [] },
      { names: [null] },
      { names: [' 콩이'] },
      { names: ['가'.repeat(13)] },
      { names: ['<b>'] },
      { gear: 'boat' },
      { vehicle: null },
      { height: null },
      { length: 'x' },
      { extra: '' },
    ].map((change) => record(change)),
  ]
  for (const raw of broken) {
    const { open } = fake(raw)
    assert.deepEqual(recall(open), { state: 'broken', raw, profile: null }, raw)
  }
  assert.equal(recall(fake(record({}, 2)).open).state, 'version')
  assert.equal(checkProfile(null), null)
  assert.equal(checkProfile([]), null)
})

test('낡은 원문으로는 쓰지 않고, 실패해도 한 번만 시도한다', () => {
  const { box, open } = fake(record())
  const known = box.value
  box.value = null
  assert.equal(remember(profile, known, open).state, 'stale')
  box.value = record({ gear: 'tent' })
  assert.equal(remember(profile, known, open).state, 'stale')
  assert.equal(box.writes, 0)

  let attempts = 0
  const full = {
    getItem: () => null,
    setItem() {
      attempts++
      throw Error('quota')
    },
    removeItem() {
      throw Error('denied')
    },
  }
  assert.equal(remember(profile, null, () => full).state, 'failed')
  assert.equal(attempts, 1)
  assert.equal(forget(null, () => full), false)

  const denied = () => {
    throw Error('SecurityError')
  }
  assert.deepEqual(recall(denied), { state: 'blocked', raw: null, profile: null })
  assert.equal(remember(profile, null, denied).state, 'blocked')
  assert.equal(forget(null, denied), false)
})

test('이름은 길이와 문자를 제한한다', () => {
  assert.equal(cleanName('  콩  이 '), '콩 이')
  assert.equal(cleanName('콩이'.normalize('NFD')), '콩이')
  assert.equal(cleanName('가'.repeat(12)), '가'.repeat(12))
  for (const bad of ['가'.repeat(13), '<b>', '콩\n이', '콩\u202e이', '콩\u200b이', '콩\u2028이', '\ud800', 1, null])
    assert.equal(cleanName(bad), null, JSON.stringify(bad))
})

test('조사와 브랜드', () => {
  assert.equal(named('미자가 미자는 미자와 미자랑 미자도', '콩이'), '콩이가 콩이는 콩이와 콩이랑 콩이도')
  assert.equal(named('미자가 미자는 미자와 미자랑 미자도', '봄'), '봄이 봄은 봄과 봄이랑 봄도')
  assert.equal(named('미자가', 'Coco'), 'Coco가')
  assert.equal(named('미자가', 'Max'), 'Max이(가)')
  assert.equal(named('미자는 7번까지', '콩이'), '미자는 7번까지')
  assert.equal(named('미자는 1~7번까지만', '콩이'), '콩이는 1~7번까지만')
  assert.equal(named('미자', '$&'), '$&')
  assert.equal(named('미자가 미자랑', '미자'), '미자가 미자랑')
  assert.equal(named('미자가 미자랑', '두부'), '두부가 두부랑')
})

test('직접 적은 두부와 미자는 그대로 복원한다', () => {
  for (const name of ['두부', '미자']) {
    const typed = { ...profile, names: [name] }
    const { box, open } = fake()
    assert.equal(remember(typed, null, open).state, 'ok')
    const raw = box.value
    const restored = recall(open)
    assert.deepEqual(restored, { state: 'ok', raw, profile: typed })
    assert.equal(dogName(restored.profile), name)
    assert.equal(box.value, raw)
  }
})

test('기존 키에 빈 이름으로 저장한 기록은 미자로 보이고 값은 그대로다', () => {
  assert.equal(KEY, 'dubu-profile')
  const raw = record({ names: [''] })
  const { box, open } = fake(raw)
  const restored = recall(open)
  assert.deepEqual(restored, { state: 'ok', raw, profile: { ...profile, names: [''] } })
  assert.equal(dogName(restored.profile), '미자')
  assert.deepEqual(restored.profile, { ...profile, names: [''] })
  assert.equal(box.value, raw)
  assert.equal(box.writes, 0)
})

test('표시 이름과 이스케이프', () => {
  assert.equal(dogName({ weights: ['11'] }), '미자')
  assert.equal(dogName({ weights: ['11', '8'], names: ['콩이', '보리'] }), '콩이·보리')
  assert.equal(dogName({ weights: ['11', '8'], names: ['', '보리'] }), '보리 외 1마리')
  const html = nav({ ...profile, names: ['"&\''] })
  assert.ok(html.includes('&quot;&amp;&#39;'))
  assert.equal(dogName(exampleProfile(profile, '8')), '미자')
})

test('기록 후 검증 읽기만 차단되면 저장 실패라고 단정하지 않는다', () => {
  const { box, storage, open } = fake()
  const read = storage.getItem
  let lost = false
  storage.getItem = (k) => {
    if (box.writes && !lost) {
      lost = true
      throw Error('blocked')
    }
    return read(k)
  }
  assert.equal(remember(profile, null, open).state, 'uncertain')
  assert.equal(box.writes, 1)
  assert.deepEqual(recall(open).profile, profile)
})
