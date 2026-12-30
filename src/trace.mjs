// 공개 자료에서 앱과 같은 판정 함수를 호출한다. 외부 요청·키·쓰기 없음.
import seed from '../data/answers.json' with { type: 'json' }
import camps from '../data/camps.json' with { type: 'json' }
import { availability, firstShifts } from './availability.mjs'
import { boundary } from './boundary.mjs'
import { personal } from './personal.mjs'
import { evaluate } from './rules.mjs'
import { gpt, initial, modelName, source } from './view.mjs'
import { exampleProfile } from './personal-view.mjs'

const data = { ...seed, camps }
const dog = initial()
const { rows, answered, first, total, unique } = personal(data, dog)
const { after, tally } = availability(data, dog)
const picked = rows.find(({ row }) => row.week === data.weeks[0] && row.model === gpt)
console.log('출처 GenRank.com · 저장된 응답 재현 (네트워크 요청 없음)')
console.log('측정 주', data.weeks.join(', '), '· 전체 측정', data.answers.length)
if (picked) {
  const { row, items } = picked
  console.log(source(row.slug), row.model, row.at)
  for (const { place, verdict } of items)
    console.log(place.rank, place.name, place.id, verdict.state, verdict.reason)
}
const port = camps.find((c) => c.key === '01')
console.log('시설 수칙', port.checked, port.links[0][1])
for (const n of [8, 7]) console.log('오토', n, evaluate(port.key, dog, n).state)
console.log('부산 · 11kg 한 마리 · 캠핑카', { answered, first, total, unique, after, tally })
for (const { row, from, to } of firstShifts(data, exampleProfile(dog, '8'), exampleProfile(dog, '8.1'))) {
  console.log('부산항 제외 · 텐트', row.week, modelName(row.model),
    '8kg', from.place.rank, from.camp.name, '→ 8.1kg', to.place.rank, to.camp.name)
}

for (const kg of ['14.9','15.0','14.9']) {
  const { pair, combinations, found, unknown, none, missing } = boundary(data, kg)
  console.log('두 팀 · 미자 캠핑카 + 친구 텐트', kg + 'kg', {
    부산항_두_번호: pair, 규정상_배정: combinations, 후보_답변: found, 확인_필요: unknown, 후보_없음: none, 자료_부족: missing
  })
}
