import { recordSource, refreshFlag, refreshStatus } from './provenance.mjs'
import { busan, button, esc, ico, link, modelName, shortWeek, source, stateName } from './view.mjs'

const weekBefore = (week) => new Date(Date.parse(week) - 7 * 864e5).toISOString().slice(0, 10)

// 방법론 버전은 답변 행의 method 문자열이다. 기록이 없으면 null이다.
const versionOf = (entry) => entry?.row.method || null
const major = (version) => /^v?(\d+)(?:\.|$)/i.exec(version)?.[1] ?? version

const silent = { empty: '서비스의 답변이 없어요', unextracted: '답변에서 장소를 추출하지 못했어요' }

// 비교할 수 없는 이유. 비교할 수 있으면 null이다.
function obstacle(before, after, versions) {
  if (!before) return '지난주 측정 기록이 없어요'
  if (!after) return '이번 주 측정 기록이 없어요'
  if (['slug', 'questionId', 'regionId'].some((key) => before.row[key] !== after.row[key]))
    return '질문이나 지역이 서로 달라요'
  if (silent[before.state]) return `지난주 ${silent[before.state]}`
  if (silent[after.state]) return `이번 주 ${silent[after.state]}`
  if (versions.every(Boolean) && major(versions[0]) !== major(versions[1]))
    return `측정 방법론이 크게 달라요(${versions.join(' → ')})`
  return null
}

function changesOf(before, after) {
  const rest = new Map(before.items.map((item) => [item.place.id, item]))
  const present = after.items.map((item) => {
    const from = rest.get(item.place.id)?.place.rank
    const to = item.place.rank
    rest.delete(item.place.id)
    return { item, from, to, kind: from === undefined ? 'new' : from === to ? 'same' : 'moved' }
  })
  return [...present, ...[...rest.values()].map((item) => ({ item, from: item.place.rank, kind: 'gone' }))]
}

function tally(entries) {
  const camps = new Map(entries.flatMap((e) => e.matches.map(({ camp }) => [camp.id, camp.name])))
  return { count: entries.filter((e) => e.matches.length).length, camps }
}

// rows는 personal()이 한 프로필로 판정한 결과다. 두 주 모두 같은 현재 수칙을 쓴다.
export function compareWeeks(data, rows) {
  const latest = data.weeks[0]
  // weeks[1]이 바로 전 주가 아니면 더 오래된 주로 대신하지 않는다.
  const weeks = [weekBefore(latest), latest]
  const recent = rows.filter(({ row }) => weeks.includes(row.week))
  const pairs = [...new Set(recent.map(({ row }) => row.model))].map((model) => {
    const [before, after] = weeks.map((week) =>
      recent.find(({ row }) => row.model === model && row.week === week),
    )
    const versions = [before, after].map(versionOf)
    const reason = obstacle(before, after, versions)
    return { model, before, after, versions, reason, changes: reason ? [] : changesOf(before, after) }
  })
  const compared = pairs.filter((pair) => !pair.reason)
  return {
    weeks,
    pairs,
    compared: compared.length,
    excluded: pairs.length - compared.length,
    before: tally(compared.map((pair) => pair.before)),
    after: tally(compared.map((pair) => pair.after)),
  }
}

export const places = (n) => ['', '한 곳', '두 곳', '세 곳', '네 곳'][n] || `${n}곳`
const names = ({ camps }) => [...camps.values()].map(esc).join(', ') || '없음'

export const sameCamps = ({ before, after }) =>
  before.camps.size === after.camps.size && [...before.camps.keys()].every((id) => after.camps.has(id))

export function weekLabels(weeks, flag) {
  return flag ? weeks.map((week) => shortWeek(week) + ' 주') : ['지난주', '이번 주']
}

export function campLine({ before, after, weeks }, flag) {
  if (sameCamps({ before, after }))
    return after.camps.size
      ? `후보 ${places(after.camps.size)} 그대로 · ${names(after)}`
      : '두 주 모두 확정된 후보 시설이 없어요'
  return `후보 시설 ${before.camps.size}곳 → ${after.camps.size}곳 · ${weekLabels(weeks, flag)[1]} ${names(after)}`
}

const changeText = {
  new: ({ to }) => `신규 등장 · ${to}번째`,
  gone: ({ from }, [last]) => `빠짐 · ${last} ${from}번째`,
  moved: ({ from, to }, [last, now]) => `순번 변동 · ${last} ${from}번째 → ${now} ${to}번째`,
  same: ({ to }) => `유지 · ${to}번째`,
}

const isCandidate = ({ item }) => item.verdict.state === 'pass'
// 후보 변동, 그대로인 후보, 나머지 순서. 같은 묶음은 원래 순서를 지킨다.
const priority = (change) => (!isCandidate(change) ? 2 : change.kind === 'same' ? 1 : 0)
const byPriority = (changes) => [...changes].sort((a, b) => priority(a) - priority(b))

const badges = { changed: '후보 달라짐', moved: '후보 순번 변동' }
export function shiftOf({ changes }) {
  const kinds = changes.filter(isCandidate).map(({ kind }) => kind)
  if (kinds.includes('new') || kinds.includes('gone')) return 'changed'
  return kinds.includes('moved') ? 'moved' : null
}

// 서비스를 접어 두어도 보이는 후보별 순번 요약.
function brief({ changes }, [last, now]) {
  const at = (rank) => (rank === undefined ? '추출 목록에 없음' : `${rank}번째`)
  const lines = byPriority(changes.filter(isCandidate)).map(
    ({ item, from, to }) =>
      `<span class="weekly-line"><b>${esc(item.camp.name)}</b> ${last} ${at(from)} → ${now} ${at(to)}</span>`,
  )
  return lines.join(' ') || '<span class="weekly-line">두 주 모두 확정된 후보가 없어요</span>'
}

function changeRow(change, labels) {
  const { place, camp, verdict } = change.item
  return `<li class="is-${camp ? verdict.state : 'unverified'}"><b>${esc(camp?.name ?? place.name)}</b>
    <span class="weekly-state">${ico(verdict.state)} ${camp ? stateName[verdict.state] : '미검증'}</span>
    <span class="weekly-change">${changeText[change.kind](change, labels)}</span></li>`
}

function methodNote({ versions: [from, to], reason }) {
  if (reason || (from && from === to)) return ''
  return from && to
    ? `<p>측정 방법론 ${esc(from)} → ${esc(to)}. 세부 버전이 달라요.</p>`
    : '<p>측정 방법론 버전 기록이 없어 두 주가 같은지는 확인하지 못했어요.</p>'
}

// 비교한 서비스 전체의 방법론 변경을 카드 상세 위쪽에 모아 알린다.
function methodSummary(pairs) {
  const shifts = new Map()
  for (const { reason, versions } of pairs) {
    if (reason || !versions.every(Boolean) || versions[0] === versions[1]) continue
    const text = versions.join(' → ')
    shifts.set(text, (shifts.get(text) ?? 0) + 1)
  }
  return [...shifts]
    .map(([text, n]) => `<p class="weekly-method">측정 방법론 ${esc(text)} · 서비스 ${n}개. 순서가 바뀐 이유는 알 수 없어요.</p>`)
    .join('')
}

function modelCard(pair, open, labels) {
  const { model, before, after, reason, changes } = pair
  const name = modelName(model)
  const shift = shiftOf(pair)
  const proof = [before, after]
    .filter(Boolean)
    .map(({ index, row }) => {
      const text = `${shortWeek(row.week)} 주 근거 보기`
      return button('weekly:' + index, text, 'light', `${text} · ${name}`)
    })
    .join('')
  return `<details class="weekly-model${shift ? ' is-' + shift : ''}" data-weekly="${esc(model)}"${open.includes(model) ? ' open' : ''}>
    <summary><b>${esc(name)}</b> <span>${reason ? '비교 제외' : `후보 ${before.matches.length}곳 → ${after.matches.length}곳`}</span>${shift ? ` <span class="weekly-badge">${badges[shift]}</span>` : ''} ${reason ? '' : brief(pair, labels)}</summary>
    ${reason ? `<p>${esc(reason.replace(/^지난주/, labels[0]).replace(/^이번 주/, labels[1]))}. 증감에서 제외했어요.</p>` : ''}
    <div class="weekly-proof">${proof}</div>
    ${methodNote(pair)}
    ${reason ? '' : `<ul>${byPriority(changes).map((change) => changeRow(change, labels)).join('')}</ul>`}
  </details>`
}

// open: 펼쳐 둔 항목. 카드는 'card', 서비스는 모델 ID로 적는다.
export function weeklyCard(data, rows, open = []) {
  const result = compareWeeks(data, rows)
  const { weeks, pairs, compared, excluded, before, after } = result
  const dates = weeks.map(shortWeek).join(' → ')
  const flag = refreshFlag(data)
  const labels = weekLabels(weeks, flag)
  const changed = pairs.filter((pair) => shiftOf(pair) === 'changed').map(({ model }) => model)
  // 서비스 순서는 표와 같게 두고, 후보가 달라진 서비스로 바로 가는 버튼을 맨 앞에 둔다.
  const first = changed.length
    ? `<p class="weekly-changed"><b>후보가 달라진 서비스 ${changed.length}개</b> ${changed.map((model) => esc(modelName(model))).join(', ')}</p>
      <div class="weekly-jump">${changed.map((model) => button('weekly-open:' + model, `${esc(modelName(model))} 변화 보기`, 'light')).join('')}</div>`
    : ''
  return `<details class="weekly" data-weekly="card"${open.includes('card') ? ' open' : ''}>
    <summary>
      <span class="weekly-title"><b>${flag ? '저장된 두 주 비교' : '지난주와 비교'}</b> <small>${dates} 주</small></span>
      <span class="weekly-score">${compared ? `후보가 있는 답변 <b>${before.count}건 → ${after.count}건</b>` : '비교할 수 있는 답변이 없어요'}</span>
      <span class="weekly-camps">${compared ? `<span class="weekly-names">${campLine(result, flag)}</span>` : ''}${excluded ? `<span class="weekly-excluded">제외 ${excluded}쌍</span>` : ''}${flag ? ` <span class="weekly-excluded">${flag}</span>` : ''}</span>
    </summary>
    <div class="weekly-body">
      ${first}
      <p>같은 서비스끼리 ${compared}쌍을 비교했어요.${excluded ? ` 비교할 수 없는 ${excluded}쌍은 증감에서 뺐어요.` : ''} ${link('질문 원문 GenRank.com', source(busan))}</p>
      ${recordSource('부산', pairs.flatMap((pair) => [pair.before, pair.after]).filter(Boolean).map(({ row }) => row))}
      ${refreshStatus(data)}
      ${compared ? `<p><b>${labels[0]} 후보</b> ${names(before)}<br><b>${labels[1]} 후보</b> ${names(after)}</p>` : ''}
      ${methodSummary(pairs)}
      ${pairs.map((pair) => modelCard(pair, open, labels)).join('')}
      <p class="weekly-note">두 주 모두 현재 확인한 수칙으로 대조했어요. 순번은 답변에서 추출한 순서예요. 달라진 이유나 빈자리는 이 비교로 알 수 없어요.</p>
    </div>
  </details>`
}
