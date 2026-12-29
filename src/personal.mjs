import { summarize } from './evidence.mjs'
import { evaluate } from './rules.mjs'

const unverified = () => ({
  state: 'check',
  title: '확인이 필요해요',
  reason: '운영 규정을 확인하지 않은 장소예요. 예약 전에 직접 문의하세요.',
})

// 같은 시설은 가장 앞선 순번만 남긴다. 순번은 다시 매기지 않는다.
function distinct(places) {
  const best = new Map()
  for (const place of places) {
    const seen = best.get(place.id)
    if (!seen || place.rank < seen.rank) best.set(place.id, place)
  }
  return [...best.values()].sort((a, b) => a.rank - b.rank)
}

function stateOf(row, items, matches) {
  if (row.status !== 'ok') return 'empty'
  if (!items.length) return 'unextracted'
  if (matches.length) return 'found'
  // 미검증·확인 필요가 하나라도 있으면 '없음'으로 단정하지 않는다.
  return items.some((item) => item.verdict.state === 'check') ? 'unknown' : 'none'
}

// 답변에 나온 장소를 한 사람의 조건으로 다시 판정한다. data = { answers, camps, weeks }
export function personal(data, profile) {
  // 호출마다 새로 만들어 다른 프로필의 판정과 섞이지 않는다.
  const judged = new Map()
  const judge = (slug, id) => {
    const key = JSON.stringify([slug, id])
    if (!judged.has(key)) {
      const camp = data.camps.find((c) => c.slug === slug && c.id === id)
      judged.set(key, { camp, verdict: camp ? evaluate(camp.key, profile, null) : unverified() })
    }
    return judged.get(key)
  }
  const rows = summarize(data).rows.map(({ index, row }) => {
    const places = row.status === 'ok' ? distinct(row.places) : []
    const items = places.map((place) => ({ place, ...judge(row.slug, place.id) }))
    const matches = items.filter((item) => item.verdict.state === 'pass')
    return { index, row, items, matches, state: stateOf(row, items, matches) }
  })
  return {
    rows,
    first: rows.filter((r) => r.matches.some((m) => m.place.rank === 1)).length,
    total: rows.filter((r) => r.matches.length).length,
    unique: new Set(rows.flatMap((r) => r.matches.map((m) => m.camp.id))).size,
    answered: rows.filter((r) => r.row.status === 'ok').length,
  }
}
