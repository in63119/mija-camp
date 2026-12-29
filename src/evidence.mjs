export const busan = 'places-campsites--busan'

// GenRank preserves extraction positions, including gaps after duplicate removal.
// An absent service or response cannot tell us whether a place was mentioned.
export function summarize({ answers, camps, weeks }) {
  const local = camps.filter((c) => c.slug === busan)
  const port = local.find((c) => c.key === '01')
  const rows = []
  answers.forEach((row, index) => {
    if (row.slug !== busan || !weeks.includes(row.week)) return
    const places = row.status === 'ok' ? row.places : []
    const first = places.find((p) => p.rank === 1)
    const facility = first && local.find((c) => c.id === first.id)
    const rank = places.find((p) => p.id === port?.id)?.rank
    const state =
      row.status !== 'ok' ? 'empty' : !places.length ? 'unextracted' : rank ? 'found' : 'absent'
    rows.push({ row, index, first, facility, rank, state })
  })
  const bus = rows.filter((r) => r.row.status === 'ok')
  const firstBlocked = bus.filter((r) => r.facility?.kind === '금지')
  const next = firstBlocked.filter((r) => r.rank > 1)
  return { rows, bus, firstBlocked, next, port }
}

// Keep the question and service constant where possible, including on older weeks.
export function comparisonPair({ rows }, weeks, row) {
  const current = rows.find((r) => r.row === row)
  if (!current?.rank) return
  const i = weeks.indexOf(row.week)
  const other =
    [weeks[i + 1], weeks[i - 1]]
      .map((w) => rows.find((r) => r.row.model === row.model && r.row.week === w))
      .find(Boolean) ?? rows.find((r) => r.row.week === row.week && r !== current)
  if (!other) return
  const peers = rows.filter(
    (r) => r.row.week === row.week && r !== current && r !== other && r.rank && r.rank !== current.rank,
  )
  const peer = peers.find((r) => r.rank === 1) ?? peers[0]
  return { current, other, peer, offset: weeks.indexOf(other.row.week) - i }
}

export function position(entry) {
  if (!entry) return '측정 기록 없음'
  if (entry.state === 'found') return entry.rank + '번째'
  if (entry.state === 'empty') return '답변 없음'
  if (entry.state === 'unextracted') return '추출 장소 없음'
  return '목록에 없음'
}
