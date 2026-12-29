import { summarize, busan, comparisonPair } from './evidence.mjs'
import { art, dog } from './scenery.mjs'
import { evaluate } from './rules.mjs'
import { provenance, refreshStatus, sourceNote } from './provenance.mjs'
import { dogName, named, namesOf } from './remember.mjs'
import { flags } from './port-art.mjs'
import { opening } from './opening.mjs'
export {
  ico,
  esc,
  modelName,
  source,
  initial,
  button,
  link,
  titleOf,
  create,
  nav,
  side,
  workspace,
  busan,
  gpt,
  gearSwitch,
  select,
  stateName,
}
const icons = {
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  paw: 'M6.5 13.5C9 8.5 15 8.5 17.5 13.5C23 21 18.6 22.5 14.5 21Q12 20 9.5 21C5.4 22.5 1 21 6.5 13.5ZM1 9a2.4 3 0 1 0 4.8 0A2.4 3 0 1 0 1 9ZM6.1 5a2.5 3.3 0 1 0 5 0A2.5 3.3 0 1 0 6.1 5ZM12.9 5a2.5 3.3 0 1 0 5 0A2.5 3.3 0 1 0 12.9 5ZM18.2 9a2.4 3 0 1 0 4.8 0A2.4 3 0 1 0 18.2 9Z',
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4l12 8-12 8Z',
  dog: 'M9 4c1-1 5-1 6 0 2-1 4-2 5 0l2 6c.5 2-2 3-4 1l-2-5M8 6l-2 5c-2 2-5 1-4-1l2-6c1-2 3-1 5 0M5 12c-3 12 17 12 14 0M9 11v1m6-1v1m-4 3h2l-1 1z',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  ext: 'M6 18 18 6M7 6h11v11',
  reset: 'M3 11a9 9 0 1 1 2 7M3 4v7h7',
  edit: 'm4 16 12-12q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4M5 16l3 3',
  pin: 'M20 10q0 5-8 12-8-7-8-12a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  tent: 'm3 20 11-17m-4 0 11 17H3m6-1 3-5 3 5',
  pass: 'm5 12 4 4L19 6',
  block: 'M6 6l12 12M6 18 18 6',
  check: 'M12 17v.3m-3-8a3 3 0 1 1 5 2L12 13v1M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  share:
    'M8 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 11l8-5m-8 7 8 5',
  camper:
    'M4 17H2V6h13v3h4l3 5v3h-2m-5 0H9M8 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0m12 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0M15 9v5h6M6 9h5v3H6z',
  down: 'M6 9l6 6 6-6',
  book: 'M4 3h16v18H4V3m4 0v18M11 8h6m-6 4h4',
  copy: 'M9 9h11v12H9zM5 16H3V3h11v2',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  info: 'M12 11v5m0-9v.2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
}
function ico(id) {
  return `<svg aria-hidden="true" class="ic${id === 'paw' ? ' paw' : ''}" viewBox="0 0 24 24"><path d="${icons[id]}"/></svg>`
}
function esc(s) {
  return String(s).replace(
    /[&<>"']/g,
    (v) => ({ '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '&': '&amp;' })[v],
  )
}
const modelName = (id) =>
  ({
    'anthropic/claude-haiku-5.5': 'Claude',
    'google/gemini-3.5-flash-lite': 'Gemini',
    'openai/gpt-6-luna': 'GPT',
    'serpapi/google-ai-overview': '구글 AI 개요',
    'serpapi/naver-ai-mode': '네이버 AI탭',
    'serpapi/naver-ai-overview': '네이버 AI 브리핑',
  })[id] ?? id
const gpt = 'openai/gpt-6-luna'
const source = (slug) => 'https://www.genrank.com/ko-kr/q/' + encodeURIComponent(slug)
const titleOf = (slug) =>
  slug === busan
    ? '부산 캠핑장 추천해 줘'
    : slug === 'campsites-best-general-5'
      ? '애견 동반 가능한 캠핑장 추천해 줘'
      : null
const initial = () => ({ weights: ['11'], gear: 'camper', height: '', length: '', vehicle: 'unknown' })
const region = (c) => (c.label === '전국 애견' ? '애견 동반' : c.label)
const stateName = { pass: '규정상 후보', check: '확인 필요', block: '제한' }
// 공지와 별개인 운영사 예약 메뉴. 규정상 후보일 때만 보여 준다.
const reservations = {
  '06': 'https://nakdongcamping.com/reservation/real_time',
  '07': 'https://hwamyungcamping.com/reservation/real_time',
}
// 판정은 rules.mjs가 한다. 여기서는 15kg 경계의 문구 차이만 알린다.
export const portEdge = ({ key }, { weights }, state) =>
  key === '01' && state !== 'pass' && weights.some((kg) => /^0*15(?:\.0+)?$/.test(kg))
    ? '<p class="hint port-edge">15kg 기준은 예약처 요약과 상세 문구가 달라요. 여기서는 공지의 ‘미만’을 적용했으니, 딱 15kg이면 운영사에 문의하세요.</p>'
    : ''
function link(label, url, cls = '') {
  return `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ${ico('ext')}</a>`
}
function select(name, id, opts, value) {
  return `<label class="select"><span class="sr">${name}</span><select id="${id}" aria-label="${name}">${opts.map(([v, t]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>${ico('down')}</label>`
}
function button(act, txt, cls = '', title = '', attrs = '') {
  return `<button type="button" data-do="${esc(act)}" class="${cls}" ${title ? `aria-label="${esc(title)}"` : ''} ${attrs}>${txt}</button>`
}
function publisher(c, week) {
  return `<div class="by">${link('출처 GenRank.com', source(c.slug))}<span>${week} 주</span></div>`
}

function listItem(c, profile, rank, active) {
  const state = c.key ? evaluate(c.key, profile, null).state : 'check'
  return button(
    'place:' + c.id,
    `<span class="rank">${rank}</span><span class="cname">${esc(c.name)}</span><span class="marker ${state}">${ico(state)}<span class="sr">${c.key ? stateName[state] : '미검증'}</span></span>`,
    'place' + (active ? ' active' : ''),
    '',
    `aria-pressed="${active}"`,
  )
}
function create(data, route = {}) {
  const { weeks, answers, camps } = data
  const slugs = [...new Set(camps.map((c) => c.slug))]
  const slug = slugs.includes(route.slug) ? route.slug : busan
  const week = weeks.includes(route.week) ? route.week : weeks[0]
  const group = answers.filter((a) => a.slug === slug && a.week === week)
  const model = group.some((a) => a.model === route.model)
    ? route.model
    : (group.find((a) => a.model === gpt) || group[0]).model
  const row = group.find((a) => a.model === model)
  const options = row.places.map((p) => ({
    ...p,
    ...camps.find((c) => c.id === p.id && c.slug === slug),
  }))
  const focus = options.find((c) => c.id === route.id) || options[0]
  return { week, slug, model, row, options, slugs, focus }
}
// If the latest GPT answer changes, show a real measurement that contains the port.
export function homeRoute({ answers, camps, weeks }) {
  const port = camps.find((c) => c.key === '01' && c.slug === busan)
  const local = answers.filter((a) => a.slug === busan)
  const mentions = local.filter((a) => a.places.some((p) => p.id === port.id))
  const row = mentions.find((a) => a.week === weeks[0] && a.model === gpt) ||
    mentions[0] || local.find((a) => a.places.length) || local[0]
  return { slug: busan, model: row.model, week: row.week, id: mentions.length ? port.id : null }
}
// 4주 동안 부산항이 나오지 않아 홈이 첫 장소로 대신 열린 화면인지.
function isFallbackHome(data, { slug, week, model, options, focus }) {
  if (slug !== busan || focus !== options[0]) return false
  const home = homeRoute(data)
  return home.id === null && home.week === week && home.model === model
}
function gearSwitch(profile) {
  return `<div class="gears" role="group" aria-label="장비">${['camper', 'tent'].map((x) => button('gear:' + x, ico(x) + (x === 'camper' ? (profile.vehicle === 'caravan' ? '카라반' : '캠핑카') : '텐트'), '', '', 'aria-pressed="' + (x === profile.gear) + '"')).join('')}</div>`
}
function nav(profile, total) {
  const kg =
    profile.weights.length === 1 && profile.weights[0]
      ? esc(profile.weights[0]) + 'kg'
      : profile.weights.length + '마리'
  const hasName = namesOf(profile).some(Boolean)
  const dogs = hasName ? dogName(profile) : profile.weights.length === 1 ? '미자' : '동반견'
  const invite = hasName ? '조건 바꾸기' : '우리 개로 바꾸기'
  const who = `<span class="edit-text"><small>${invite}</small>${
    hasName ? `<b class="named"><span>${esc(dogs)}</span> · ${kg}</b>` : `<b>${dogs} · ${kg}</b>`
  }</span>`
  const size =
    profile.weights.length === 1 && profile.weights[0]
      ? profile.weights[0] + 'kg'
      : profile.weights.length + '마리'
  return `<header>${button('skip', '자리 판정으로 건너뛰기', 'skip')}<div class="top"><a class="brand" href="#top" data-top title="브린들 퍼그 미자와 캠핑 가는 날"><svg viewBox="0 0 129 96" aria-hidden="true">${dog}</svg>미자는 <b>7</b>번까지</a>
 <nav>${button('home', '자리 찾기', 'current')}${button('duo', '친구랑', 'duo-open', '친구랑 같이 갈 수 있을까?', 'aria-haspopup="dialog"')}${button('directory', `캠핑장 ${total}곳`)}${button('notes', '발견 노트')}</nav>
 ${button('profile', ico('dog') + who + ico('edit'), 'edit', `${invite} ${dogs} · ${size}. 반려견과 장비 조건 바꾸기`)}</div></header>`
}
function side(data, view, profile, story = summarize(data)) {
  const { slug, week, model, options, focus, slugs } = view
  const q = slugs.map((s) => [
    s,
    titleOf(s) || region(data.camps.find((c) => c.slug === s)) + ' 캠핑장 추천해 줘',
  ])
  const mods = data.answers
    .filter((x) => x.slug === slug && x.week === week)
    .map((a) => [a.model, modelName(a.model)])
  const noPort = options.length > 0 && slug === busan && !options.some((p) => p.key === '01')
  return `<aside id="answer">
 <div class="eyebrow">GENRANK <span> / </span> AI 답변</div>
 <div class="question">${select('질문', 'question', q, slug)}</div>
 <div class="filters">${select('AI 서비스', 'model', mods, model)}${select(
   '측정 주',
   'week',
   data.weeks.map((w) => [w, w.slice(5).replace('-', '.') + ' 주']),
   week,
 )}</div>
 <div class="subline">답변에 나온 순서 <b>${options.length}곳</b></div>
 <div class="places">${options.map((c) => listItem(c, profile, c.rank, c.id === focus?.id)).join('') || (view.row.status === 'empty' ? '<p>서비스의 답변이 없어요.</p>' : '<p>이 응답에서 장소가 추출되지 않았어요.</p>')}</div>
 ${noPort ? '<p class="hint">이 답변의 추출 목록에는 부산항이 없어요. 다른 답변을 선택해 보세요.</p>' : ''}
 <div class="legend"><span class="pass">${ico('pass')} 후보</span><span class="block">${ico('block')} 제한</span><span class="check">${ico('check')} 확인 필요</span></div>
 ${publisher({ slug }, week)}
 ${sourceNote}
 ${provenance(view.row)}
 ${refreshStatus(data, week)}
 <div class="insight"><b>${named('미자가 못 가는 곳이 먼저 나왔다면', dogName(profile), esc)}</b><p>부산 답변에서 첫 장소가 동반 금지인 ${story.firstBlocked.length}건 중 ${story.next.length}건은 뒤에 부산항이 있었어요.</p><small>${link('출처 GenRank.com', source(busan))} · ${data.weeks.at(-1).slice(5)}~${data.weeks[0].slice(5)} 주</small></div>
 <div class="noteTease">${button('notes', ico('book') + ' <span>부산 답변 4주 따라가기</span>' + ico('arrow'))}</div>
 </aside>`
}
function numbered(c, ev, pitch, profile) {
  const counts = ev.sites.filter((s) => s.state === 'pass').length
  const group = (label, sites) =>
    `<div class="numbers"><small>${label}</small><div class="pitches">${sites.map(({ n, state, reason }) => button('pitch:' + n, `<span>${n}</span>${ico(state)}`, 'slot ' + state, `${n}번 ${stateName[state]} ${reason}`, `aria-pressed="${pitch === n}"`)).join('')}</div></div>`
  const all = ev.sites
  return `<section class="slots">
 <div class="line"><h2>자리 번호 선택</h2>${gearSwitch(profile)}</div>
 <p>${c.key === '01' ? `전체 40면 중 <strong>${counts}면</strong>이 입력한 조건에 맞아요.` : '번호를 누르면 확인할 조건이 나와요.'} <span>실시간 잔여석과 달라요.</span></p>
 ${counts ? `<label class="opt"><input id="only" type="checkbox"> 규정상 후보 ${counts}면만 보기</label>` : ''}
 ${c.key === '01' ? group('오토 사이트 · 1~16번', all.slice(0, 16)) + group('데크 사이트 · 17~40번', all.slice(16)) : group('공식 자료에 나온 번호', all)}
 </section>`
}
function facts(c) {
  return `<section class="facts"><div class="line"><h2>공식 이용 수칙</h2><small>${c.checked.replaceAll('-', '.')} 확인</small></div>
 <dl><dt>반려견</dt><dd>${esc(c.dog)}</dd><dt>장비와 구역</dt><dd>${esc(c.car)}</dd><dt>확인할 점</dt><dd>${esc(c.tip)}</dd></dl>
 <div class="links">${c.links.map(([l, u]) => link(l, u)).join('')}</div></section>`
}
// The two signs share the same rule evaluation as the full pitch grid.
function canCompare(c, profile, pitch, ev) {
  return (
    c.key === '01' &&
    profile.gear === 'camper' &&
    profile.vehicle !== 'caravan' &&
    profile.weights.length === 1 &&
    (pitch === 7 || pitch === 8) &&
    ev.sites.some((s) => s.n === 7 && s.state === 'pass') &&
    ev.sites.some((s) => s.n === 8 && s.state === 'block') &&
    (pitch === 7 ? ev.state === 'pass' : ev.state === 'block' && ev.suggest === 7)
  )
}

// near: 아래에 울산 카드가 있을 때만 바로가기를 낸다. 키보드는 카드 제목을 그대로 쓴다.
// soldout: 만석 비교가 아래에 있을 때만 7번의 아이콘 묶음 자리에 여는 버튼을 낸다.
// #result의 button은 8번 보기 하나이고 다음 Tab도 그 버튼이어야 해서, near-jump처럼 탭 순서에서 뺀 a로 둔다.
function comparison(pitch, detail, interactive, who, near, soldout) {
  const together = pitch === 7
  const dogLabel = who === '미자' ? who : `<b class="who">${esc(who)}</b>`
  const state = together ? 'pass' : 'block'
  const sign = together
    ? button('pitch:8', ico('reset') + ' 8번 보기', 'return-eight')
    : `<span class="from-eight"><b>8</b> 현재</span>`
  const trail = `<span class="trail" aria-hidden="true">${[1, 2, 3].map(() => ico('paw')).join('')}</span>`
  const spot = `${ico('pass')} 오토 A7 · 7번`
  const choice = together
    ? near
      ? `<span class="arrived has-near"><span>${spot}</span> <a class="near-jump" href="#near-title" tabindex="-1">만석이면 울산 보기 ↓</a></span>`
      : `<span class="arrived">${spot}</span>`
    : button(
        'pitch:7',
        `<span>${named('미자랑', who, esc)} <b>7번</b> 가기</span>${ico('arrow')}`,
        'primary to-seven',
        '',
        interactive ? '' : 'disabled',
      )
  const corner =
    together && soldout
      ? '<a class="soldout-jump" href="#soldout-title" tabindex="-1" aria-controls="soldout">부산항이 만석이라면? ↓</a>'
      : `<div class="pair" aria-hidden="true"><span>${ico('camper')} 캠핑카 ${ico('pass')}</span><span>${ico('paw')} ${dogLabel} ${ico(state)}</span></div>`
  return `<div id="result" role="region" tabindex="-1" class="verdict comparison ${state}" aria-labelledby="condition story-title" aria-describedby="story-why">
    <div class="line">
      <div class="eyebrow" id="condition">${ico(state)} ${pitch}번 · ${together ? '규정상 후보' : '동반 제한'}</div>
      ${corner}
    </div>
    <h2 id="story-title">${esc(detail[0]).replace(pitch + '번', `<em>${pitch}번</em>`)}</h2>
    <p id="story-why">${esc(detail[1])}</p>
    <div class="crossing">${sign}${trail}${choice}</div>
  </div>`
}
// who: 문장에 쓸 이름. 엽서에서 이름을 숨기면 '반려견'을 받는다.
export function presentation(c, profile, pitch, ev, who = dogName(profile)) {
  const selected = ev.sites.find((s) => s.n === pitch)
  const gear = profile.gear === 'camper' && profile.vehicle === 'caravan' ? 'caravan' : profile.gear
  const compare = canCompare(c, profile, pitch, ev)
  let detail = [ev.title, ev.reason]
  if (compare) {
    detail =
      pitch === 8
        ? [
            '미자가 8번에서 멈췄어요.',
            '오토 구역에서 캠핑카는 1~16번, 미자는 1~7번까지만 들어갈 수 있어요.',
          ]
        : [
            '7번은 미자도 함께예요!',
            '오토 1~7번까지 함께 갈 수 있어요. NOL에서 날짜와 A7의 잔여석을 확인하세요.',
          ]
  } else if (c.key === '01' && ev.state === 'pass' && profile.weights.length === 1 && selected) {
    detail[0] = gear === 'tent' ? pitch + '번, 미자랑 텐트 칠까요?' : pitch + '번은 미자도 함께예요.'
  }
  return { gear, detail: detail.map((text) => named(text, who)), compare }
}
// news: arrival.mjs의 요약. after: 그 바로 뒤에 붙는 만석 비교와 울산 카드.
// 순환 import를 피하려고 문자열로 받는다.
function workspace(
  data,
  view,
  profile,
  pitch,
  interactive = true,
  news = '',
  brief = '',
  near = false,
  after = '',
) {
  const story = summarize(data)
  const left = `<div id="left">${side(data, view, profile, story)}</div>`
  const right = (content) => `<div tabindex="-1" id="right">${content}</div>`
  const { focus: c, options, slug, week } = view
  const opener =
    slug === busan
      ? button(
          'personal',
          `${ico('paw')} <span>부산 답변 ${story.rows.filter(({ row }) => row.status === 'ok').length}건, 우리 개라면?</span>${brief ? '<span class="short-finding">' + brief + '</span>' : ''}${ico('arrow')}`,
          'personal-open',
          '',
          'aria-haspopup="dialog"',
        )
      : ''
  const entry = opener && `<div class="personal-entry">${opener}</div>`
  // 장소가 있는데 고른 곳이 없으면, 보던 시설이 새 자료에서 사라져 client.mjs가 선택을 비운 상태다.
  const emptyText = options.length
    ? '<h2>보던 장소가 새 자료에서 사라졌어요.</h2><p>다른 장소를 골라 주세요.</p>'
    : '<h2>이 답변에서 확인할 수 있는 장소가 없어요.</h2><p>다른 측정 주나 AI 서비스를 선택해 보세요.</p>'
  if (!c)
    return (
      left +
      right(
        `<section class="empty">${emptyText}${button('home', '처음으로', 'primary')}${news}${entry}</section>`,
      )
    )
  const ev = c.key
    ? evaluate(c.key, profile, pitch)
    : {
        state: 'check',
        title: '공식 자료를 검토하지 않은 곳이에요',
        reason: '동반 가능 여부는 운영사에 먼저 확인해 주세요.',
        sites: [],
      }
  const state = ev.state,
    selected = ev.sites.find((s) => s.n === pitch)
  const possible = options.filter(
    (p) => p.key && p.id !== c.id && evaluate(p.key, profile, null).state === 'pass',
  )
  const alt = possible.find((p) => p.rank > c.rank) || possible[0]
  const rec = ev.sites.find((s) => s.n === ev.suggest && s.state === 'pass' && s.n !== pitch)
  const who = dogName(profile)
  const { gear, detail, compare } = presentation(c, profile, pitch, ev)
  let cta = ''
  if (compare) cta = comparison(pitch, detail, interactive, who, near, Boolean(after))
  else if (state !== 'pass' && rec)
    cta = button('pitch:' + rec.n, rec.n + '번 확인하기 ' + ico('arrow'), 'primary')
  else if (
    c.key === '01' &&
    [17, 18].includes(pitch) &&
    profile.gear === 'camper' &&
    evaluate('01', { ...profile, gear: 'tent' }, pitch).state === 'pass'
  )
    cta = button('gear:tent', '텐트로 바꾸기 ' + ico('arrow'), 'primary')
  else if (c.key === '01' && !ev.sites.some((s) => s.state === 'pass'))
    // 부산항 어디에도 갈 수 없으면 공유보다 대안을 먼저 권한다.
    cta = `<div class="route-actions">${button('route-open', '부산·울산 대안 보기 ' + ico('down'), 'primary')}${button('share', ico('copy') + (state === 'block' ? '제한 사유 공유' : '문의 문구 보기'), 'light')}</div>`
  else if (state !== 'pass' && alt)
    cta = button('place:' + alt.id, esc(alt.name) + ' 보기 ' + ico('arrow'), 'primary')
  else if (c.key && state === 'pass') {
    const [label, url] =
      c.key === '01'
        ? [pitch === 7 ? 'NOL에서 날짜 확인' : '예약처에서 날짜 확인', c.links[2][1]]
        : reservations[c.key]
          ? ['운영사 예약 메뉴로 이동', reservations[c.key]]
          : c.links.find(([l]) => /예약|캠핏/.test(l)) || c.links[0]
    cta = link(label, url, 'primary')
  } else if (c.key)
    cta = button(
      'share',
      ico('copy') + (state === 'block' ? '제한 사유 공유' : '문의 문구 보기'),
      'primary',
    )
  else cta = button('directory', '검증한 캠핑장 보기', 'primary')
  const port = c.key === '01'
  const context = port
    ? esc(modelName(view.model)) + ' 답변 ' + c.rank + '번째 · GenRank.com'
    : esc(c.label || '장소 확인 필요') + ' · ' + c.rank + '번째 장소'
  // 저장한 조건으로 돌아와도 부산항 8번은 첫 화면이므로 장비나 체중과 상관없이 목적을 적는다.
  // 첫 화면의 높이를 늘리지 않도록 목적을 출처와 같은 줄에 둔다. 좁은 화면의 출처는 그림 위에 겹친다.
  const landing = port ? pitch === 8 : isFallbackHome(data, view)
  const measurement = esc(modelName(view.model)) + ' ' + c.rank + '번째'
  const lead =
    landing
      ?`<span class="purpose"><b>예약 전</b> 우리 개와 함께 갈 캠핑 자리를 찾아요</span> <span class="purpose-source">${context}<a class="purpose-link" href="${esc(source(slug))}#model-answers" target="_blank" rel="noopener noreferrer" aria-label="GenRank.com 최신 원문, 새 창"></a></span>`
      : `<a class="scene-origin" href="${esc(source(slug))}#model-answers" target="_blank" rel="noopener noreferrer" aria-label="${esc(week)} 주 · ${measurement} · GenRank.com 최신 원문, 새 창">${shortWeek(week)} 주 · ${measurement} · 최신 원문 ↗</a>`
  const scene = `<section class="stage${port ? ' port' : ''}${compare ? ' bay' : ''}">
 <div class="stagehead"><div><div class="eyebrow">${ico('pin')} ${lead}</div><h1>${esc(c.name)}</h1></div>
 ${c.key ? button('share', ico('share') + ' 카드 공유', 'card-open') : ''}</div>
 <div class="scene" data-locale="${c.key || '00'}">
 ${compare ? flags : ''}${named(art(gear, selected?.n, state, c.key), who, esc)}
 <div class="control">${button('replay', ico('reset'), '', named('미자 움직임 다시 보기', who))}${button('motion', ico('pause'), '', '움직임 끄기')}</div>${landing ? `<a class="scene-source" href="${esc(source(slug))}#model-answers" target="_blank" rel="noopener noreferrer">출처 GenRank.com</a>` : ''}
 </div>
 ${
   compare
     ? cta
     : `<div id="result" tabindex="-1" class="verdict ${state}"><div><div class="eyebrow">${ico(state)} ${selected ? pitch + '번 · ' : ''}${stateName[state]}</div>
 <h2>${esc(detail[0])}</h2><p>${esc(detail[1])}</p>${port && state === 'pass' && pitch === 7 ? '<p class="booking-note">NOL에서 오토 A7을 찾아 날짜와 잔여석을 직접 확인하세요.</p>' : ''}${c.key === '06' && state === 'pass' ? '<p class="booking-note">홈이 열리면 캠핑장 예약 → 실시간 예약을 선택하세요.</p>' : ''}${portEdge(c, profile, state)}</div>${cta}</div>`
 }`
  const more = `${!alt && state !== 'pass' && !rec && !(c.key === '01' && [17, 18].includes(pitch) && profile.gear === 'camper' && evaluate('01', { ...profile, gear: 'tent' }, pitch).state === 'pass') ? '<p class="noalt">이 답변 안에서 조건을 충족한 다른 장소를 확인하지 못했어요.</p>' : ''}
 ${ev.sites.length ? numbered(c, ev, pitch, profile) : `<div class="equipment">${gearSwitch(profile)}${button('profile', ico('edit') + ' 조건 바꾸기')}</div>`}
 ${c.key ? facts(c) : publisher({ slug }, week)}`
  if (!port) return left + right(scene + news + entry + more + '</section>')
  if (!compare)
    return right(scene + news + after + entry + '</section>') + left + `<div class="stage details">${more}</div>`
  if (pitch === 8)
    return right(scene + news + opening(data, profile) + '</section>') + left + `<div class="stage details">${entry}${more}</div>`
  const booking = `<div class="booking"><span>NOL에서 오토 A7을 찾으세요.</span>${link('NOL에서 날짜 확인', c.links[2][1])}</div>`
  const pair = comparisonPair(story, data.weeks, view.row)
  const discovery = pair ? reveal(pair, c, booking + opener, who, news + after) : booking + news + after + entry
  return right(scene + discovery + '</section>') + left + `<div class="stage details">${more}</div>`
}

export const shortWeek = (week) => week.slice(5).replace('-', '.')

function reveal({ current, other, offset }, camp, actions, who, news) {
  const { row, first, facility, rank } = current
  const blocked = facility?.kind === '금지'
  const headline = blocked
    ? named('첫 번째 캠핑장엔 미자가 못 가요', who, esc)
    : rank === 1
      ? '첫 번째로 나와도, 자리마다 달라요'
      : '답변 순서만으로는 자리를 못 골라요'
  const item = (order, name, state, label) =>
    `<li class="${state}"><span class="ordinal">${order}</span><b>${esc(name)}</b><span class="rule">${ico(state)} ${label}</span></li>`
  const path =
    first && rank > 1
      ? item('1번째', first.name, blocked ? 'block' : 'check', blocked ? '동반 금지' : '수칙 확인') +
        item(rank + '번째', camp.name, 'pass', '7번 후보')
      : item('8번', '캠핑카는 가능', 'block', '동반 제한') +
        item('7번', named('캠핑카와 미자', who), 'pass', '함께 가능')
  const when = offset === 1 ? '한 주 전' : '한 주 뒤'
  const question = offset
    ? `${when}에도 부산항이 나왔을까요?`
    : `같은 주 ${modelName(other.row.model)} 답변은?`
  const shortQuestion = offset ? when + ' 비교' : '같은 주 비교'
  return `<section id="reveal" aria-labelledby="reveal-title">
    <div class="discovery">
      <div class="prompt">${ico('search')} “${titleOf(busan)}”</div>
      <h2 id="reveal-title">${headline}</h2>
      <p>${esc(modelName(row.model))} · ${shortWeek(row.week)} 주 · 부산항 ${rank}번째</p>
    </div>
    <ol class="contrast" aria-label="답변 순서와 캠핑장 수칙 비교">${path}</ol>
    <div class="lookback">
      ${button('history', shortQuestion + ico('arrow'), 'time-trip', shortQuestion + '. ' + question, 'aria-haspopup="dialog"')}
      ${actions}
      <p class="origin">${link('출처 GenRank.com', source(busan))}</p>
    </div>
    ${news}
    ${button('duo', `<span>친구랑 같이 갈 수 있을까?</span>${ico('arrow')}`, 'duo-again', '', 'aria-haspopup="dialog"')}
  </section>`
}
