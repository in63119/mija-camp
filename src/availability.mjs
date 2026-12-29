// 부산항 만석을 가정한 비교. 실제 잔여석은 조회하지 않고, 넘겨받은 프로필도 바꾸지 않는다.
import { nightBridge } from './port-art.mjs'
import { alternatives } from './arrival.mjs'
import { busan } from './evidence.mjs'
import { measuredText, nearby, needsVehicle, pendingLabel, ranges } from './near.mjs'
import { personal } from './personal.mjs'
import { describe, exampleProfile } from './personal-view.mjs'
import { lightOf, portKey, withoutPort } from './port-rows.mjs'
import { kst, periodOf, recordSource } from './provenance.mjs'
import { evaluate } from './rules.mjs'
import { button, esc, ico, link, modelName, shortWeek, source } from './view.mjs'

export { withoutPort }

const seat = 7
export const exampleWeights = ['8', '8.1', '10']

// 확인이 필요한 시설. 수칙을 대조한 곳을 먼저, 자주 나온 순서로 둔다.
function pendingOf(rows) {
  const found = new Map()
  for (const { row, items } of rows)
    for (const { place, camp, verdict } of items) {
      if (verdict.state !== 'check') continue
      const seen = found.get(place.id)
      const latest = !seen || row.week > seen.row.week ? { row, place, camp, verdict } : seen
      found.set(place.id, { ...latest, count: (seen?.count ?? 0) + 1 })
    }
  return [...found.values()].sort((a, b) => Boolean(b.camp) - Boolean(a.camp) || b.count - a.count)
}

export function availability(data, profile) {
  const { rows: original, first, total, unique, answered } = personal(data, profile)
  const rows = withoutPort(original)
  const tally = { pass: 0, check: 0, block: 0, only: 0, unextracted: 0, silent: 0 }
  for (const { left } of rows) tally[left]++
  const sites = evaluate(portKey, profile, null)
    .sites.filter(({ state }) => state === 'pass')
    .map(({ n }) => n)
  return {
    first,
    total,
    unique,
    answered,
    rows,
    tally,
    after: tally.pass,
    spots: alternatives(rows),
    pending: pendingOf(rows),
    seats: sites.filter((n) => n !== seat),
  }
}

// 부산항을 뺐을 때 두 조건의 첫 후보가 서로 다른 답변. 그런 답변이 있는 가장 최근 주만 준다.
// dropped: 이전 첫 후보를 바뀐 조건으로 다시 판정한 결과
export function firstShifts(data, from, to) {
  const [before, after] = [from, to].map((profile) => withoutPort(personal(data, profile).rows))
  const found = before.flatMap(({ index, row, matches: [one] }, i) => {
    const [other] = after[i].matches
    if (!one || !other || one.place.id === other.place.id) return []
    const dropped = after[i].items.find(({ place }) => place.id === one.place.id)
    return [{ index, row, from: one, to: other, dropped }]
  })
  const latest = found
    .map(({ row }) => row.week)
    .sort()
    .at(-1)
  return found.filter(({ row }) => row.week === latest)
}

const tallyText = {
  pass: '다른 후보 있음',
  check: '미확인 포함',
  block: '제한만',
  only: '부산항만 있었음',
  unextracted: '추출된 장소 없음',
  silent: '답변 없음',
}

// 답하지 않은 측정이 있으면 측정 수와 답변 수를 나눠 적는다.
const countOf = ({ rows, answered }) =>
  answered === rows.length ? `부산 답변 ${answered}건` : `부산 측정 ${rows.length}건 중 답변 ${answered}건`

// 장소를 읽을 수 있는 답변 수. 0이면 후보 0건이 아니라 비교할 자료가 없는 것이다.
const readableOf = ({ answered, tally }) => answered - tally.unextracted

// 임시 비교를 판정으로 바꾼다. 본문, 항구 불빛, 상태 안내가 같은 결과를 쓴다.
function compare(data, profile, { scope = 'port', kg = null } = {}) {
  const example = kg !== null
  const active = example ? exampleProfile(profile, kg) : profile
  const state = availability(data, active)
  const whole = scope === 'port'
  const removed = whole || !state.seats.length
  return {
    example,
    active,
    state,
    whole,
    removed,
    after: removed ? state.after : state.total,
    condition: describe(active),
    premise: whole ? '부산항 전체를 뺀다면' : 'A7만 마감이라면',
  }
}

const noCandidate = (state) =>
  !state.answered ? '아직 답변이 없어요' : !readableOf(state) ? '추출된 장소가 없어요' : '확인된 후보가 없어요'

const statusOf = ({ example, state, after, condition, premise }) =>
  `${example ? '예시' : '내 조건'} ${condition}. ${
    readableOf(state) ? `${premise} 후보가 있는 답변 ${state.total}건에서 ${after}건` : noCandidate(state)
  }.`

function harborTitle({ state, whole, after }, opened) {
  const { total } = state
  if (!total) return noCandidate(state)
  if (!opened) return `후보가 있는 답변 ${total}건`
  if (after === total) return `${whole ? '부산항을 빼도' : 'A7만 마감이면'} ${total}건 그대로`
  return `${whole ? '부산항을 빼면' : 'A7만 마감이면'} ${after}건`
}

function harborNote({ state, whole, removed, after }, opened) {
  const { rows, total, seats, tally } = state
  const asks = opened && removed ? tally.check : rows.filter((entry) => entry.state === 'unknown').length
  const ask = asks ? `전체 답변 ${state.answered}건 중 ${asks}건은 직접 문의가 필요해요.` : ''
  const lines = []
  if (!readableOf(state)) lines.push('비교를 보류했어요.')
  else if (!total) lines.push(ask || '부산항을 빼도 달라지지 않아요.')
  else if (!opened) lines.push('불빛 하나가 후보 있는 답변 한 건이에요. 만석은 가정이에요.')
  else if (!removed) lines.push(`부산항에 규정상 후보 자리가 ${seats.length}면 더 있어요.`)
  else {
    if (!whole) lines.push('부산항에 다른 후보 자리가 없어요.')
    if (!after) lines.push('후보가 모두 부산항뿐이었어요.', ask)
    else if (after < total) lines.push(`${total - after}건은 부산항이 유일한 후보였어요.`)
    else lines.push(`후보가 있던 ${total}건 모두 다른 후보가 남아요.`)
  }
  const missing = [
    tally.silent && `답변 없음 ${tally.silent}건`,
    tally.unextracted && `추출 장소 없음 ${tally.unextracted}건`,
  ].filter(Boolean)
  if (missing.length) lines.push(missing.join(', ') + '.')
  return lines.filter(Boolean).join(' ')
}

// 접힌 비교의 항구 불빛. selected: 열린 비교의 임시 상태, 닫혀 있으면 null이다.
// 화면은 이 값으로 문구와 불빛 속성만 고쳐, 처음 그린 요소를 그대로 둔다.
export function harborState(data, profile, selected = null) {
  const opened = selected !== null
  const result = compare(data, profile, selected ?? {})
  const { state, example, removed } = result
  const { rows, answered, total } = state
  const count = answered === rows.length ? `답변 ${answered}건` : `측정 ${rows.length}건 중 답변 ${answered}건`
  const title = harborTitle(result, opened)
  return {
    kicker: `${example ? `예시 텐트 ${selected.kg}kg • ` : ''}부산 AI ${count} • ${data.weeks.length}주`,
    title,
    lights: rows.map((entry) => lightOf(entry, opened && removed)),
    note: harborNote(result, opened),
    action: total ? (opened ? '원래대로' : '부산항 빼보기') : opened ? '비교 접기' : '비교 보기',
    status: opened ? statusOf(result) : `비교를 닫았어요. 내 조건으로 ${title}.`,
  }
}

function harborMarkup({ kicker, title, lights, note, action }) {
  const grid = lights.map((kind) => `<i data-light="${kind}"><span></span></i>`).join('')
  // 조각 사이의 공백은 보조기술이 문구를 붙여 읽지 않게 한다.
  return `<span class="harbor">${[
    `<span class="harbor-kicker">${esc(kicker)}</span>`,
    `<strong class="harbor-title">${esc(title)}</strong>`,
    `<span class="harbor-grid" aria-hidden="true">${grid}</span>`,
    nightBridge,
    `<span class="harbor-note">${esc(note)}</span>`,
    `<span class="harbor-action">${esc(action)}</span>`,
  ].join(' ')}</span>`
}

// 구멍 하나가 측정 한 건이다.
function punches(state, removePort) {
  const { rows, total, answered } = state
  const readable = readableOf(state)
  if (!readable) return `<p class="punch-empty">${answered ? '추출된 장소가 없어 비교를 보류했어요.' : '아직 답변이 없어 비교할 수 없어요.'}</p>`
  const lost = removePort ? total - state.after : 0
  const lead = !total ? '이 조건으로 확인한 후보가 없어요'
    : lost === total ? `후보가 나온 ${lost}건 모두 부산항뿐이에요`
    : lost ? `부산항만 후보였던 답변 ${lost}건이 빠져요`
    : '후보가 있던 모든 답변에 후보가 남아요'
  const marks = rows.map((entry, i) => `<i class="punch-${lightOf(entry, removePort)}" style="--n:${i}"></i>`).join('')
  const legend = [
    total > lost && `남음 ${total - lost}`,
    lost && `제외 ${lost}`,
    answered > total && `기존 후보 없음 ${answered - total}`,
    rows.length > answered && `무응답 ${rows.length - answered}`,
  ].filter(Boolean)
  return `<div class="punches"><b>${lead}</b><div aria-hidden="true">${marks}</div>
    <small>부산 측정 ${rows.length}건 · ${legend.join(' · ')}</small>
    ${!state.after && removePort && state.tally.check ? `<small class="punch-check">전체 답변 ${answered}건 중 미확인 항목이 있는 ${state.tally.check}건은 직접 문의가 필요해요.</small>` : ''}</div>`
}

function breakdown(state) {
  const { rows, answered, tally, after } = state
  const kinds = Object.keys(tallyText).filter((kind) => tally[kind])
  const cells = kinds.flatMap((kind) => Array(tally[kind]).fill(`<i class="is-${kind}"></i>`)).join('')
  return `<div class="soldout-cells" aria-hidden="true">${cells}</div>
    ${answered === rows.length ? '' : `<p>${countOf(state)}</p>`}
    <ul class="soldout-tally" aria-label="${countOf(state)}, 부산항을 뺀 결과">${kinds
      .map((kind) => `<li><i class="is-${kind}" aria-hidden="true"></i>${tallyText[kind]} <b>${tally[kind]}건</b></li>`)
      .join('')}</ul>
    ${!after && tally.check ? '<p>0건은 확정된 후보가 없다는 뜻이에요. 미확인 장소까지 갈 수 없다고 판단한 것은 아니에요.</p>' : ''}`
}

const official = (camp) =>
  `<small>${link(camp.name + ' 수칙', camp.links[0][1])} ${esc(camp.checked)} 확인</small>`

const busanSource = (rows, focus) =>
  recordSource('부산', rows.map(({ row }) => row), { url: source(busan), focus })
const ulsanSource = ({ camp, rows, best }) =>
  recordSource('울산', rows, { url: source(camp.slug), focus: best?.row })

// rows: 누적 기간을 적을 부산 측정 전체. 대표 답변 한 건의 기록과 줄을 나눈다.
function spotList(spots, example, rows) {
  const period = periodOf(rows.map(({ row }) => row))
  const item = ({ row, place, camp, verdict, count }) => `<li>
      <b>${esc(camp.name)}</b>
      <p>${esc(verdict.reason)}</p>
      <small>누적 ${period} · 답변 ${count}건에 등장</small>
      <small>대표 답변 1건의 당시 순번 · ${esc(modelName(row.model))} · ${shortWeek(row.week)} 주 원래 ${place.rank}번째 · 측정 ${kst(row.at) ?? '시각 기록 없음'}</small>
      ${official(camp)}
      ${example ? '' : button('soldout-go:' + camp.id, '이 장소 열기 ' + ico('arrow'), 'light soldout-go', camp.name + ' 이 장소 열기')}
    </li>`
  return `<h3>남은 후보 시설 ${spots.length}곳</h3><ul class="soldout-spots">${spots.map(item).join('')}</ul>`
}

function pendingList(pending) {
  const known = pending.filter(({ camp }) => camp)
  const unknown = pending.filter(({ camp }) => !camp)
  if (!pending.length) return ''
  // 원장에 없는 항목에는 예약 서비스처럼 시설이 아닌 이름도 섞여 있어 '곳'으로 세지 않는다.
  return `<h3>${known.length ? '예약 전에 확인할 곳' : '확인이 필요한 항목'}</h3>
    ${
      known.length
        ? `<ul class="soldout-spots">${known
            .map(
              ({ camp, verdict, count }) => `<li><b>${esc(camp.name)}</b> <small>답변 ${count}건에 등장</small>
        <p>${esc(verdict.reason)}</p>${official(camp)}</li>`,
            )
            .join('')}</ul>`
        : ''
    }
    ${
      unknown.length
        ? `<p><b>수칙을 확인하지 못한 추출 항목 ${unknown.length}개</b> ${unknown
            .slice(0, 3)
            .map(({ place }) => esc(place.name))
            .join(', ')}${unknown.length > 3 ? ' 등' : ''}. 시설이 아닌 이름도 섞여 있을 수 있어요. 캠핑장이라면 운영사에 먼저 문의하세요.</p>`
        : ''
    }`
}

// 부산에 후보가 없을 때 울산 답변에 실제로 나온 시설로 잇는다. 차량 입력과 이동은 울산 카드가 맡는다.
function elsewhere(data, profile, example) {
  const near = nearby(data, profile)
  if (!near?.count) return example ? '' : button('directory', '검증한 캠핑장 보기 ' + ico('arrow'), 'light')
  const { camp, sites, total, answered, count, verdict } = near
  const weeks = data.weeks.length
  const appeared =
    answered === total ? `최근 ${weeks}주 울산 답변 ${total}건 중 ${count}건에 등장` : measuredText(near, weeks)
  return `<div class="soldout-near"><h3>다른 지역 · 울산 ${esc(camp.name)}</h3>
    <p><b>${sites.length ? `규정상 후보 ${sites.length}면` : '확인 필요'}</b> ${sites.length ? `${ranges(sites)}번` : esc(verdict.reason)}</p>
    <small>${appeared}</small>
    ${ulsanSource(near)}
    ${official(camp)}
    </div>`
}

const exampleShifts = (data, profile) =>
  firstShifts(data, exampleProfile(profile, '8'), exampleProfile(profile, '8.1'))

// 예시를 고르기 전 안내. 실제로 첫 후보가 바뀐 답변이 있을 때만 그 첫 답변의 두 시설을 적는다.
function weightPreview(data, profile) {
  const [shift] = exampleShifts(data, profile)
  if (!shift) return ''
  const { from, to } = shift
  return button(
    'weight-preview',
    `<b>100g 차이 보기</b> <small>8kg ${esc(from.camp.name)} → 8.1kg ${esc(to.camp.name)}</small>`,
    'weight-preview',
  )
}

// 8.1kg에서 빠진 이전 첫 후보. 같은 시설은 한 번만 적고 나온 답변을 모은다.
function dropList(shifts) {
  const found = new Map()
  for (const { row, from, dropped } of shifts) {
    if (!dropped || dropped.verdict.state === 'pass') continue
    const seen = found.get(from.place.id) ?? { ...dropped, hits: [] }
    seen.hits.push(`${esc(modelName(row.model))} · ${shortWeek(row.week)} 주 원래 ${from.place.rank}번째`)
    found.set(from.place.id, seen)
  }
  return [...found.values()]
    .map(
      ({ camp, verdict, hits }) => `<div class="soldout-drop">
      <p><b>${esc(camp.name)}</b> 8.1kg에서는 ${verdict.state === 'check' ? '확인 필요' : '후보에서 제외'}</p>
      <p>${esc(verdict.reason)}</p>
      ${hits.map((hit) => `<small>${hit}</small>`).join('')}
      ${official(camp)}</div>`,
    )
    .join('')
}

function shiftList(data, profile, kg) {
  const shifts = exampleShifts(data, profile)
  if (!shifts.length) return ''
  const side = (kg, { place, camp }) =>
    `<span><small>${kg}kg</small> <b>${place.rank}번째</b> ${esc(camp.name)}</span>`
  return `<div class="soldout-shift" tabindex="-1"><h3>100g 차이로 첫 후보가 바뀌어요</h3>
    <ul>${shifts
      .map(
        ({ row, from, to }) => `<li><small>${esc(modelName(row.model))} · ${shortWeek(row.week)} 주 같은 답변</small>
      <div>${side('8', from)}${ico('arrow')}${side('8.1', to)}</div></li>`,
      )
      .join('')}</ul>
    ${kg === '8.1' ? dropList(shifts) : ''}
    <small>${link('부산 최신 원문 GenRank.com', source(busan))}</small></div>`
}

function seatResult(data, seats, example) {
  if (!seats.length)
    return '<p>이 조건으로 부산항에서 고를 수 있는 다른 후보 자리가 없어요. ‘부산항 전체 제외’에서 다른 시설을 확인하세요.</p>'
  const port = data.camps.find((c) => c.key === portKey && c.slug === busan)
  const booking = port?.links[2]?.[1]
  const choices = example ? '' : `<div class="spare-pitches" role="group" aria-label="다른 자리 번호로 이동">${seats
    .map((n) => button('spare:' + n, n + '번', '', '부산항 ' + n + '번으로 이동'))
    .join('')}</div>`
  return `<h3>부산항의 다른 후보 자리 ${seats.length}면</h3>
    <p class="soldout-seats">${ranges(seats)}번</p>
    <p>A7만 마감됐다면 부산항은 그대로 후보예요. 다른 자리의 날짜와 잔여석은 NOL에서 확인하세요.</p>${choices}
    ${booking && !example ? link('NOL에서 다른 자리 확인', booking, 'light') : ''}`
}

// scope: seat(A7만 마감) 또는 port(부산항 전체 제외), kg: 텐트 예시 체중. 예시는 화면에서만 쓴다.
export function soldoutBody(data, profile, { scope = 'port', kg = null } = {}) {
  const compared = compare(data, profile, { scope, kg })
  const { example, active, state, whole, removed, after, condition, premise } = compared
  const { total, spots, seats } = state
  const pick = (act, label, on) => button(act, label, '', '', `aria-pressed="${on}"`)
  const result = whole
    ? `${breakdown(state)}
      ${spots.length ? spotList(spots, example, state.rows) : pendingList(state.pending) + elsewhere(data, active, example)}`
    : ''
  const html = `<div class="soldout-choice" role="group" aria-label="마감 가정">${pick('soldout-scope:seat', 'A7만 마감', !whole)}${pick('soldout-scope:port', '부산항 전체 제외', whole)}</div>
    <div id="soldout-result" tabindex="-1" class="${example ? 'is-example' : ''}">
      <p><span class="soldout-mode">${example ? '예시' : '내 조건'}</span> <b>${esc(condition)}</b></p>
      ${readableOf(state) ? `<div class="soldout-score"><p><small>지금 후보가 있는 답변</small><b>${total}<i>건</i></b></p>${ico('arrow')}<p class="${after ? '' : 'is-zero'}"><small>${premise}</small><b>${after}<i>건</i></b></p></div>` : ''}
      ${punches(state, removed)}
    </div>
    <div class="punch-source"><span>${periodOf(state.rows.map(({ row }) => row))}</span> ${link('부산 질문 GenRank.com', source(busan))}</div>
    ${whole && !spots.length && !example && nearby(data, profile)?.count ? button('soldout-ulsan', '울산 조건 확인하기 ' + ico('arrow'), 'detour') : ''}
    ${whole ? '' : `<div class="soldout-detail seat-result">${seatResult(data, seats, example)}</div>`}
    <div class="soldout-try"><p>텐트와 한 마리라면? <small>실제 조건은 바뀌지 않아요</small></p>
      ${whole && !example ? weightPreview(data, profile) : ''}
      <div class="soldout-choice" role="group" aria-label="텐트와 한 마리 체중 예시">${exampleWeights.map((w) => pick('soldout-example:' + w, w + 'kg', w === kg)).join('')}</div>
      ${whole && ['8', '8.1'].includes(kg) ? shiftList(data, profile, kg) : ''}
      ${example ? button('soldout-mine', ico('reset') + ' 내 조건으로 돌아가기', 'light') : ''}</div>
    ${busanSource(state.rows)}
    <div class="soldout-detail">${result}
      ${example ? '<p>예시에서는 이동하지 않아요. 내 조건으로 돌아가면 장소를 열 수 있어요.</p>' : ''}</div>
    <p class="soldout-note">만석을 가정한 비교예요. 실제 마감 여부나 빈자리는 조회하지 않았어요. ${link('질문 원문 GenRank.com', source(busan))}</p>
    ${!example ? button('profile', ico('edit') + ' 우리 개 조건 바꾸기', 'light', '', 'aria-haspopup="dialog"') : ''}
    ${button('soldout-close', '비교 닫기', 'light')}`
  return { html, status: statusOf(compared) }
}

// 부산항 대신 열 부산 시설. 규정상 후보가 없으면 수칙을 대조한 확인 필요 시설을 고른다.
export function routeTarget(data, profile) {
  const { spots, pending } = availability(data, profile)
  const known = pending.filter(({ camp }) => camp)
  const list = spots.length ? spots : known
  return list.length ? { ...list[0], size: list.length } : null
}

function busanRoute(data, profile) {
  const target = routeTarget(data, profile)
  const proof = busanSource(personal(data, profile).rows, target?.row)
  if (!target)
    return `<li><h3>부산의 다른 장소</h3>
      <p>최근 ${data.weeks.length}주 부산 답변에서 확인된 대안이 없어요.</p>
      ${proof}
      ${button('route-others', `부산 답변 살펴보기 ${ico('arrow')}`, 'route-go')}</li>`
  const { row, camp, verdict, size } = target
  const pass = verdict.state === 'pass'
  return `<li><h3>부산의 다른 장소</h3>
    <p class="route-fit">${ico(verdict.state)} <b>${pass ? '규정상 후보' : '확인 필요'} ${size}곳</b></p>
    <p><b>${esc(camp.name)}</b> ${esc(verdict.reason)}</p>
    <small>${esc(modelName(row.model))} · ${shortWeek(row.week)} 주 답변에 등장</small>
    ${proof}
    ${official(camp)}
    ${button('route-busan:' + camp.id, `${pass ? '이 장소 열기' : '수칙 확인하기'} ${ico('arrow')}`, 'route-go', `${camp.name} ${pass ? '열기' : '수칙 확인하기'}`)}</li>`
}

function ulsanRoute(data, profile) {
  const near = nearby(data, profile)
  if (!near) return ''
  const { camp, sites, verdict, move } = near
  const ok = sites.length > 0
  const edit = needsVehicle(profile) ? '차종·전장 입력' : '조건 바꾸기'
  return `<li><h3>울산 황방산</h3>
    <div id="route-result" tabindex="-1">
      <p class="route-fit">${ico(ok ? 'pass' : 'check')} <b>${ok ? `규정상 후보 ${sites.length}면` : pendingLabel(profile)}</b></p>
      <p>${ok ? `<b>${ranges(sites)}번</b> ` : ''}${esc(verdict.reason)}</p></div>
    <p id="route-outcome"></p>
    ${move ? button('route-ulsan', `울산 ${move.n}번 확인하기 ${ico('arrow')}`, 'route-go') : ''}
    ${button('route-edit', `${ico('edit')} ${edit}`, ok ? 'light' : 'route-go')}
    ${ulsanSource(near)}
    ${official(camp)}</li>`
}

// 부산 대안이 확정 후보가 아니면, 후보가 있거나 차량만 입력하면 되는 울산을 먼저 낸다.
function ulsanFirst(data, profile) {
  if (routeTarget(data, profile)?.verdict.state === 'pass') return false
  return needsVehicle(profile) || Boolean(nearby(data, profile)?.sites.length)
}

// 부산항에 갈 수 있는 자리가 하나도 없을 때만 부산과 울산의 대안을 나란히 낸다.
export function routeCard(data, profile) {
  if (evaluate(portKey, profile, null).sites.some(({ state }) => state === 'pass')) return ''
  const routes = [busanRoute(data, profile), ulsanRoute(data, profile)]
  if (ulsanFirst(data, profile)) routes.reverse()
  return `<section class="routes" aria-labelledby="route-title">
    <h2 id="route-title" tabindex="-1">부산항 대신 어디로 갈까요?</h2>
    <p>지금 조건으로 부산항에서 고를 수 있는 자리가 없어요.</p>
    <ul>${routes.join('')}</ul>
    <small>빈자리는 조회하지 않아요. 날짜와 잔여석은 예약처에서 확인하세요.</small>
  </section>`
}

// state: 화면에서 고른 임시 비교. 없으면 접힌 카드다.
export function soldoutCard(data, profile, state = null) {
  const measured = availability(data, profile)
  const { first, total, unique, after } = measured
  const step = (label, n, unit) => `<li><small>${label}</small> <b>${n}<i>${unit}</i></b></li>`
  return `<section class="soldout-wrap" aria-label="만석 가정과 답변 읽기">
    <details id="soldout" class="soldout"${state ? ' open' : ''}>
      <summary id="soldout-title"><span><b>부산항이 만석이라면?</b> <small>부산항 전체를 뺀 가정 · 후보가 있는 답변</small></span>
        <span class="soldout-peek">${total}건 → <b>${after}건</b></span>
        ${harborMarkup(harborState(data, profile, state))}${ico('down')}</summary>
      <div id="soldout-body">${soldoutBody(data, profile, state ?? {}).html}</div>
    </details>
    <p class="soldout-lead">${countOf(measured)}을 우리 개 조건으로 읽으면</p>
    <ol class="soldout-flow">${step('첫 장소만', first, '건')}${step('전체를 읽으면', total, '건')}${step('서로 다른 후보', unique, '곳')}</ol>
    <p class="sr" role="status" id="soldout-status"></p>
  </section>`
}
