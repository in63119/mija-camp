// 부산항 7번 다음 여정. 같은 조건을 울산 황방산 오토야영장 규정으로 다시 판정한다.
import { recordSource, refreshFlag } from './provenance.mjs'
import { evaluate } from './rules.mjs'
import { button, create, esc, ico, link, modelName, shortWeek, source, stateName } from './view.mjs'

const key = '17'
const slug = 'places-campsites--ulsan'
const phone = '052-708-2833'
const vehicles = { small: '승용·승합·포터 개조형', large: '버스·트럭 개조형' }

const passing = (profile) =>
  evaluate(key, profile, null)
    .sites.filter((s) => s.state === 'pass')
    .map((s) => s.n)

// 세 개 이상 이어진 번호만 물결표로 묶는다.
export function ranges(list) {
  const runs = []
  for (const n of list) {
    const run = runs.at(-1)
    if (run && run.at(-1) === n - 1) run.push(n)
    else runs.push([n])
  }
  return runs.map((run) => (run.length > 2 ? `${run[0]}~${run.at(-1)}` : run.join('·'))).join('·')
}

// 자주 나와도 반려견과 갈 수 없는 대왕암. 등장 기록이나 수칙을 확인하지 못하면 비교하지 않는다.
function rivalOf(data, usable, profile) {
  const camp = data.camps.find((c) => c.key === '21' && c.slug === slug)
  const rules = camp?.links?.[0]?.[1]
  if (!rules || evaluate(camp.key, profile, null).state !== 'block') return null
  const count = usable.filter((r) => r.places.some((p) => p.id === camp.id && p.rank > 0)).length
  return count ? { id: camp.id, count, rules } : null
}

// 시설은 ID와 질문으로만 찾는다. 이름이 같은 다른 시설이나 첫 시설로 대신하지 않는다.
export function nearby(data, profile) {
  const camp = data.camps.find((c) => c.key === key && c.slug === slug)
  if (!camp) return null
  const rows = data.answers.filter((r) => r.slug === slug && data.weeks.includes(r.week))
  const usable = rows.filter((r) => r.status === 'ok' && Array.isArray(r.places) && r.places.length)
  const seen = usable
    .map((row) => ({
      row,
      rank: Math.min(...row.places.filter((p) => p.id === camp.id && p.rank > 0).map((p) => p.rank)),
    }))
    .filter(({ rank }) => Number.isFinite(rank))
    .sort(
      (a, b) =>
        b.row.week.localeCompare(a.row.week) || a.rank - b.rank || a.row.model.localeCompare(b.row.model),
    )
  const routeOf = ({ week, model }) => ({ slug, week, model, id: camp.id })
  // 화면이 실제로 같은 답변을 열 수 있을 때만 이동 대상으로 쓴다.
  const best = seen.find(({ row }) => create(data, routeOf(row)).row === row) ?? null
  // 모델은 주마다 교체될 수 있어 이름의 합집합이 아니라 한 주의 최대 모델 수를 기준으로 삼는다.
  const perWeek = data.weeks.map((week) => new Set(rows.filter((r) => r.week === week).map((r) => r.model)).size)
  const verdict = evaluate(key, profile, null)
  const sites = passing(profile)
  // 이동식 두 자리가 모두 맞으면 더 넓은 111번을 먼저 연다.
  const n = sites.includes(111) ? 111 : (sites[0] ?? null)
  return {
    camp,
    rows,
    total: rows.length,
    // 장소를 추출하지 못했어도 서비스가 답했으면 답변으로 센다.
    answered: rows.filter((r) => r.status === 'ok').length,
    count: seen.length,
    silent: rows.length - usable.length,
    missing: Math.max(...perWeek) * data.weeks.length - perWeek.reduce((sum, n) => sum + n, 0),
    rival: rivalOf(data, usable, profile),
    best,
    verdict,
    sites,
    n,
    move: best && n ? { route: routeOf(best.row), n } : null,
  }
}

export const needsVehicle = ({ gear, vehicle, length }) =>
  gear === 'camper' && vehicle !== 'caravan' && (!vehicles[vehicle] || !length)

export function pendingLabel(profile) {
  if (needsVehicle(profile)) return '차종·전장 확인 필요'
  if (profile.gear === 'camper' && profile.vehicle === 'caravan') return '개인 카라반은 문의 필요'
  if (profile.weights.length > 1) return '여러 마리 동반은 문의 필요'
  return '운영사 확인 필요'
}

function carried({ weights, gear, vehicle, length }) {
  const parts = [weights.map((kg) => esc(kg) + 'kg').join('·')]
  if (gear === 'tent') parts.push('텐트')
  else if (vehicle === 'caravan') parts.push('개인 카라반')
  else parts.push(vehicles[vehicle] ?? '캠핑카')
  if (gear === 'camper' && length) parts.push(`전장 ${esc(length)}m`)
  return parts.join(' · ')
}

// 답하지 않은 측정이 있을 때만 쓰는 집계. 측정, 답변, 등장을 나눠 적는다.
export const measuredText = ({ total, answered, count }, weeks) =>
  `최근 ${weeks}주 울산 측정 ${total}건 중 답변 ${answered}건 · 황방산 등장 ${count}건`

function titleOf({ total, answered, count, silent }, data) {
  const weeks = `최근 ${data.weeks.length}주`
  if (!total) return `${weeks} 울산 답변 기록이 없어요`
  if (silent === total) {
    const scope =
      answered === total ? `답변 ${total}건` : answered ? `측정 ${total}건 중 답변 ${answered}건` : `측정 ${total}건`
    return `${weeks} 울산 ${scope}에서 장소를 확인하지 못했어요`
  }
  return answered === total
    ? `황방산은 ${weeks} 울산 답변 ${total}건 중 ${count}건에 나왔어요`
    : measuredText({ total, answered, count }, data.weeks.length)
}

// 응답이 없는 측정과, 답변은 있지만 추출한 장소가 없는 측정을 구별한다.
function silentLine({ total, answered, silent }) {
  const unanswered = total - answered
  if (!silent) return ''
  if (!unanswered)
    return silent < total ? `${silent}건은 답변이나 장소 기록이 비어 있어 등장 여부를 알 수 없어요.` : ''
  if (unanswered === total) return '모든 측정에서 답변이 없었어요.'
  const kinds = `답변 없음 ${unanswered}건 · 추출 장소 없음 ${silent - unanswered}건`
  return silent < total
    ? `측정 ${total}건 중 ${silent}건은 답변이나 장소 기록이 비어 있어 등장 여부를 알 수 없어요. ${kinds}`
    : kinds
}

function record(state, data) {
  const { camp, rows, missing, best, rival } = state
  const flag = refreshFlag(data)
  const title = titleOf(state, data)
  const lines = [
    best &&
      `${shortWeek(best.row.week)} 주 ${esc(modelName(best.row.model))} 답변에서 <b>${best.rank}번째</b>`,
    best && best.row.week !== data.weeks[0] && '최신 주에는 나온 기록이 없어 지난 답변을 보여 드려요.',
    silentLine(state),
    missing > 0 && `${missing}건은 측정 기록이 빠져 있어요.`,
  ].filter(Boolean)
  // 상태가 없어도 요소를 남겨, 갱신할 때 옆의 링크를 다시 만들지 않는다.
  const status = `<p class="near-flag"${flag ? '' : ' hidden'}>${flag ? `<b>${flag}</b> 저장된 자료 기준이에요.` : ''}</p>`
  const compared = rival
    ? `<p class="near-rival">대왕암은 ${rival.count}건에 등장해도 반려견 입실 금지예요. ${link('대왕암 운영사 수칙', rival.rules)}</p>`
    : ''
  // 이름만 같은 시설이 비교 대상으로 읽히지 않도록 확인한 ID의 기록만 낸다.
  const only = rival ? [camp.id, rival.id] : [camp.id]
  return `<b>${title}</b>${lines.map((line) => `<p>${line}</p>`).join('')}${status}${compared}
      <p class="near-source">${link('질문 출처 GenRank.com', source(slug))}</p>
      ${recordSource('울산', rows, { focus: best?.row, only })}`
}

function zones(profile, sites) {
  if (profile.gear !== 'camper' || profile.vehicle === 'caravan') return ''
  const zone = (name, vehicle, length, limit) => {
    const list = passing({ weights: ['1'], gear: 'camper', height: '', vehicle, length })
    const match = sites.length > 0 && sites.join() === list.join()
    return `<li${match ? ' class="is-match"' : ''}><b>${name}${match ? ' ' + ico('pass') : ''}</b><span>${vehicles[vehicle]}</span><span>전장 ${limit}</span><strong>${ranges(list).replaceAll('·', '·<wbr>')}번</strong></li>`
  }
  return `<ul class="near-zones" aria-label="차종과 전장에 따른 구역">${zone('일반 구역', 'small', '5', '5.5m 미만')}${zone('이동식 구역', 'large', '5.5', '5.5m 이상')}</ul>`
}

export function nearCard(data, profile) {
  const state = nearby(data, profile)
  if (!state) return ''
  const { camp, verdict, sites, n, best, move } = state
  const ok = sites.length > 0
  const fit = ok
    ? `${stateName.pass} <b>${sites.length}면</b> ${ranges(sites)}번`
    : `<b>${pendingLabel(profile)}</b>`
  const go = move
    ? `${button('near-go', `울산 ${n}번 확인하기 ${ico('arrow')}`, 'near-go')}
       <p>${shortWeek(best.row.week)} 주 ${esc(modelName(best.row.model))} 답변과 함께 열어요.</p>`
    : ok
      ? '<p>열 수 있는 울산 답변이 없어요. 아래 공식 안내에서 자리를 확인하세요.</p>'
      : ''
  const edit = needsVehicle(profile) ? '차종·전장 입력' : '조건 바꾸기'
  const official = ok ? camp.links : camp.links.slice(0, 2)
  return `<details class="near ${ok ? 'is-pass' : 'is-check'}">
    <summary id="near-title"><span class="near-head"><b>다른 지역도 볼까요?</b> 울산 황방산</span> <span class="near-fit">${fit}</span></summary>
    <div class="near-body">
      <ol class="near-route">
        <li><b>부산항 7번에서 출발</b><p>${carried(profile)} 조건을 그대로 가져가요.</p>${button('soldout-open', `부산에 남은 후보 먼저 보기 ${ico('arrow')}`, 'light')}</li>
        <li>${record(state, data)}</li>
        <li class="near-stop">
          <div id="near-result" tabindex="-1"><b>${esc(camp.name)}</b>
            <p class="near-verdict">${ico(verdict.state)} ${ok ? `${stateName.pass} ${sites.length}면 · ${ranges(sites)}번` : pendingLabel(profile)}</p>
            <p>${esc(verdict.reason)}</p></div>
          <p id="near-outcome"></p>
          ${zones(profile, sites)}
          ${sites.includes(111) ? '<p>공식 시설표에서 104번은 7×10m, 111번은 9×10m예요. 더 넓은 111번을 먼저 보여 드려요. 현장 배치도도 다시 확인하세요.</p>' : ''}
          <div class="near-actions">${go}${button('near-edit', `${ico('edit')} ${edit}`, 'near-edit')}</div>
        </li>
      </ol>
      <div class="near-rules">
        <b>출발 전에 확인하세요</b>
        <p>목줄은 필수예요. 대형견은 입마개도 착용해야 해요. 대여 카라반에는 반려견이 들어갈 수 없어요.</p>
        <p>${profile.gear === 'camper' ? '개인 차량 안에서 반려견과 함께 자도 되는지와 ' : ''}${profile.weights.length > 1 ? '마릿수·' : ''}체급 기준은 <a href="tel:${phone.replaceAll('-', '')}">${phone}</a>로 문의하세요.</p>
        <p>실시간 빈자리는 조회하지 않아요. 날짜와 잔여석은 예약처에서 확인하세요.</p>
        <div class="near-links">${official.map(([label, url]) => link(label, url)).join('')}</div>
        <small>공식 안내 ${esc(camp.checked.replaceAll('-', '.'))} 확인</small>
      </div>
    </div>
  </details>`
}

// from: 떠나기 전에 보던 부산 답변과 자리. 조건은 담지 않고 지금 조건으로 다시 판정한다.
export function nearBack(from, profile) {
  const pitch = from.pitch ?? 7
  const { state } = evaluate('01', profile, pitch)
  return `<section class="near-back" aria-label="보던 부산 답변">
    ${button('near-return', `${ico('reset')} 부산항 ${pitch}번으로 돌아가기`, 'near-return')}
    <small>부산 ${shortWeek(from.week)} 주 ${esc(modelName(from.model))} 답변 · 지금 조건으로 ${stateName[state]}</small>
  </section>`
}
