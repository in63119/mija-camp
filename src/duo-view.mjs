import banner from './duo-banner.svg'
import { busanWeeks, matchTeams } from './duo.mjs'
import { refreshStatus } from './provenance.mjs'
import { dog } from './scenery.mjs'
import { busan, esc, ico, link, modelName, portEdge, shortWeek, source, stateName } from './view.mjs'
import { places, sameCamps, shiftOf } from './weekly.mjs'

const scene = banner.replace('<!--mija-->', dog)
const art = (cls = '') => `<div class="duo-art${cls && ' ' + cls}">${scene}</div>`

const vehicles = [
  ['unknown', '아직 몰라요'],
  ['small', '승용·승합·포터 개조형'],
  ['large', '버스·트럭 개조형'],
  ['caravan', '카라반'],
]
const roles = (invite) =>
  invite ? { A: '초대한 팀', B: '우리 팀' } : { A: '먼저 고른 팀', B: '같이 갈 팀' }

const act = (name, text, cls = 'light', label = '') =>
  `<button type="button" class="${cls}" data-duo="${name}"${label ? ` aria-label="${esc(label)}"` : ''}>${text}</button>`
const badge = (letter) => `<span class="duo-badge is-${letter.toLowerCase()}">${letter}</span>`
const lead = (title, text) =>
  `<div class="duo-lead"><h3 class="duo-title">${title}</h3><p>${text}</p></div>`

// 링크에 담기는 값은 빠짐없이 보여 준다.
function conditions({ weights, gear, vehicle, height, length }) {
  const camper = gear === 'camper'
  const caravan = vehicle === 'caravan'
  const kind = vehicles.find(([value]) => value === vehicle)?.[1]
  return [
    camper ? (caravan ? '카라반' : '캠핑카') : '텐트',
    weights.length + '마리',
    ...weights.map((kg) => kg + 'kg'),
    height && `체고 ${height}cm`,
    camper && !caravan && (vehicle === 'unknown' ? '차종 미입력' : kind),
    camper && length && `전장 ${length}m`,
  ].filter(Boolean)
}

function teamCard(team, letter, role, editable = true) {
  return `<section class="duo-team is-${letter.toLowerCase()}" aria-label="${letter} ${role}">
    ${badge(letter)}
    <div class="duo-team-body"><h4 class="duo-role">${role}</h4>
      <ul class="duo-conditions">${conditions(team).map((text) => `<li>${esc(text)}</li>`).join('')}</ul></div>
    ${editable ? act('edit' + letter, ico('edit') + ' 수정', 'duo-edit', role + ' 조건 수정') : ''}
  </section>`
}

const recap = (team, letter, role) =>
  `<li>${badge(letter)}<span><b>${role}</b> ${conditions(team).map(esc).join(' · ')}</span></li>`

// 기기에서 연 파일이면 url이 비어 있다.
const share = (url, label, cls, note, before = '') =>
  url
    ? `<div class="duo-share">${before}
    <p class="duo-fine">복사한 링크를 친구에게 보내 주세요. ${note}</p>
    ${act('copy', ico('copy') + ' ' + label, cls)}
    <p id="duo-copy-status" class="duo-status" role="status"></p>
    <textarea id="duo-url" rows="3" readonly hidden aria-label="공유 링크" aria-describedby="duo-copy-status">${esc(url)}</textarea>
  </div>`
    : '<p class="duo-local">이 기기에 저장된 파일로 열어서 친구에게 보낼 링크를 만들 수 없어요. 웹사이트에서 열면 링크를 복사할 수 있고, 두 팀 결과는 여기서도 볼 수 있어요.</p>'

const sample = () => act('sample', '8kg · 텐트로 미리 보기', 'duo-sample')

const ticket = (front, back) =>
  `<div class="duo-ticket"><div class="duo-front">${front}</div><div class="duo-back">${back}</div></div>`

function startView({ a, invite, url }) {
  const role = roles(invite)
  const front =
    art() +
    (invite
      ? lead('친구가 캠핑에 초대했어요', '우리 팀 조건만 넣으면 함께 갈 자리를 찾아요.')
      : lead('같은 캠핑장, 각자 한 자리', '두 팀 조건에 모두 맞는 캠핑장과 자리를 찾아요.')) +
    teamCard(a, 'A', role.A)
  const note = `링크를 가진 사람은 ${role.A} 조건을 볼 수 있어요. 이름은 담지 않아요.`
  const back = `<div class="duo-next">${badge('B')}<div><h4 class="duo-role">${role.B}</h4>
      <p>${invite ? '체중과 장비를 알려 주세요.' : '링크를 받은 친구가 자기 조건을 넣어요.'}</p></div></div>
    ${
      invite
        ? act('editB', '우리 팀 조건 넣기 ' + ico('arrow'), 'primary') + sample() + share(url, '초대 링크 복사', 'light', note)
        : share(url, '초대 링크 복사', 'primary', note) + act('editB', '친구 조건 직접 입력') + sample()
    }
    ${url ? `<p class="duo-later">${ico('reset')} <span>두 팀 결과 링크는 다음 주에 다시 열어 비교할 수 있어요.</span></p>` : ''}`
  return ticket(front, back)
}

function measure(name, id, label, unit, value, hint = '') {
  return `<div class="duo-field"><label for="${id}">${label}</label>
    <span class="duo-input"><input id="${id}" name="${name}" type="text" inputmode="decimal" autocomplete="off" value="${esc(value)}" aria-describedby="${id}-unit${hint ? ` ${id}-hint` : ''}"><i id="${id}-unit">${unit}</i></span>
    ${hint ? `<small id="${id}-hint">${hint}</small>` : ''}</div>`
}

function pick(name, label, options, value) {
  return `<div class="duo-field"><label for="duo-${name}">${label}</label>
    <span class="duo-pick"><select id="duo-${name}" name="${name}">${options
      .map(([key, text]) => `<option value="${key}"${key === value ? ' selected' : ''}>${text}</option>`)
      .join('')}</select>${ico('down')}</span></div>`
}

function form(draft, submit) {
  const { weights, gear, vehicle, height, length } = draft
  const one = weights.length === 1
  const gears = [
    ['tent', '텐트'],
    ['camper', '캠핑카·카라반'],
  ]
  return `<form id="duo-form" class="duo-form" autocomplete="off" novalidate>
    <fieldset class="duo-gear"><legend>장비</legend><div class="duo-segments">${gears
      .map(
        ([value, text]) =>
          `<label><input type="radio" name="gear" value="${value}"${value === gear ? ' checked' : ''}>${ico(value === gear ? 'pass' : value)}<span>${text}</span></label>`,
      )
      .join('')}</div></fieldset>
    <div class="duo-fields">
      ${pick('count', '마릿수', [1, 2, 3, 4].map((n) => [String(n), n + '마리']), String(weights.length))}
      ${weights.map((kg, i) => measure('weight', 'duo-weight-' + (i + 1), one ? '체중' : `${i + 1}번째 체중`, 'kg', kg)).join('')}
      ${one ? measure('height', 'duo-height', '체고 (선택)', 'cm', height, '발끝에서 어깨까지') : ''}
      ${gear === 'camper' ? pick('vehicle', '차종', vehicles, vehicle) + measure('length', 'duo-length', '차량 전장 (선택)', 'm', length) : ''}
    </div>
    <p id="duo-error" class="duo-error" role="alert"></p>
    <div class="duo-actions">${act('cancel', '취소')}<button type="submit" class="primary">${submit}</button></div>
  </form>`
}

function editView({ a, b, stage, draft, invite }) {
  const role = roles(invite)
  const letter = stage === 'editA' ? 'A' : 'B'
  const other = letter === 'A' ? 'B' : 'A'
  const arrival = invite && letter === 'B' && !b
  const team = other === 'A' ? a : b
  const intro = arrival
    ? lead('친구가 캠핑에 초대했어요', '우리 팀 조건만 넣으면 함께 갈 자리를 찾아요.')
    : lead(
        `${role[letter]} 조건 ${letter === 'A' || b ? '고치기' : '넣기'}`,
        letter === 'A' || b
          ? '이미 보낸 링크는 바뀌지 않아요. 고친 뒤 새 링크를 보내 주세요.'
          : '친구에게 들은 체중과 장비를 넣어 주세요.',
      )
  const submit = letter === 'A' && !b ? '이 조건으로 바꾸기' : '두 자리 맞춰보기'
  return ticket(
    // 받은 초대에서만 상대 조건을 고치고 돌아와도 쓰던 입력이 남는다.
    art(arrival ? '' : 'is-wide') + intro + (team ? teamCard(team, other, role[other], arrival) : ''),
    `<div class="duo-next">${badge(letter)}<div><h4 class="duo-role">${role[letter]}</h4></div></div>
    ${form(draft, submit)}${arrival ? sample() : ''}`,
  )
}

const brokenView = () =>
  ticket(
    art() + lead('링크를 읽을 수 없어요', '주소가 잘렸거나 내용이 달라진 것 같아요.'),
    `<p>친구에게 링크를 다시 받아 주세요. 우리 팀 조건으로 새 초대장을 만들 수도 있어요.</p>
    ${act('restart', '새 초대장 만들기 ' + ico('arrow'), 'primary')}`,
  )

const verdict = (letter, role, { state, reason }) =>
  `<li>${badge(letter)}<div><b>${role}</b> <span class="duo-tag ${state}">${ico(state)} ${stateName[state]}</span><p>${esc(reason)}</p></div></li>`
const verdicts = ({ left, right }, role) =>
  `<ul class="duo-verdicts">${verdict('A', role.A, left)}${verdict('B', role.B, right)}</ul>`

// 한 팀이 이미 제한됐으면 나머지를 확인해도 함께 갈 수 없다.
const limited = ({ left, right }) => [left.state, right.state].includes('block')

// 자료의 주의 문구를 먼저 쓰고, 거기에 없는 핵심 수칙만 덧붙인다.
function cautions({ camp, left, right, pair, state }, teams) {
  const tip = camp.tip ?? ''
  const list = [tip]
  const add = (known, text) => known.test(tip) || list.push(text)
  if (camp.key === '01') add(/목줄|리드줄/, '목줄을 꼭 매고 행동 제한 수칙을 확인하세요.')
  if (camp.key === '17') {
    if (state === 'pair' && pair.includes(104))
      list.unshift(
        `${pair[0] === 104 ? 'A' : 'B'}팀 104번은 공식 시설표와 배치도가 서로 달라요. 예약하기 전에 운영사에 먼저 확인하세요.`,
      )
    else if ([...left.sites, ...right.sites].some((site) => site.n === 104 && site.state === 'pass'))
      add(/104/, '104번은 공식 시설표와 배치도가 서로 달라 다른 번호를 먼저 골랐어요.')
    if (teams.some(({ gear }) => gear === 'camper'))
      add(/차내|차 안|차량 안/, '개인 차량 안에서 반려견과 함께 자도 되는지 운영사에 문의하세요.')
    add(/입마개/, '목줄은 필수이고 대형견은 입마개도 착용해야 해요.')
  }
  const items = list.filter(Boolean).map((text) => `<li>${esc(text)}</li>`)
  return items.length ? `<ul class="duo-cautions" aria-label="예약 전 주의">${items.join('')}</ul>` : ''
}

function headline(top, facility, waiting) {
  if (top) return lead('두 팀 자리를 찾았어요!', '같은 캠핑장에서 서로 다른 두 자리가 규정에 맞아요.')
  if (facility)
    return lead('두 팀 모두 규정에 맞는 곳이 있어요', '자리 번호는 확인하지 못했어요. 두 자리가 있는지 문의하세요.')
  if (waiting)
    return lead('아직 두 자리를 확정하지 못했어요', `확인이 더 필요한 캠핑장이 ${waiting}곳 있어요.`)
  return lead('이 조건에 맞는 두 자리가 없어요', '조건을 고쳐 다시 맞춰보세요.')
}

function seats(match, role, teams) {
  const { camp, pair } = match
  const number = (letter, n) =>
    `<li class="is-${letter.toLowerCase()}"><span>${badge(letter)} ${role[letter]}</span><strong>${n}<small>번</small></strong></li>`
  const [label, url] = camp.links[2] ?? camp.links[0]
  // 부산항의 자세한 주의는 아래 캠핑장 목록에 있다. 첫 화면에 답장 버튼이 보이도록 줄인다.
  const notice =
    camp.key === '01'
      ? '<p class="duo-fine">한 자리씩 따로 예약하세요. 두 번호가 붙어 있는지와 빈자리는 예약처에서 확인하세요.</p>'
      : `${cautions(match, teams)}
    <p class="duo-fine">팀마다 한 자리씩 따로 예약하세요. 번호가 이어져도 옆자리가 아닐 수 있고, 빈자리는 예약처에서 확인해야 해요.</p>`
  return `<section class="duo-seats" aria-label="추천하는 두 자리">
    <p class="duo-place"><b>${esc(camp.name)}</b> <span>${esc(camp.label)}</span></p>
    <ol class="duo-numbers${Math.max(...pair) > 99 ? ' is-long' : ''}">${number('A', pair[0])}${number('B', pair[1])}</ol>
    ${notice}
    ${link(camp.key === '01' ? 'NOL에서 날짜 확인' : label, url, 'light duo-book')}
  </section>`
}

function inquiry(match, teams) {
  const { camp } = match
  const [label, url] = camp.links.find(([text]) => /예약|캠핏/.test(text)) ?? camp.links[0]
  return `<section class="duo-seats is-inquiry" aria-label="문의할 시설 후보">
    <p class="duo-place"><b>${esc(camp.name)}</b> <span>${esc(camp.label)}</span></p>
    <p class="duo-ask">시설 후보 · 두 자리 문의</p>
    ${cautions(match, teams)}
    <p class="duo-fine">두 팀이 각각 규정에 맞아요. 서로 다른 두 자리를 예약할 수 있는지는 운영사에 확인하세요.</p>
    ${link(label, url, 'light duo-book')}
  </section>`
}

const portIssue = (port, a, b, role) => `<section class="duo-port">
    <h4 class="duo-role">${esc(port.camp.name)}에서 두 자리가 안 되는 이유</h4>
    ${verdicts(port, role)}
    ${portEdge(port.camp, a, port.left.state) || portEdge(port.camp, b, port.right.state)}
  </section>`

const namesOf = ({ camps }) => [...camps.values()].map(esc).join(', ')

function campChange(result, [last, now]) {
  const { before, after } = result
  if (sameCamps(result))
    return after.camps.size
      ? `두 자리 후보 시설은 ${namesOf(after)} ${places(after.camps.size)} 그대로예요.`
      : '두 주 모두 두 자리 후보 시설이 답변에 없었어요.'
  return `두 자리 후보 시설은 ${before.camps.size}곳 → ${after.camps.size}곳이에요. ${last} ${namesOf(before) || '없음'}, ${now} ${namesOf(after) || '없음'}.`
}

// 측정하지 않은 주와 후보가 0곳인 주를 구별한다.
function measured(entry) {
  if (!entry) return '미측정'
  if (entry.state === 'empty') return '답변 없음'
  if (entry.state === 'unextracted') return '장소를 추출하지 못함'
  if (entry.matches.length)
    return entry.matches.map(({ camp, place }) => `${esc(camp.name)} ${esc(place.rank)}번째`).join(', ')
  return entry.state === 'unknown' ? '0곳 · 확인할 시설 있음' : '0곳'
}

const shifts = { changed: '시설 달라짐', moved: '순번만 달라짐' }

function modelRow(pair, labels) {
  const { model, before, after, versions, reason } = pair
  const name = modelName(model)
  const shift = shiftOf(pair)
  const [from, to] = versions
  const why = reason?.replace(/^지난주/, labels[0]).replace(/^이번 주/, labels[1])
  return `<li class="duo-model" data-model="${esc(model)}"><p><b>${esc(name)}</b>${
    reason ? ' <span class="duo-tag">비교 제외</span>' : shift ? ` <span class="duo-tag check">${shifts[shift]}</span>` : ''
  }</p>
    <dl><div><dt>${labels[0]}</dt><dd>${measured(before)}</dd></div><div><dt>${labels[1]}</dt><dd>${measured(after)}</dd></div></dl>
    ${reason ? `<p class="duo-fine">${esc(why)}.</p>` : ''}
    ${!reason && from !== to ? `<p class="duo-fine">측정 방법론 ${esc(from ?? '기록 없음')} → ${esc(to ?? '기록 없음')}</p>` : ''}
    ${link(name + ' 근거 · GenRank 원문', source(busan) + '#model-answers')}</li>`
}

function weekly(data, result) {
  const { weeks, pairs, compared, excluded, before, after } = result
  const labels = weeks.map((week) => shortWeek(week) + ' 주')
  const shifted = [
    ['changed', '후보가 바뀐 AI'],
    ['moved', '순서만 바뀐 AI'],
  ].flatMap(([kind, text]) => {
    const models = pairs.filter((pair) => shiftOf(pair) === kind).map(({ model }) => esc(modelName(model)))
    return models.length ? `<p>${text} <b>${models.join(', ')}</b></p>` : []
  })
  const score = compared
    ? `<p class="duo-score"><span><small>${labels[0]}</small><b>${before.count}건</b></span><i aria-hidden="true">→</i><span><small>${labels[1]}</small><b>${after.count}건</b></span></p>
      <p class="duo-fine">부산 질문에서 두 자리 후보 캠핑장의 이름이 나온 AI 답변 수예요. 자리 번호는 앱이 규정으로 계산했고, 빈자리 수가 아니에요.</p>
      <p class="duo-camps">${campChange(result, labels)}</p>
      ${shifted.join('') || '<p>부산 질문에서 후보 시설이나 순번이 달라진 AI는 없어요.</p>'}`
    : '<p class="duo-camps">두 주를 비교할 수 있는 답변이 없어요.</p>'
  return `<section class="duo-weekly" aria-labelledby="duo-weekly-title">
    <h4 class="duo-role" id="duo-weekly-title" tabindex="-1">두 팀 조건으로 본 주간 변화</h4>
    ${score}
    <details class="duo-more"><summary id="duo-weekly-more"><span>AI별 근거${excluded ? ` · 비교 제외 ${excluded}개` : ''}</span>${ico('down')}</summary>
      <p class="duo-fine">측정 시작일 ${esc(weeks[0])}, ${esc(weeks[1])}. 같은 AI끼리 ${compared}쌍을 비교했어요. 두 주 모두 현재 확인한 수칙을 적용했고, 순번은 답변에서 추출한 순서예요.</p>
      ${refreshStatus(data)}
      <ul class="duo-models">${pairs.map((pair) => modelRow(pair, labels)).join('')}</ul>
    </details>
  </section>`
}

function mention(data, { camp, now }, week) {
  const label = shortWeek(week) + ' 주'
  if (now.length)
    return `${label} 언급: ${now
      .map(({ model, places: list }) => `${esc(modelName(model))} ${esc(list.find(({ id }) => id === camp.id).rank)}번째`)
      .join(', ')}`
  const rows = data.answers.filter((row) => row?.slug === camp.slug && row.week === week)
  const answered = rows.filter(
    ({ model, status, places: list }) =>
      status === 'ok' && Array.isArray(list) && rows.filter((row) => row.model === model).length === 1,
  )
  const extracted = answered.filter(({ places: list }) => list.length)
  if (!answered.length) return `${label}: 확인할 수 있는 답변이 없어요`
  if (!extracted.length) return `${label}: 답변에서 장소를 추출하지 못했어요`
  return `${label}: 장소를 추출한 답변 ${extracted.length}건에 나오지 않았어요`
}

const groups = [
  ['pair', '서로 다른 두 자리 후보', '각 팀에 맞는 번호가 하나씩 있어요. 빈자리는 예약처에서 확인하세요.'],
  ['both', '시설 후보 · 두 자리 문의', '두 팀 모두 규정에 맞지만 자리 번호는 확인하지 못했어요.'],
  ['check', '확인 필요', '아직 확정할 수 없어요. 팀별 이유를 확인하세요.'],
  ['single', '한 팀만 가능', '다른 한 팀은 규정에 맞지 않아요.'],
  ['block', '두 팀 모두 제한', '두 팀 모두 현재 조건으로는 이용하기 어려워요.'],
]

function campRow(data, match, role, week, teams) {
  const { camp, pair } = match
  return `<li class="duo-camp" data-camp="${esc(camp.key)}">
    <p class="duo-place"><b>${esc(camp.name)}</b> <span>${esc(camp.label)}</span></p>
    ${pair && match.state === 'pair' ? `<p class="duo-pick-text">A ${pair[0]}번 · B ${pair[1]}번</p>` : ''}
    ${verdicts(match, role)}
    ${cautions(match, teams)}
    <p class="duo-fine">${mention(data, match, week)}</p>
    <p class="duo-links">${link('질문 GenRank 원문', source(camp.slug))}${camp.links.map(([label, url]) => link(label, url)).join('')}</p>
    <p class="duo-fine">시설 수칙 ${esc(camp.checked.replaceAll('-', '.'))} 확인</p>
  </li>`
}

function rules(data, matches, role, week, teams) {
  const list = groups.map(([state, title, note]) => {
    const found = matches.filter((match) => match.state === state)
    if (!found.length) return ''
    const stuck = state === 'check' ? found.filter(limited).length : 0
    const mixed = stuck ? ` 이 중 ${stuck}곳은 이미 한 팀이 제한되어 함께 갈 수 없어요.` : ''
    return `<details class="duo-more duo-group" data-state="${state}"><summary id="duo-group-${state}"><span>${title} <b>${found.length}곳</b></span>${ico('down')}</summary>
      <p>${note}${mixed}</p><ul class="duo-camplist">${found.map((match) => campRow(data, match, role, week, teams)).join('')}</ul></details>`
  })
  return `<section class="duo-rules" aria-labelledby="duo-rules-title"><h4 class="duo-role" id="duo-rules-title">캠핑장 ${matches.length}곳 규정과 근거</h4>${list.join('')}</section>`
}

function resultView({ data, a, b, invite, returned, url }) {
  const role = roles(invite)
  const matches = matchTeams(data, a, b)
  const result = busanWeeks(data, matches)
  const first = (state) => matches.find((match) => match.state === state)
  const top = first('pair')
  const facility = top ? null : first('both')
  const port = matches.find(({ camp }) => camp.key === '01')
  const waiting = matches.filter((match) => match.state === 'check' && !limited(match)).length
  const intro = headline(top, facility, waiting)
  const place =
    (top ? seats(top, role, [a, b]) : facility ? inquiry(facility, [a, b]) : '') +
    (port && port.state !== 'pair' ? portIssue(port, a, b, role) : '')
  const teams = `<div class="duo-teams">${teamCard(a, 'A', role.A)}${teamCard(b, 'B', role.B)}</div>`
  const reply = `${share(
    url,
    invite ? '친구에게 답장할 링크 복사' : '두 팀 결과 링크 복사',
    'primary',
    '이름은 담지 않지만, 링크를 가진 사람은 위 조건을 볼 수 있어요.',
    `<p class="duo-fine"><b>링크에 담기는 조건</b></p><ul class="duo-recap">${recap(a, 'A', role.A)}${recap(b, 'B', role.B)}</ul>`,
  )}
    ${url ? `<p class="duo-later">${ico('reset')} <span>다음 주에 같은 링크를 다시 열면 두 팀 조건으로 새로 비교해요. 조건을 고쳤다면 새 링크를 보내 주세요.</span></p>` : ''}`
  const change = weekly(data, result)
  const again = invite || returned ? act('restart', '내 조건으로 새 초대장 만들기') : ''
  const body = returned
    ? ticket(art('is-slim') + intro + teams + change, place + reply + again)
    : ticket(art() + intro + place + reply, teams + change + again)
  return body + rules(data, matches, role, result.weeks[1], [a, b])
}

const views = { start: startView, editA: editView, editB: editView, result: resultView, broken: brokenView }

export function duoView(state) {
  const { data, stage, returned } = state
  const known = views[stage] ? stage : 'broken'
  // 자료 상태는 평소 CSS로 맨 아래에 보이고, 적용하거나 다시 확인할 때만 맨 위로 온다.
  return `<div class="duo${known === 'result' && returned ? ' is-returned' : ''}" data-stage="${known}">
    <div id="duo-live" class="duo-live"><p>저장된 자료예요. 가장 최근 측정은 ${esc(shortWeek(data.weeks[0]))} 주예요.</p></div>
    ${views[known](state)}
  </div>`
}
