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
  '<p class="source-note">GenRank 링크에서 이 질문의 최신 답변을 볼 수 있어요.</p>'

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
    <details><summary>AI 인용 근거 <b>${cites.length}개</b><span class="sr"> ${context}</span></summary>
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
