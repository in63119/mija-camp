import { boundary } from './boundary.mjs'
import { compareWeeks } from './weekly.mjs'
import { busan, esc, ico, modelName, shortWeek, source } from './view.mjs'
import { kst, periodOf } from './provenance.mjs'

const result = {
  found: '두 자리 후보',
  none: '후보 없음',
  unknown: '확인 필요',
  empty: '답변 없음',
  unextracted: '추출 안 됨',
}

const external = (url, text) =>
  `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`

// 등 하나는 한 답변이다. 같은 줄을 위에서부터 세면 아래 기록과 순서가 같다.
function bulbs(rows) {
  return rows
    .map(({ state }, i) => {
      const half = Math.ceil(rows.length / 2)
      const right = i >= half
      const p = ((right ? i - half : i) + 0.5) / (right ? rows.length - half : half)
      const x = (right ? 432 : 0) + 288 * p
      const y = 3 + 140 * p * (1 - p)
      return `<g data-light="${state}" transform="translate(${x} ${y})">
    <path fill="#1a3043" d="M-3 0h6v9h-6z"/>
    <circle cy="12" r="6.5" fill="#374458" stroke="#a1b2be" stroke-width="1.6"/>
    ${state === 'found' ? '<use href="#trail-bulb"/>' : state === 'unknown' ? '<circle cy="12" r="3" fill="#cde6fe"/>' : ''}
    </g>`
    })
    .join('')
}

export function readings(data, weight) {
  const b = boundary(data, weight)
  const { found, unknown, none, missing, rows, pair, combinations, port } = b
  const total = found + unknown + none
  // 같은 행의 14.9kg 판정과 대조한다. 새 자료에 다른 후보가 등장하면 그만큼만 줄어든다.
  const lost =
    !pair && port
      ? boundary(data, '14.9').rows.filter(
          (entry, i) => entry.state === 'found' && rows[i]?.state !== 'found',
        ).length
      : 0
  const flip = lost ? `14.9kg 때 켜진 불 ${lost}개가 꺼졌어요` : 'GenRank 부산 추천 · 답변 한 건에 불빛 하나'
  const records = rows.map((r) => r.row)
  const { weeks, before, after, compared } = compareWeeks(data, rows)
  const change = compared
    ? `${shortWeek(weeks[0])} 주 ${before.count}건 → ${shortWeek(weeks[1])} 주 ${after.count}건`
    : '직전 주와 비교할 자료가 부족해요'
  const seats = pair
    ? `미자 <strong>${pair[0]}</strong>번 <span>+</span> 친구 <strong>${pair[1]}</strong>번`
    : port
      ? '부산항은 함께 못 가요'
      : '부산항 수칙 확인 필요'
  const verdict = total ? `<strong>${found}</strong> / ${total}건` : '판정 보류'
  const note = `확인 필요 ${unknown} · 후보 없음 ${none}${missing ? ' · 자료 부족 ' + missing : ''}`
  const proof = rows
    .map(({ row, state, items }, i) => {
      const candidates = items.filter(({ verdict }) => verdict.state === 'pass')
      const names = candidates.map(({ place }) => `${place.rank}번째 ${esc(place.name)}`).join(', ')
      return `<details data-record="${state}"><summary><span>${i + 1}. ${esc(shortWeek(row.week))} 주 · ${esc(modelName(row.model))}</span><b>${result[state]}</b></summary>
      ${names ? `<p>두 자리 후보 · ${names}</p>` : ''}
      <p>${items.map(({ place, verdict }) => `${place.rank}번째 ${esc(place.name)} (${{ pass: '후보', check: '확인 필요', block: '제한' }[verdict.state]})`).join(' · ') || result[state]}</p>
      <p>${esc(row.week)} 시작 주 · ${kst(row.at) ?? '측정 시각 미기록'}</p>
      ${external(source(row.slug) + '#model-answers', 'GenRank 최신 답변')}
    </details>`
    })
    .join('')
  const places = port ? port.camp.links.map(([label, url]) => external(url, label)).join(' ') : ''
  const description = pair
    ? `서로 다른 번호를 배정하는 방법은 ${combinations}가지예요. 미자 캠핑카 1~7번과 친구 텐트 1~7·17·18번에서 같은 번호를 뺐어요.`
    : '부산항은 15kg 미만만 받아요. 15kg부터는 두 팀이 함께 갈 수 없어요.'
  return {
    mood: !port ? 'unknown' : pair ? 'together' : 'apart',
    bulbs: bulbs(rows),
    seats,
    verdict,
    note,
    change,
    flip,
    reason: port
      ? pair
        ? `규정상 ${combinations}가지 조합 · 잔여석은 예약처에서`
        : '15kg 미만만 동반 가능 · 두 팀 조합 0가지'
      : '공식 수칙을 다시 확인해 주세요',
    stamp: periodOf(records),
    proof: `<p>${port ? description : '부산항 규정 정보가 없습니다.'} 실제 예약 가능 여부는 예약처에서 확인하세요.</p>
      <div class="trail-links">${places}</div>
      <h3>불빛 하나가 AI 답변 하나예요</h3>
      <p>‘부산 캠핑장 추천해 줘’에서 두 팀이 서로 다른 번호를 쓸 수 있는 곳이 있으면 불을 켜요. 점만 있는 등은 확인이 필요해요. 장소나 답변이 빠진 기록은 판정에서 제외해요.</p>
      <p>${change} · 동일 조건으로 비교 가능한 서비스 ${compared}개</p>
      <p>${periodOf(records)} 시작 주 기준 · 자료 수집 ${kst(data.captured) ?? '시각 미기록'}. 아래는 수집 당시 순서이며 원문 링크는 최신 답변으로 열려요.</p>
      ${proof || '<p>측정 기록이 없습니다.</p>'}`,
  }
}

export function trail(data, scene) {
  const v = readings(data, '14.9')
  return `<section id="trail" data-mood="${v.mood}" aria-labelledby="trail-title">
   <div class="trail-title">
    <p>부산항 힐링야영장 <span>두 팀 예시</span></p>
    <h2 id="trail-title"><em>100g</em> 차이, 같이 갈 수 있을까?</h2>
   </div>
   <div class="trail-card">
    <div class="trail-bay">
     <div class="trail-data"><div>두 자리 후보가 있는 AI 답변 <b id="trail-count">${v.verdict}</b><span id="trail-flip">${v.flip}</span></div>
      <button id="trail-motion" disabled type="button" aria-label="움직임 끄기">${ico('pause')}</button>
     </div>
     ${scene.replace('<!--lights-->', v.bulbs)}
     <div class="trail-caption"><b id="trail-seats">${v.seats}</b><span id="trail-reason">${v.reason}</span></div>
    </div>
    <div class="trail-console">
     <div class="trail-dial"><label for="trail-kg">친구 강아지 체중</label><b><span id="trail-output">14.9</span> kg</b></div>
     <input type="range" min="140" max="160" step="1" value="149" id="trail-kg" disabled aria-valuetext="14.9kg">
     <div class="trail-scale" aria-hidden="true"><span>14kg</span><b>15kg 미만</b><span>16kg</span></div>
     <button type="button" id="trail-step" disabled>100g 더해 보기 <span>→ 15.0kg</span></button>
     <p>미자 11kg · 캠핑카　+　친구 1마리 · 텐트</p>
     <div class="trail-actions">
      <button type="button" data-do="trail-duo" disabled aria-haspopup="dialog">우리 조건으로 친구 초대 ↗</button>
      <a href="#solo">${data.home.id ? '미자 혼자 8번 → 7번' : '내 조건으로 자리 찾기'}</a>
     </div>
    </div>
   </div>
   <div class="trail-source">
    <div class="trail-foot"><span><b id="trail-note">${v.note}</b> <span id="trail-change">${v.change}</span></span>
     ${external(source(busan) + '#model-answers', 'GenRank 최신 원문')}
    </div>
    <details id="trail-log">
     <summary><span>불빛별 근거와 수칙</span> <span id="trail-stamp">${v.stamp}</span></summary>
     <div id="trail-proof">${v.proof}</div>
    </details>
    <button type="button" data-do="live-show" id="trail-live" hidden></button>
   </div>
   <span class="sr" id="trail-say" role="status"></span>
  </section>`
}
