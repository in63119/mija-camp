// 본 화면의 짧은 요약과 개인 모달의 대안. view.mjs는 이 파일을 import하지 않는다.
import { personal } from './personal.mjs'
import { kst, periodOf, refreshFlag } from './provenance.mjs'
import { busan, button, esc, ico, link, modelName, shortWeek, source } from './view.mjs'
import { campLine, compareWeeks, places, sameCamps, shiftOf, weekLabels } from './weekly.mjs'

const portKey = '01'

// 개인 모달과 같은 계산만 쓴다. target은 비교를 열 때 먼저 보여 줄 항목이다.
export function digest(data, profile) {
  const { rows, total, answered } = personal(data, profile)
  const weekly = compareWeeks(data, rows)
  const changed = weekly.pairs.filter((pair) => shiftOf(pair) === 'changed').map(({ model }) => model)
  return {
    total,
    answered,
    camps: new Map(rows.flatMap((r) => r.matches.map(({ camp }) => [camp.id, camp.name]))),
    weekly,
    changed,
    target: changed[0] ?? weekly.pairs.find(shiftOf)?.model ?? 'card',
    flag: refreshFlag(data),
  }
}

const wide = (text) => `<span class="news-wide">${text} </span>`
const datesOf = ({ weeks }) => weeks.map(shortWeek).join(' → ') + ' 주'

function totals({ total, answered, camps }, weeks) {
  const names = [...camps.values()].map(esc).join(', ')
  const found = camps.size
    ? `${wide('확인된 캠핑장')}${names} <b>${places(camps.size)}</b>`
    : '확인된 캠핑장 없음'
  return `${wide('최근')}${weeks.length}주 후보가 나온 답변 <b>${answered}건 중 ${total}건</b> · ${found}`
}

// 갱신을 기다리거나 실패했으면 저장된 주를 '이번 주'라고 부르지 않는다.
function trend({ weekly, flag }) {
  const { weeks, compared, excluded, before, after } = weekly
  if (!compared) return '두 주를 비교할 수 있는 답변이 없어요'
  const [from, to] = weekLabels(weeks, flag)
  const base = excluded ? `매주 비교한 ${compared}건, 제외 ${excluded}쌍` : `매주 ${compared}건`
  return `${from} <b>${before.count}건</b> → ${to} <b>${after.count}건</b> / ${base}`
}

function placeShift({ weekly }) {
  const { compared, before, after } = weekly
  if (!compared) return ''
  if (sameCamps(weekly)) return after.camps.size ? '장소 그대로' : '두 주 모두 확인된 후보 없음'
  const swapped = before.camps.size === after.camps.size ? ', 다른 곳' : ''
  return `장소 ${before.camps.size}곳 → ${after.camps.size}곳${swapped}`
}

// arrived: 부산항 7번을 보는 중, restored: 저장한 조건으로 시작한 방문, week: 화면에서 고른 측정 주
export function newsCard(data, profile, { arrived = false, restored = false, week, measured } = {}) {
  if (!arrived && !restored) return ''
  const state = measured ?? digest(data, profile)
  const { weekly, changed, flag } = state
  const dates = datesOf(weekly)
  const lines = arrived
    ? [totals(state, data.weeks), [trend(state), dates, placeShift(state)].filter(Boolean).join(' · ')]
    : [
        `<b>${flag ? '저장된 두 주 비교' : '지난주와 비교'}</b> ${dates}`,
        weekly.compared ? `후보가 있는 답변 ${trend(state)}` : trend(state),
        weekly.compared && campLine(weekly, flag),
        weekly.compared &&
          (changed.length
            ? `<b>후보가 달라진 AI</b> ${changed.map((model) => esc(modelName(model))).join(', ')}`
            : '후보가 달라진 AI는 없어요'),
      ]
  if (week && week !== data.weeks[0])
    lines.push(`지금 보는 ${shortWeek(week)} 주와 별개로 최신 측정 두 주를 비교해요`)
  if (flag) lines.push(`<b>${flag}</b> · 저장된 자료 기준`)
  const text = lines
    .filter(Boolean)
    .map((line) => `<span class="news-line">${line}</span>`)
    .join(' ')
  return `<section class="news ${arrived ? 'is-arrival' : 'is-return'}" aria-label="내 조건으로 본 부산 답변">
    ${button(
      'news',
      `<span class="news-text">${text}</span> <span class="news-go"><span>차이 보기</span>${ico('arrow')}</span>`,
      'news-open',
      '',
      'aria-haspopup="dialog"',
    )}
    <p class="news-source">${link('출처 GenRank.com', source(busan))}</p>
  </section>`
}

// 답변에 실제로 나온 부산항 외 후보. 시설마다 가장 최근 주, 그중 앞선 순번의 답변을 고른다.
export function alternatives(rows) {
  const found = new Map()
  for (const { index, row, matches } of rows)
    for (const { place, camp, verdict } of matches) {
      if (camp.key === portKey) continue
      const seen = found.get(camp.id)
      const better =
        !seen || row.week > seen.row.week || (row.week === seen.row.week && place.rank < seen.place.rank)
      found.set(camp.id, {
        ...(better ? { index, row, place, camp, verdict } : seen),
        count: (seen?.count ?? 0) + 1,
      })
    }
  return [...found.values()]
}

// 후보가 아닌 곳을 확인 필요, 미검증, 제한으로 나눈다.
function remaining(rows) {
  const groups = { check: new Map(), unverified: new Map(), block: new Map() }
  for (const { items } of rows)
    for (const { place, camp, verdict } of items) {
      if (camp?.key === portKey || verdict.state === 'pass') continue
      groups[camp ? verdict.state : 'unverified'].set(place.id, camp?.name ?? place.name)
    }
  return groups
}

function otherGear(data, profile) {
  const gear = profile.gear === 'tent' ? 'camper' : 'tent'
  const spots = alternatives(personal(data, { ...profile, gear }).rows)
  if (!spots.length) return ''
  const name = gear === 'tent' ? '텐트' : '캠핑카'
  return `<p>${name}로 바꾸면 나오는 규정상 후보: ${spots.map(({ camp }) => esc(camp.name)).join(', ')}. 실제로 ${name}를 가져갈 때만 조건을 바꾸세요.</p>`
}

// rows는 personal()이 profile로 판정한 결과다. 예시에서는 이동 버튼을 내지 않는다.
export function othersCard(data, profile, rows, { example, open = [] }) {
  const spots = alternatives(rows)
  const { check, unverified, block } = remaining(rows)
  const port = rows.flatMap((r) => r.items).find(({ camp }) => camp?.key === portKey)?.verdict.state
  const period = periodOf(rows.map(({ row }) => row))
  // 누적 건수와 대표 답변 한 건의 기록을 다른 줄에 적어 같은 수치로 읽히지 않게 한다.
  const spot = ({ row, place, camp, verdict, count }) => `<li>
      <b>${esc(camp.name)}</b>
      <p>${esc(verdict.reason)}</p>
      <small>누적 ${period} · 최근 ${data.weeks.length}주 답변 ${count}건에 등장</small>
      <small>대표 답변 1건의 당시 순번 · ${esc(modelName(row.model))} · ${shortWeek(row.week)} 주 ${place.rank}번째 · 측정 ${kst(row.at) ?? '시각 기록 없음'}</small>
      <small>${link(camp.name + ' 수칙', camp.links[0][1])} ${esc(camp.checked)} 확인</small>
      ${example ? '' : button('other:' + camp.id, '이 장소 보기 ' + ico('arrow'), 'other-go', camp.name + ' 보기')}
    </li>`
  const none = `<p><b>확인된 대안이 없어요.</b> 최근 ${data.weeks.length}주 부산 답변에 나온 곳만 대조했어요.</p>
      ${port === 'block' ? '<p>부산항도 이 조건에서는 제한돼요.</p>' : port === 'check' ? '<p>부산항도 이 조건에서는 확인이 필요해요.</p>' : ''}
      ${otherGear(data, profile)}
      ${example ? '' : button('other-edit', ico('edit') + ' 조건 바꿔 보기', 'light')}`
  const rest = [
    check.size &&
      `<b>확인 필요</b> ${[...check.values()].map(esc).join(', ')} · 예약 전에 운영사에 문의하세요`,
    unverified.size && `<b>미검증</b> ${unverified.size}개 항목 · 시설이나 수칙을 확인하지 못했어요`,
    block.size && `<b>제한</b> ${block.size}곳`,
  ].filter(Boolean)
  return `<details class="others" data-weekly="others"${open.includes('others') ? ' open' : ''}>
    <summary><b>부산항 말고 다른 곳은?</b> <span>${example ? '예시 · ' : ''}${
      spots.length
        ? `후보 ${places(spots.length)} · ${spots.map(({ camp }) => esc(camp.name)).join(', ')}`
        : '확인된 대안 없음'
    }</span></summary>
    <div class="others-body">
      ${spots.length ? `<ul>${spots.map(spot).join('')}</ul>` : none}
      ${example && spots.length ? '<p>예시 조건이에요. ‘예시 적용’을 누른 뒤에 이동할 수 있어요.</p>' : ''}
      ${rest.map((line) => `<p>${line}</p>`).join('')}
      ${spots.length ? '<p>규정상 후보는 빈자리를 뜻하지 않아요. 날짜와 잔여석은 예약처에서 확인하세요.</p>' : ''}
    </div>
  </details>`
}
