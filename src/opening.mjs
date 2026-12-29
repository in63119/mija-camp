// 첫 화면의 답변 읽기 티켓. view.mjs가 이 파일을 부르므로 여기서는 view.mjs를 import하지 않는다.
import { personal } from './personal.mjs'
import { lightOf, withoutPort } from './port-rows.mjs'

const paw =
  '<svg class="opening-paw" viewBox="0 0 13 12" aria-hidden="true" focusable="false"><path d="M1 3h2v3H1zM4 1h2v3H4zM7 1h2v3H7zM10 3h2v3h-2zM4 6h5v1h1v1h1v3H2V8h1V7h1z"/></svg>'
const arrow =
  '<svg viewBox="0 0 12 11" aria-hidden="true" focusable="false"><path d="M1 4h6V2H6V0h2v1h1v1h1v1h1v1h1v3h-1v1h-1v1H9v1H8v1H6V9h1V7H1z"/></svg>'

// 후보가 없는 것과 읽을 답변이 없는 것을 구분해 적는다.
function message({ first, total, answered }, readable) {
  if (!answered) return ['아직 읽을 답변이 없어요', '답변이 없으면 후보가 있는지도 알 수 없어요.']
  if (!readable) return ['답변에서 추출된 장소가 없어요', '추출된 장소가 없어 후보를 세지 않았어요.']
  if (!total) return ['아직 확인된 후보가 없어요', '0건이 갈 곳이 없다는 뜻은 아니에요.']
  if (total > first) return [`첫 장소만 보면 <em>${total - first}건</em>을 놓쳐요`, '']
  return ['후보가 나온 답변은 첫 장소부터 후보예요', '']
}

// 부산항을 빼 보는 스위치. 불빛은 7번 항구와 같은 답변 순서이고, 값은 부산항을 뺐을 때의 분류다.
// 닫힌 동안 lost도 켜 두는 일은 CSS가 맡는다. 잃을 후보가 없으면 내지 않는다.
function nightSwitch({ rows, total, answered }, weeks) {
  const removed = withoutPort(rows)
  const lights = removed.map((entry) => lightOf(entry, true))
  const lost = lights.filter((kind) => kind === 'lost').length
  if (!total || !lost) return ''
  const after = total - lost
  const countLeft = (kind) => removed.filter(({ left }) => left === kind).length
  const [asks, silent, unextracted] = ['check', 'silent', 'unextracted'].map(countLeft)
  const count = answered === rows.length ? `답변 ${answered}건` : `측정 ${rows.length}건 중 답변 ${answered}건`
  const missing = [silent && `답변 없음 ${silent}건`, unextracted && `추출 장소 없음 ${unextracted}건`].filter(Boolean)
  const result = [
    after
      ? `${lost}건은 부산항 한 곳만 후보였고, ${after}건은 다른 후보가 남아요.`
      : `${lost}건${lost > 1 ? ' 모두' : '은'} 부산항 한 곳만 후보였어요.`,
    asks && `전체 답변 ${answered}건 중 ${asks}건은 직접 문의가 필요해요.`,
    missing.length && `${missing.join(', ')}.`,
  ]
  const swap = (lit, out) => `<span class="when-lit">${lit}</span> <span class="when-out">${out}</span>`
  const summary = [
    `<span class="switch-kicker">부산 AI ${count} · ${weeks}주</span>`,
    `<strong class="switch-head">${swap(`후보가 있는 답변 ${total}건`, `부산항을 빼면 ${after}건`)}</strong>`,
    `<span class="switch-grid" aria-hidden="true">${lights.map((kind) => `<i data-light="${kind}"><span></span></i>`).join('')}</span>`,
    `<span class="switch-act">${swap('부산항 빼보기', '다시 켜기')}</span>`,
    '<span class="switch-caption">불빛 하나는 후보가 있는 답변 한 건 · 만석 가정</span>',
  ]
  // 조각 사이의 공백은 보조기술이 문구를 붙여 읽지 않게 한다.
  return `<details class="night-switch"><summary>${summary.join(' ')}</summary><p class="switch-result">${result.filter(Boolean).join(' ')}</p></details>`
}

export function opening(data, profile) {
  const result = personal(data, profile)
  const { rows, first, total, unique, answered } = result
  const missing = rows.filter(({ state }) => state === 'unextracted').length
  const readable = answered - missing
  const [headline, reason] = message(result, readable)
  const onlyPort = unique === 1 && rows.every(({ matches }) => matches.every(({ camp }) => camp.key === '01'))
  const places = onlyPort ? '부산항 한 곳' : unique + '곳'
  const title = total > first ? `답변 ${total}건, 후보는 <em>${places}</em>` : headline
  const count =
    answered === rows.length ? `답변 ${answered}건` : `측정 ${rows.length}건 중 답변 ${answered}건`
  const note = [reason, readable && missing ? `장소가 추출되지 않은 답변 ${missing}건이 있어요.` : '']
    .filter(Boolean)
    .join(' ')
  // weeks는 최신 주가 먼저다.
  const period = [data.weeks.at(-1), data.weeks[0]].map((week) => week.replaceAll('-', '.')).join('~')
  const step = (kind, label, n, unit) =>
    `<span class="opening-step is-${kind}"><span class="opening-label">${label}</span> <span class="opening-count">${
      readable ? `<b>${n}</b><span class="opening-unit">${unit}</span>` : '<b>–</b>'
    }</span></span>`
  // 첫 장면에서 결말을 미리 말하지 않는다. 요약은 펼쳐 보고 원래 답변은 바로 열 수 있다.
  return `<div class="opening">${nightSwitch(result, data.weeks.length)}
    <button type="button" class="opening-ticket" data-do="personal" aria-haspopup="dialog">
      <span class="opening-head"><span class="opening-source">${paw} 최근 ${data.weeks.length}주 부산 ${count} · 규정상 후보</span>
        <strong>${readable ? 'AI가 고른 곳, 우리 개도 갈 수 있을까?' : headline}</strong>
      </span>
      <span class="opening-go"><span>답변별로 보기</span>${arrow}</span>
    </button>
    <div class="ticket-foot">
      <details><summary>판정 요약</summary>
        <strong class="opening-title">${title}</strong>
        <span class="opening-steps">${step('first', '첫 장소만', first, '건')} ${step('all', '끝까지 읽으면', total, '건')} ${step('unique', '겹친 곳 빼면', unique, '곳')}</span>
        ${total > first ? `<p>${headline}</p>` : ''}
        ${note ? `<p>${note}</p>` : ''}
      </details>
      <span class="opening-period">측정 주 ${period}</span>
      <a href="https://www.genrank.com/ko-kr/q/places-campsites--busan#model-answers" target="_blank" rel="noopener noreferrer">GenRank.com ↗</a>
    </div>
  </div>`
}
