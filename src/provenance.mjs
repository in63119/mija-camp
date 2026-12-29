// view.mjs가 이 파일을 쓴다. 순환을 막으려고 여기서는 아무것도 import하지 않는다.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const shortWeek = (week) => esc(week.slice(5).replace('-', '.')) + ' 주'

// 시간대가 적힌 ISO 시각만 KST로 바꾼다. 읽을 수 없으면 null이다.
export function kst(iso) {
  const time = /T.+(?:Z|[+-]\d\d:\d\d)$/.test(iso) ? Date.parse(iso) : NaN
  if (Number.isNaN(time)) return null
  const local = new Date(time + 9 * 36e5).toISOString()
  return `${local.slice(0, 10).replaceAll('-', '.')} ${local.slice(11, 16)} KST`
}

// 수집할 때 거른 링크도 화면에 내기 전에 다시 확인한다.
export function citationsOf({ citations }) {
  const safe = new Map()
  for (const raw of Array.isArray(citations) ? citations : []) {
    let url
    try {
      url = new URL(raw)
    } catch {
      continue
    }
    const host = url.hostname.replace(/\.$/, '')
    if (url.protocol !== 'https:' || url.username || url.password) continue
    if (/(^|\.)genrank\.com$/.test(host)) continue
    safe.set(url.href, host.replace(/^www\./, ''))
  }
  return [...safe].map(([href, host]) => ({ href, host }))
}

export const sourceNote =
  '<p class="source-note">GenRank에서 최신 주의 ‘AI별 답변’ → ‘답변 전문 보기’를 누르세요. 지난주는 아래 수집 기록에서 확인해요.</p>'

const dotted = (week) => esc(week.replaceAll('-', '.'))

// 수집 당시 추출한 순번과 이름을 그대로 적는다. 빈 순번을 다시 매기지 않는다.
// only: 비교 대상 시설 ID 목록. 없으면 추출한 장소를 모두 적는다.
function capturedPlaces({ status, places }, only = null) {
  if (status !== 'ok') return '답변 없음'
  if (!Array.isArray(places) || !places.length) return '추출 장소 없음'
  const shown = only ? places.filter(({ id, rank }) => only.includes(id) && rank > 0) : places
  if (!shown.length) return '비교 대상 미등장'
  return [...shown]
    .sort((a, b) => a.rank - b.rank)
    .map(({ rank, name }) => `<span>${esc(rank)}번째 ${esc(name)}</span>`)
    .join(' ')
}

// 실제로 측정한 주만 센다. 해가 바뀌어도 구분되도록 연도를 항상 적는다.
export function periodOf(rows) {
  const weeks = [...new Set(rows.map(({ week }) => week))].sort()
  if (!weeks.length) return '측정 기록 없음'
  return weeks.length === 1
    ? `${dotted(weeks[0])} 주`
    : `${dotted(weeks[0])}~${dotted(weeks.at(-1))} · ${weeks.length}주`
}

function capturedRow(row, full, focused, only) {
  const cites = citationsOf(row)
  const links = cites.map(
    ({ href, host }, i) =>
      `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${i + 1}. ${esc(host)} <span aria-hidden="true">↗</span><span class="sr"> AI 인용 · ${dotted(row.week)} 주 · 새 탭</span></a>`,
  )
  return `<div class="record-row">
      <p><b>${focused ? '표시한 답변 · ' : ''}${dotted(row.week)} 주 · ${esc(row.model)}</b></p>
      <p>측정 ${kst(row.at) ?? '시각 기록 없음'} · 방법론 ${esc(row.method || '기록 없음')}</p>
      <p class="captured">${capturedPlaces(row, only)}</p>
      <p>AI 인용 링크 ${cites.length}개</p>${full && links.length ? `<div class="record-links">${links.join('')}</div>` : ''}
    </div>`
}

// 수치 옆에 두는 지역·기간·최신 질문 링크와 저장된 요약 기록.
// url: 가까이에 같은 질문 링크가 있으면 생략한다. focus: 화면에 표시한 답변이며 인용 링크까지 보여 준다.
// only: 비교 대상 시설 ID만 보여 줄 때 넘긴다.
// 답변·장소 목록의 li 스타일과 섞이지 않도록 목록 태그를 쓰지 않는다.
export function recordSource(region, rows, { url = '', focus = null, only = null } = {}) {
  const answered = rows.filter(({ status }) => status === 'ok').length
  const ordered = [...rows].sort(
    (a, b) => (b === focus) - (a === focus) || b.week.localeCompare(a.week),
  )
  const context = `${esc(region)} ${periodOf(rows)}`
  const title = `수집 당시 기록<span class="sr"> ${context}</span>`
  // 울산 카드는 그 자체가 details라 안쪽 기록은 summary 대신 버튼으로 연다. 여닫기는 client.mjs가 한다.
  const [head, tail] = only
    ? [
        `<button type="button" class="record-toggle" data-do="near-record" aria-expanded="false" aria-controls="near-records"><span class="record-mark" aria-hidden="true">▸</span> ${title}</button><div id="near-records" hidden>`,
        '</div>',
      ]
    : [`<details><summary>${title}</summary>`, '</details>']
  return `<div class="record-source">
    <p><b>${esc(region)}</b> ${periodOf(rows)}${rows.length ? ` · 측정 ${rows.length}건 중 답변 ${answered}건` : ''}</p>
    ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(region)} 최신 질문 · GenRank.com <span aria-hidden="true">↗</span></a>` : ''}
    ${
      rows.length
        ? `${head}
      <p>측정 당시 추출 순서예요. GenRank에서 최신 주의 ‘AI별 답변’ → ‘답변 전문 보기’를 눌러 원문을 확인하세요.${only ? ' 장소는 비교 대상 시설만 당시 순번으로 적었어요.' : ''}</p>
      ${ordered.map((row) => capturedRow(row, rows.length === 1 || row === focus, rows.length > 1 && row === focus, only)).join('')}${tail}`
        : ''
    }
  </div>`
}

// 선택한 답변 하나의 측정 정보와 AI가 인용한 사이트.
export function provenance(row, label = '') {
  const cites = citationsOf(row)
  const context = esc(label || [row.week && row.week + ' 주', row.model].filter(Boolean).join(' · '))
  const list = cites.map(
    ({ href, host }, i) =>
      `<li><a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${i + 1}. ${esc(host)} <span aria-hidden="true">↗</span><span class="sr"> ${context} · 새 탭</span></a></li>`,
  )
  return `<div class="provenance">
    <p class="provenance-meta">${label ? `<b>${esc(label)}</b> ` : ''}<span>측정 ${kst(row.at) ?? '시각 기록 없음'}</span> <span>모델 ${esc(row.model)}</span> <span>방법론 ${esc(row.method || '기록 없음')}</span></p>
    <details><summary>AI 인용 근거 <b>${cites.length}개</b><span class="sr"> ${context}</span> <span>· 당시 장소 순서</span></summary>
      <p class="captured"><b>수집 당시 장소 순서${row.week ? ` · ${dotted(row.week)} 주` : ''}</b> ${capturedPlaces(row)}</p>
      ${
        cites.length
          ? `<p>이 답변에서 AI가 인용한 사이트예요. 직접 대조한 공식 수칙과는 별개예요.</p><ol>${list.join('')}</ol>`
          : '<p>이 답변에는 열 수 있는 인용 링크 기록이 없어요. 공식 수칙은 장소별 안내에서 확인하세요.</p>'
      }
    </details>
  </div>`
}

const refreshes = new Map([
  ['ok', ['갱신 완료', '']],
  ['failed', ['갱신 실패', '이전에 저장한 자료를 보여 드려요. 다음 갱신 후 다시 열어 주세요.']],
  ['pending', ['측정 대기', '새 측정 자료를 기다리고 있어요. 지금은 저장된 자료를 보여 드려요.']],
  // 새 자료를 받았지만 사용자가 아직 적용하지 않았다.
  ['offered', ['새 자료 있음', '지금은 이전 자료를 보여 드려요. 화면 맨 아래에서 새 자료를 적용할 수 있어요.']],
])

// 실패나 대기를 알리는 중에도 적용할 새 자료가 있다.
const alsoOffered = (refresh) => Boolean(refresh?.offered) && refresh.state !== 'offered'

// 접힌 카드에서도 보일 짧은 상태. 알릴 일이 없으면 빈 문자열이다.
export const refreshFlag = ({ refresh }) =>
  ['failed', 'pending', 'offered'].includes(refresh?.state)
    ? refreshes.get(refresh.state)[0] + (alsoOffered(refresh) ? ' · 새 자료 있음' : '')
    : ''

export function refreshStatus(data, week = data.weeks[0]) {
  const known = refreshes.get(data.refresh?.state)
  const saved = kst(data.captured) ?? '기록 없음'
  const latest = data.weeks[0]
  const parts = [
    `표시 주차 ${shortWeek(week)}`,
    week !== latest && `저장된 최신 주차 ${shortWeek(latest)}`,
    // 새 자료가 따로 있으면 화면 자료의 시각은 마지막 성공이 아니다.
    `${known && !data.refresh.offered ? '마지막 성공' : '저장 시각'} ${saved}`,
    known && `최근 시도 ${kst(data.refresh.attempted) ?? '기록 없음'}`,
    known?.[1],
    known && alsoOffered(data.refresh) && '새 자료 있음 · 화면 맨 아래에서 적용할 수 있어요.',
  ].filter(Boolean)
  return `<p class="refresh-status${known ? ' is-' + data.refresh.state : ''}">${known ? `<b>${known[0]}</b> ` : ''}${parts.map((text) => `<span>${text}</span>`).join(' ')}</p>`
}
