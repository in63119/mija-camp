// 부산항을 뺀 답변별 분류. 첫 화면과 만석 비교가 함께 쓰므로 순환을 막기 위해 아무것도 import하지 않는다.
export const portKey = '01'

// pass: 후보가 남음, check: 미확인 포함, block: 제한만, only: 부산항뿐,
// unextracted: 답변은 있지만 추출한 장소가 없음, silent: 서비스가 답하지 않음
export function leftOf(row, original, items, matches) {
  if (row.status !== 'ok') return 'silent'
  if (matches.length) return 'pass'
  if (!original.length) return 'unextracted'
  if (!items.length) return 'only'
  return items.some(({ verdict }) => verdict.state === 'check') ? 'check' : 'block'
}

// 답변마다 부산항 ID만 뺀다. 남은 장소의 추출 순번은 다시 매기지 않는다.
export function withoutPort(rows) {
  return rows.map((entry) => {
    const items = entry.items.filter(({ camp }) => camp?.key !== portKey)
    const matches = items.filter(({ verdict }) => verdict.state === 'pass')
    return {
      ...entry,
      originalMatches: entry.matches,
      items,
      matches,
      left: leftOf(entry.row, entry.items, items, matches),
    }
  })
}

// 이미 후보가 없던 답변은 부산항을 빼도 잃은 것이 아니다.
export const lightOf = ({ originalMatches, matches }, removePort) =>
  !originalMatches.length ? 'blank' : removePort && !matches.length ? 'lost' : 'kept'
