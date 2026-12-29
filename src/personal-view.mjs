import { othersCard } from './arrival.mjs'
import { busan } from './evidence.mjs'
import { personal } from './personal.mjs'
import { provenance, recordSource, sourceNote } from './provenance.mjs'
import { dogName, namesOf } from './remember.mjs'
import { button, esc, gpt, ico, link, modelName, portEdge, shortWeek, source, stateName } from './view.mjs'
import { weeklyCard } from './weekly.mjs'

export const personalTitle = '우리 개라면 어디까지 읽을까?'
export const personalShell =
  '<div class="personal" id="personal-body"></div><p class="sr" role="status" id="personal-status"></p>'

const weights = ['8', '8.1', '10']
const exampleWhy = {
  8: '8kg은 두 곳 모두 후보예요.',
  8.1: '8.1kg은 8kg을 넘어 화명이 빠져요.',
  10: '10kg이면 삼락도 체중 기준을 넘어요.',
}
// 예시는 사용자의 반려견이 아니므로 이름을 빼고 미자로 보여 준다.
export const exampleProfile = ({ names, ...profile }, kg) => ({
  ...profile,
  weights: [kg],
  height: '',
  gear: 'tent',
})

// 100g 차이가 드러나는 답변: 삼락(06)과 화명(07)이 함께 나온 가장 최근 GPT 답변.
export function exampleAnswer({ answers, camps, weeks }) {
  const ids = ['06', '07'].map((key) => camps.find((c) => c.slug === busan && c.key === key)?.id)
  for (const week of weeks) {
    const index = answers.findIndex(
      (r) =>
        r.slug === busan &&
        r.week === week &&
        r.model === gpt &&
        r.status === 'ok' &&
        ids.every((id) => r.places.some((p) => p.id === id)),
    )
    if (index >= 0) return index
  }
}

export function describe(profile) {
  const { weights: kg, gear, vehicle, height, length } = profile
  const each = namesOf(profile).map((name, i) => (name ? `${name} ${kg[i]}` : kg[i]))
  const dogs =
    kg.length === 1 ? `${dogName(profile)} ${kg[0]}kg` : `${kg.length}마리 ${each.join('·')}kg`
  const camper = gear === 'camper'
  return [
    dogs,
    camper ? (vehicle === 'caravan' ? '카라반' : '캠핑카') : '텐트',
    kg.length === 1 && height && `체고 ${height}cm`,
    camper && length && `전장 ${length}m`,
  ]
    .filter(Boolean)
    .join(' · ')
}

const label = ({ row }) => `${modelName(row.model)} · ${shortWeek(row.week)} 주`
const missing = {
  empty: '이 주에는 서비스의 답변이 없어요.',
  unextracted: '답변에서 장소를 추출하지 못했어요.',
  unknown: '확정된 후보는 없고, ‘확인 필요’인 곳이 있어요.',
  unverified: '확정된 후보는 없고, 수칙을 대조하지 않은 미검증 장소가 있어요.',
  none: '이 답변에 나온 곳은 모두 이 조건에서 제한돼요.',
}
// 후보가 하나도 없을 때 다음 행동.
const advice = {
  empty: '장소가 나온 답변이 없어 대조하지 못했어요.',
  unknown: '예약하지 말고 표의 ‘확인’ 칸에서 ‘확인 필요’인 곳을 찾아 먼저 문의하세요.',
  unverified:
    '표의 ‘미검증’ 칸에는 아직 수칙을 대조하지 않은 곳이 있어요. 예약하지 말고 운영사에 먼저 문의하세요.',
  none: '답변에 나온 곳이 모두 이 조건에서 제한돼요.',
}
const unresolved = (items) =>
  items.some(({ camp, verdict }) => camp && verdict.state === 'check')
    ? 'unknown'
    : items.some(({ camp }) => !camp)
      ? 'unverified'
      : items.length
        ? 'none'
        : 'empty'
const kindOf = ({ state, items }) => (['unknown', 'none'].includes(state) ? unresolved(items) : state)
// 본 화면과 같은 이름을 쓴다.
const nameOf = ({ place, camp }) => camp?.name ?? place.name
const finding = (entry) =>
  entry.matches.length
    ? '후보 ' + entry.matches.map((item) => `${item.place.rank}번째 ${nameOf(item)}`).join(', ')
    : missing[kindOf(entry)]

function table(data, rows, selected) {
  const models = [...new Set(rows.map((r) => r.row.model))]
  const dates = [...data.weeks].reverse()
  const short = { empty: '무응답', unextracted: '미추출', unknown: '확인', unverified: '미검증', none: '–' }
  const cell = (model, week) => {
    const entry = rows.find((r) => r.row.model === model && r.row.week === week)
    if (!entry) return '<td><span aria-label="측정 기록 없음">·</span></td>'
    return `<td>${button(
      'answer:' + entry.index,
      entry.matches[0]?.place.rank ?? short[kindOf(entry)],
      entry.state === 'none' ? 'absent' : entry.state,
      `${week} 주 ${modelName(model)} · ${finding(entry)}`,
      `aria-pressed="${entry === selected}"`,
    )}</td>`
  }
  return `<table class="rank-table personal-table">
    <caption>첫 후보가 나온 순서 <span>– 모두 제한</span></caption>
    <thead><tr><th scope="col">서비스</th>${dates.map((w) => `<th scope="col">${shortWeek(w)}</th>`).join('')}</tr></thead>
    <tbody>${models.map((m) => `<tr><th scope="row">${esc(modelName(m))}</th>${dates.map((w) => cell(m, w)).join('')}</tr>`).join('')}</tbody>
  </table>`
}

// 첫 링크는 수칙 줄에 이미 있어 나머지만 잇는다.
const moreLinks = ({ links }) =>
  links.length > 1
    ? `<small class="place-sources">${links
        .slice(1)
        .map(([text, url]) => link(text, url))
        .join(' ')}</small>`
    : ''

function placeRow(item, i, example, profile) {
  const { place, camp, verdict } = item
  const { state, reason } = verdict
  const name = nameOf(item)
  const go =
    state === 'pass' && !example
      ? button(
          'go:' + i,
          (camp.key === '01' ? '7번 보기 ' : '이 장소 보기 ') + ico('arrow'),
          'go-place',
          `${name} ${camp.key === '01' ? '7번 보기' : '이 장소 보기'}`,
        )
      : ''
  return `<li class="${state}${camp ? '' : ' unverified'}">
    <span class="ordinal">${place.rank}번째</span>
    <div><b>${esc(name)}</b> <span class="rule">${ico(state)} ${camp ? stateName[state] : '미검증'}</span>
    <p>${esc(reason)}</p>
    ${camp ? `${portEdge(camp, profile, state)}<small>${link(camp.name + ' 수칙', camp.links[0][1])} ${esc(camp.checked)} 확인</small>${moreLinks(camp)}` : ''}</div>
    ${go}
  </li>`
}

// weekly: 주간 비교에서 펼쳐 둔 항목, from: 주간 비교의 근거 버튼으로 연 답변
export function personalBody(data, profile, { index, example, weekly, from }) {
  const active = example ? exampleProfile(profile, example) : profile
  const result = personal(data, active)
  const { rows, first, total, unique, answered } = result
  const entry = rows.find((r) => r.index === index) ?? rows[0]
  const condition = describe(active)
  const silent = rows.length - answered
  const examples = weights
    .map((kg) =>
      button(
        'example:' + kg,
        `<b>${kg}kg</b> <small>${personal(data, exampleProfile(profile, kg)).total}건</small>`,
        '',
        '',
        `aria-pressed="${kg === example}"`,
      ),
    )
    .join('')
  const html = `<div class="personal-condition${example ? ' is-example' : ''}">
    <p id="personal-condition" tabindex="-1"><span class="personal-mode">${example ? '예시' : '내 조건'}</span> <b>${esc(condition)}</b></p>
    <div class="personal-actions">${
      example
        ? button('personal-mine', '내 조건 복귀', 'light') +
          button('personal-apply', '예시 적용', 'primary')
        : button('personal-edit', ico('edit') + ' 조건 직접 변경', 'light')
    }</div>
  </div>
  <div class="personal-summary">
    <p class="hint personal-basis">반려견 조건 없이 물은 부산 캠핑장 답변 ${rows.length}건</p>
    <div class="personal-score">
      <p class="score-first"><small>첫 장소만 보면</small> <b>${first}</b>건</p>${ico('arrow')}
      <p class="score-total"><small>끝까지 읽으면</small> <b>${total}</b>건</p>
    </div>
    <p class="score-unique">답변 ${answered}건 중 후보가 있는 답변 수 · 서로 다른 후보 <b>${unique}</b>곳${silent ? ` · 무응답 ${silent}건` : ''} · ${link('질문 원문', source(busan))}</p>
    ${recordSource('부산', rows.map(({ row }) => row))}
    ${total ? '' : `<p class="personal-none">확정된 후보가 없어요. ${advice[unresolved(rows.flatMap((r) => r.items))]} 입력이 실제와 다르면 조건을 고쳐 주세요.</p>`}
    <div class="personal-examples" role="group" aria-label="텐트와 한 마리 체중 예시"><span>텐트와 반려견 한 마리 · 100g 차이</span>${examples}</div>
    <p class="hint personal-rule">삼락 10kg 미만 · 화명 8kg 이하${example ? ` — ${exampleWhy[example]}` : ''}</p>
  </div>
  ${weeklyCard(data, rows, weekly)}
  ${othersCard(data, active, rows, { example, open: weekly })}
  <p class="personal-now"><b>${example ? '예시 · ' : ''}${esc(label(entry))}</b> ${esc(finding(entry))}
    <span class="personal-jumps">${button('jump:evidence', '근거 보기', 'light')}${!example && entry.matches.length ? button('jump:candidate', '첫 후보 보기', 'light') : ''}</span></p>
  <div class="personal-records">${table(data, rows, entry)}</div>
  <section class="personal-answer" aria-labelledby="personal-answer-title">
    <div class="line"><h3 id="personal-answer-title" tabindex="-1">${esc(label(entry))}</h3>${button('jump:table', '표로 돌아가기', 'light')}</div>
    ${from === entry.index ? `<div class="weekly-return">${button('weekly-back', '주간 비교로 돌아가기', 'light')}</div>` : ''}
    <p>측정 주 ${esc(entry.row.week)} · 장소 ${entry.items.length}곳 중 후보 ${entry.matches.length}곳 · ${link('출처 GenRank.com', source(busan))}</p>
    ${provenance(entry.row)}
    ${sourceNote}
    ${example && entry.matches.length ? '<p class="hint">예시예요. ‘예시 적용’을 누르면 후보로 이동할 수 있어요.</p>' : ''}
    ${
      entry.items.length
        ? `<ol class="personal-places">${entry.items.map((item, i) => placeRow(item, i, example, active)).join('')}</ol>`
        : `<p class="empty-answer">${missing[kindOf(entry)]}</p>`
    }
  </section>
  <p class="hint">AI 답변을 현재 수칙과 대조했어요. 순서는 원래 추출 순번이라 빈 번호가 있을 수 있어요. 규정상 후보는 빈자리를 뜻하지 않아요.</p>`
  return {
    html,
    status: `${example ? '예시' : '내 조건'} ${condition}. 첫 장소만 보면 ${first}건, 끝까지 읽으면 ${total}건. ${label(entry)}. ${finding(entry)}`,
  }
}
