import { startTrail, trailMotion } from './trail.mjs'
import { alternatives, digest, newsCard } from './arrival.mjs'
import { availability, exampleWeights, harborState, routeCard, routeTarget, soldoutBody, soldoutCard } from './availability.mjs'
import { catalogSection, frame, leads, openView } from './catalog.mjs'
import { busan, summarize, comparisonPair } from './evidence.mjs'
import { compareProofs, compareReadout, notebook } from './notebook.mjs'
import { layout, mountCard, gearName } from './postcard.mjs'
import { startDuo } from './duo-client.mjs'
import { landscape } from './landscape.mjs'
import { startLive } from './live-client.mjs'
import { relocate, relocateBack } from './live-feed.mjs'
import { nearBack, nearby, nearCard } from './near.mjs'
import { evaluate } from './rules.mjs'
import { personal } from './personal.mjs'
import { refreshStatus } from './provenance.mjs'
import {
  exampleAnswer,
  exampleProfile,
  personalBody,
  personalShell,
  personalTitle,
} from './personal-view.mjs'
import { KEY, cleanName, dogName, forget, isMeasure, namesOf, recall, remember } from './remember.mjs'
import {
  presentation,
  ico,
  esc,
  modelName,
  source,
  initial,
  button,
  link,
  create,
  homeRoute,
  nav,
  workspace,
  gearSwitch,
  select,
  shortWeek,
  stateName,
} from './view.mjs'
const $ = (id) => document.getElementById(id)
const data = JSON.parse($('payload').textContent)
const pageTitle = document.title
const initialView = () => openView(data)
let onlyCandidates = false
let live = null // 공개 자료 조회. 파일 끝에서 시작한다.
let duo = null // 친구 창. 파일 끝에서 시작한다.
let view = initialView(),
  profile = initial(),
  pitch = firstPitch(view.focus),
  overlay = '',
  draft,
  modalEpoch = 0,
  copyPending,
  mine = null, // 개인 모달의 임시 상태 { index, example, pinned, before, weekly, from }
  resume = false, // 조건 편집을 마치면 개인 모달로 돌아간다
  fromNear = false, // 조건 편집을 마치면 돌아갈 울산 결과의 요소 ID
  away = null, // 울산이나 다른 후보로 떠나기 전에 보던 부산 답변의 경로와 자리 번호
  unselected = false, // 보던 시설이 모두 사라져 장소를 비워 둔 상태. 사용자가 다시 고르면 끝난다.
  soldout = null, // 만석 가정의 임시 상태 { scope, kg, key }. 프로필과 저장값에는 쓰지 않는다.
  memory = { state: 'empty', raw: null, profile: null }, // 이 탭이 마지막으로 확인한 저장값
  consent = false, // 이 탭이 저장값을 따르고 고쳐도 되는지
  keep = false, // 편집 중인 '기억하기' 선택
  vehicleBase, // 편집 시작 또는 마지막 초기화 당시 검증된 차량 정보
  seen = null // 편집을 연 때의 저장값 원문
const dialog = $('modal'),
  panel = $('panel')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let still = false
const refreshTrail = startTrail(data, () => {
  still = !still
  motion()
}, () => soloHome(true))
function motion() {
  trailMotion(still)
  document.documentElement.classList.toggle('still', still)
  const toggle = document.querySelector('.control [data-do=motion]')
  if (!toggle) return
  toggle.innerHTML = ico(still ? 'play' : 'pause')
  toggle.setAttribute('aria-label', still ? '움직임 켜기' : '움직임 끄기')
  toggle.title = toggle.getAttribute('aria-label')
  const replay = document.querySelector('.control [data-do=replay]')
  replay.hidden = still
  replay.title = replay.getAttribute('aria-label')
}
reduced.addEventListener('change', motion)
motion()
function replay() {
  if (still || reduced.matches) return
  const scene = document.querySelector('.scene')
  for (const a of scene.getAnimations({ subtree: true })) {
    a.currentTime = 0
    a.play()
  }
}
function mini(key) {
  return `<svg class="mini" aria-hidden="true" viewBox="0 0 800 210" preserveAspectRatio="xMidYMid slice">${landscape(key, 'thumb' + key)}</svg>`
}
function firstPitch(c) {
  return { '01': 8, '09': 9, 10: 103, 17: 104 }[c?.key] ?? null
}
// 방금 누른 자리에 새 링크가 오지 않도록, 7번의 새 행동이 보일 만큼만 내린다.
function settleArrival(title) {
  const shown = [title, ...document.querySelectorAll('#reveal .booking a, #reveal .personal-open')]
  const bottom = Math.max(...shown.map((el) => el.getBoundingClientRect().bottom))
  let needed = Math.max(0, Math.ceil(bottom + 2 - innerHeight))
  // 세로로 긴 화면에서만 요약까지 조금 더 내린다. 20px이면 누른 자리에 예약 링크가 오지 않는다.
  const news = innerHeight > 720 && document.querySelector('#reveal .news-open')
  if (news)
    needed = Math.max(needed, Math.min(20, Math.ceil(news.getBoundingClientRect().bottom + 2 - innerHeight)))
  const limit = Math.floor(document.querySelector('.scene').getBoundingClientRect().top)
  window.scrollBy(0, Math.min(needed, limit))
}
// 임시 비교는 이 조건과 답변에서만 유효하다.
const soldoutKey = () => JSON.stringify([profile, view.week, view.model])
function news() {
  const arrived = view.focus?.key === '01' && pitch === 7
  if (!arrived || soldout?.key !== soldoutKey()) soldout = null
  if (away && view.focus?.key !== '01') return [nearBack(away, profile)]
  const restored = document.documentElement.hasAttribute('data-restored')
  // 7번에는 만석 비교와 울산 카드가 이미 있다. 다른 자리에서는 갈 곳이 없을 때만 대안을 낸다.
  const routes = !arrived && view.focus?.key === '01' ? routeCard(data, profile) : ''
  if (view.slug !== busan || (!arrived && !restored)) return [routes]
  const measured = digest(data, profile)
  const { answered, total, camps, weekly, flag } = measured
  const near = arrived ? nearCard(data, profile) : ''
  const card = newsCard(data, profile, { arrived, restored, week: view.week, measured })
  // 부산 안에서 남는 후보를 먼저, 다른 지역을 그다음에 보여 준다.
  const after = arrived ? soldoutCard(data, profile, soldout) + near : ''
  if (!arrived || flag || !weekly.compared || weekly.excluded || !answered)
    return [routes + card, '', Boolean(near), after]
  // 짧은 화면에서는 비교표를 열기 전에도 답변 수와 실제 장소 수가 구별돼야 한다.
  const brief = `${data.weeks.length}주 후보 ${total}/${answered}건 · ${camps.size}곳<br>주 ${weekly.before.count}건 → ${weekly.after.count}건 보기`
  return [card, brief, Boolean(near), after]
}
// 항구 불빛과 상태 안내를 지금 비교에 맞춘다. 요소를 다시 만들지 않아 바뀐 불빛만 움직인다.
function syncHarbor() {
  const harbor = document.querySelector('#soldout-title .harbor')
  if (!harbor) return
  const { lights, status, kicker, title, note, action } = harborState(data, profile, soldout)
  for (const [name, text] of Object.entries({ kicker, title, note, action })) {
    const el = harbor.querySelector('.harbor-' + name)
    if (el.textContent !== text) el.textContent = text
  }
  for (const [i, el] of harbor.querySelectorAll('[data-light]').entries())
    if (el.dataset.light !== lights[i]) el.dataset.light = lights[i]
  $('soldout-status').textContent = status
}
// 카드 안만 다시 그린다. 누른 버튼은 화면의 같은 자리에 두고 초점을 지킨다.
function renderSoldout(action, next) {
  const body = $('soldout-body')
  if (!body) return
  soldout = { scope: 'port', kg: null, ...soldout, ...next, key: soldoutKey() }
  const pressed = () => Array.from(body.querySelectorAll('[data-do]')).find((el) => el.dataset.do === action)
  const top = pressed()?.getBoundingClientRect().top
  body.innerHTML = soldoutBody(data, profile, soldout).html
  syncHarbor() // 위쪽 문구의 높이까지 바뀐 뒤에 버튼 위치를 맞춘다.
  const same = pressed()
  if (same) {
    same.focus({ preventScroll: true })
    if (top !== undefined) window.scrollBy(0, same.getBoundingClientRect().top - top)
  } else {
    $('soldout-result').focus({ preventScroll: true })
    $('soldout-result').scrollIntoView({ block: 'nearest' })
  }
}
// 닫으면 예시와 가정을 버리고 내 조건의 처음 상태로 되돌린다.
function clearSoldout() {
  const changed = soldout && (soldout.scope !== 'port' || soldout.kg)
  soldout = null
  if (!$('soldout-body')) return
  if (changed) $('soldout-body').innerHTML = soldoutBody(data, profile).html
  syncHarbor()
}
// 이미 맞춘 상태면 아무것도 하지 않는다. 다시 그린 카드의 toggle은 안내를 되풀이하지 않는다.
function toggleSoldout(open) {
  if (open === Boolean(soldout)) return
  if (!open) return clearSoldout()
  soldout = { scope: 'port', kg: null, key: soldoutKey() }
  syncHarbor()
}
// 제목을 누르면 click에서 먼저 맞춘다. 페이지 내 찾기처럼 click 없이 여닫힌 경우는 여기서 맞춘다.
document.addEventListener(
  'toggle',
  (e) => {
    if (e.target === $('soldout')) toggleSoldout(e.target.open)
    if (e.target.open && e.target.matches('.ticket-foot details')) e.target.scrollIntoView({ block: 'nearest' })
    if (e.target.matches('.night-switch')) {
      const current = e.target.open ? '.when-out' : '.when-lit'
      const count = e.target.querySelector('.switch-head ' + current).textContent
      const reason = e.target.open ? e.target.querySelector('.switch-result').textContent : '부산항을 포함했어요.'
      $('status').textContent = count + '. ' + reason
    }
  },
  true,
)
function openSoldout() {
  const card = $('soldout')
  if (!card) return
  card.open = true
  toggleSoldout(true)
  $('soldout-title').focus({ preventScroll: true })
  card.scrollIntoView({ block: 'start' })
}
const repeatMs = 400 // 이 시간 안에 이어진 누름은 연속 누름으로 본다.
// 7번 바로가기는 방금 누른 자리에 나타난다. 연속 누름이 끝날 때까지 누를 수 없게 둔다.
function holdJump() {
  const el = document.querySelector('.near-jump')
  if (!el) return
  el.classList.add('is-held')
  setTimeout(() => el.classList.remove('is-held'), repeatMs)
}
function openNear() {
  const card = document.querySelector('.near')
  if (!card) return
  card.open = true
  $('near-title').focus({ preventScroll: true })
  card.scrollIntoView({ block: 'start' })
}
// 7번에는 대안 카드가 없으므로 울산 카드나 만석 비교를 연다.
function openRoutes() {
  const title = $('route-title')
  if (!title) return document.querySelector('.near') ? openNear() : openSoldout()
  title.focus({ preventScroll: true })
  title.scrollIntoView({ block: 'start' })
}
// 떠나기 전의 답변과 자리. 돌아오면 같은 번호를 연다.
const origin = () => ({
  slug: view.slug,
  week: view.week,
  model: view.model,
  id: view.focus.id,
  pitch,
})
// 개인 모달은 다른 시설에서도 열린다. 부산항이면 지금 자리를, 아니면 이미 있던 부산항 원본만 넘긴다.
const portOrigin = () => (view.focus?.key === '01' ? origin() : away)
// quiet: 사용자가 누르지 않은 갱신이라 초점과 스크롤을 건드리지 않는다.
function redraw({ focus = false, step = false, arrive = false, quiet = false } = {}) {
  const active = document.activeElement
  const comparing = active?.closest('.crossing')
  const action = active?.dataset.do,
    id = active?.id
  const nearOpen = document.querySelector('.near')?.open
  $('mast').innerHTML = nav(profile, data.camps.length)
  const soloLink = document.querySelector('#trail a[href="#solo"]')
  if (soloLink) {
    const standard = !namesOf(profile).some(Boolean) && profile.gear === 'camper' &&
      profile.weights.length === 1 && profile.weights[0] === '11' &&
      profile.vehicle === 'unknown' && !profile.length && !profile.height && data.home.id
    soloLink.textContent = standard ? '미자 혼자 8번 → 7번' : '내 조건으로 자리 찾기'
  }
  document.querySelector('main').innerHTML = frame(
    data,
    view,
    workspace(data, view, profile, pitch, true, ...news()),
  )
  live?.place()
  if (nearOpen) document.querySelector('.near')?.setAttribute('open', '')
  motion()
  revealPlace()
  filterPitches()
  document.title = leads(data) ? pageTitle : (view.focus?.name || '캠핑장 찾기') + ' · 미자는 7번까지'
  const nextFocus = action
    ? Array.from(document.querySelectorAll('main button,header button')).find(
        (el) => el.dataset.do === action && el.className === active.className,
      )
    : id ? $(id) : null
  const comparison = document.querySelector('#result.comparison')
  if (dialog.open || quiet) {
    // 모달 뒤의 배경만 다시 계산한다. 초점은 모달이 관리한다.
  } else if (step && comparison && comparing) comparison.focus({ preventScroll: true })
  else if (focus || !nextFocus) $('right').focus({ preventScroll: true })
  else nextFocus.focus({ preventScroll: true })
  const el = $('result')
  $('status').textContent = [
    view.focus?.name,
    el?.querySelector('.eyebrow')?.textContent,
    el?.querySelector('h2')?.textContent,
    el?.querySelector('p')?.textContent,
    $('reveal-title')?.textContent,
    document.querySelector('.time-trip')?.getAttribute('aria-label'),
    document.querySelector('.news.is-arrival .news-text')?.textContent,
  ]
    .filter(Boolean)
    .join('. ')
  if (dialog.open || quiet) return
  if (step && el) {
    const r = el.getBoundingClientRect()
    const header = document.querySelector('.stagehead')
    const top = header.getBoundingClientRect().top
    // On short displays bring the finding into view as far as the stage header allows.
    const finding = $('reveal-title')?.getBoundingClientRect()
    const extra = finding ? Math.min(top, Math.ceil(finding.bottom + 8 - innerHeight)) : 0
    if (arrive && finding) settleArrival($('reveal-title'))
    else if (top < 0 || r.bottom > innerHeight || extra > 0) {
      const offset = Math.max(top - 22, Math.ceil(r.bottom - innerHeight))
      window.scrollBy(0, Math.min(r.top, finding ? Math.max(offset, extra) : offset))
    }
    if (nextFocus && document.activeElement === nextFocus) {
      const bounds = nextFocus.getBoundingClientRect()
      if (bounds.top < 0 || bounds.bottom > innerHeight) el.focus({ preventScroll: true })
    }
  } else if (focus) (note.hasChildNodes() ? note : $('right')).scrollIntoView({ block: 'start' })
  else if (nextFocus?.matches('select')) nextFocus.scrollIntoView({ block: 'nearest' })
}
// from: 울산 카드, 만석 비교, 개인 모달의 후보로 떠날 때만 넘긴다. 다른 경로로 옮기면 복귀 정보도 버린다.
function change(args, focus = true, number = null, from = null) {
  away = from
  unselected = false
  onlyCandidates = false
  view = args === data.route ? initialView() : create(data, args)
  pitch = number ?? firstPitch(view.focus)
  redraw({ focus })
}
function soloHome(fromTrail) {
  if (refreshTrail && location.hash !== '#solo') location.hash = 'solo'
  change(data.home)
  if (fromTrail) (document.querySelector('.to-seven') ?? $('right')).focus({ preventScroll: true })
  if (!leads(data)) window.scrollTo(0, 0)
}
const onHomePage = () => JSON.stringify(data.route) === JSON.stringify(data.home)
// 목차·질문·시설 안내를 지금 자료로 맞춘다. 시설이 답변에서 사라지거나 돌아오면 위치도 옮긴다.
function drawCatalog() {
  const old = $('catalog')
  if (!old) return
  const main = document.querySelector('main')
  const fresh = document.createElement('template')
  fresh.innerHTML = catalogSection(data)
  const next = fresh.content.firstElementChild
  const above = leads(data)
  const moved = above !== Boolean(old.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING)
  if (!moved && old.outerHTML === next.outerHTML) return
  const active = document.activeElement
  const href = old.contains(active) && active.getAttribute('href')
  if (!moved) old.replaceWith(next)
  else {
    old.remove()
    if (above) note.before(next)
    else main.after(next)
  }
  if (href)
    Array.from(next.querySelectorAll('a'))
      .find((el) => el.getAttribute('href') === href)
      ?.focus({ preventScroll: true })
}
// 새 측정 자료로 바꾼다. 조건과 저장값은 그대로 두고, 보던 장소와 자리는 찾을 수 있으면 지킨다.
function replaceData({ weeks, answers, captured }, auto) {
  const home = onHomePage()
  const latest = data.weeks[0]
  Object.assign(data, { weeks, answers, captured })
  refreshTrail?.()
  const move = (route) => relocate(data, latest, route)
  data.home = homeRoute(data)
  // 시설 주소는 답변에서 사라져도 그 시설의 ID를 지킨다.
  const camp = data.catalog?.type === 'camp'
  const { slug: pageSlug, id: pageId } = data.route
  if (home && (!camp || data.home.id === pageId)) data.route = data.home
  else if (pageId) data.route = move(data.route) ?? { slug: pageSlug, ...(camp && { id: pageId }) }
  drawCatalog()
  if (auto) {
    away = null
    unselected = false
    view = initialView()
    pitch = firstPitch(view.focus)
    return redraw({ quiet: true })
  }
  const { slug, week, model, focus } = view
  const own = !unselected && camp && slug === pageSlug && (!focus || focus.id === pageId)
  const kept = own && !focus ? null : move({ slug, week, model, id: focus?.id })
  const back = relocateBack(data, latest, away)
  // 대안과 떠나온 부산항이 모두 사라졌으면 장소를 고르지 않은 채 둔다. 다음 갱신에서도 대신 고르지 않는다.
  // 새 답변의 장소가 비어 있어도 이 상태를 기억한다. 처음부터 비어 있던 답변은 해당하지 않는다.
  unselected ||= !own && !kept && Boolean(away) && !back
  if (!kept && back) view = create(data, back)
  else view = own && !kept ? initialView() : create(data, kept ?? { slug, week, model })
  if (unselected) view.focus = undefined
  if (!kept) {
    pitch = back ? back.pitch : firstPitch(view.focus)
    onlyCandidates = false
  }
  away = kept ? back : null // 부산항으로 돌아왔으면 복귀 정보는 끝났다
  redraw({ focus: true })
  duo?.refresh()
}
// 같은 틀로 만든 두 조각에서 달라진 문구만 옮긴다. 버튼, 링크, 접는 항목은 원래 요소를 그대로 둔다.
function patchText(el, next) {
  if (el.innerHTML === next.innerHTML) return
  if (!el.querySelector('button,a,input,select,details,summary')) {
    el.innerHTML = next.innerHTML
    return
  }
  if (el.childNodes.length !== next.childNodes.length) return
  for (const [i, node] of [...el.childNodes].entries()) {
    const other = next.childNodes[i]
    if (node.nodeName !== other.nodeName) continue
    if (node.nodeType === Node.ELEMENT_NODE) patchText(node, other)
    else if (node.data !== other.data) node.data = other.data
  }
}
// 화면을 다시 그리지 않고 자료의 시각과 경고 문구만 고친다. 열린 창, 초점, 입력, 만석 가정은 그대로다.
function syncStatus(cards) {
  drawCatalog()
  const box = dialog.open ? dialog : document.scrollingElement
  const anchor = document.elementFromPoint(innerWidth / 2, innerHeight / 2)
  const top = anchor?.getBoundingClientRect().top
  const fresh = document.createElement('template')
  for (const el of document.querySelectorAll('.refresh-status')) {
    const week = data.weeks.find((w) => el.textContent.includes('표시 주차 ' + shortWeek(w)))
    fresh.innerHTML = refreshStatus(data, week)
    const next = fresh.content.firstElementChild
    if (el.outerHTML === next.outerHTML) continue
    el.className = next.className
    el.innerHTML = next.innerHTML
  }
  if (cards) {
    const [card, , , after = ''] = news()
    fresh.innerHTML = (card ?? '') + after
    for (const part of ['.news-text', '.near-flag']) {
      const el = document.querySelector(part)
      const next = fresh.content.querySelector(part)
      if (!el || !next || el.innerHTML === next.innerHTML || el.contains(document.activeElement)) continue
      el.innerHTML = next.innerHTML
      el.hidden = next.hidden
    }
    // 열린 주간 비교의 '이번 주'와 날짜 표기도 맞춘다.
    const weekly = dialog.open && overlay === 'personal' && mine && panel.querySelector('.weekly')
    if (weekly) {
      fresh.innerHTML = personalBody(data, profile, mine).html
      const next = fresh.content.querySelector('.weekly')
      if (next) patchText(weekly, next)
    }
  }
  // 위쪽 문구의 길이가 달라져도 보던 내용은 화면의 같은 자리에 둔다.
  const moved = anchor?.isConnected ? anchor.getBoundingClientRect().top - top : 0
  if (moved && box.scrollTop > 0) box.scrollTop += moved
}
let releaseCard
function discardCard() {
  releaseCard?.()
  releaseCard = null
}
const unreadable =
  '저장된 조건을 읽을 수 없어 기본 조건을 써요. 조건 편집에서 지우거나 새로 저장할 수 있어요.'
const notices = {
  ok: '다른 탭에서 조건을 바꿔 최신 값을 불러왔어요. 이 탭에서 하던 변경과 엽서는 버렸어요.',
  empty: '다른 탭에서 저장값을 지워 기본 조건으로 돌아왔어요. 이 탭에서 하던 변경과 엽서는 버렸어요.',
  broken: unreadable,
  version: unreadable,
  blocked: '브라우저가 저장값 읽기를 막아 기본 조건으로 돌아왔어요. 이 브라우저에 정보가 남아 있을 수 있어요.',
  holdCard: '삭제 여부를 확인하지 못해 엽서를 열지 않았어요. 브라우저의 저장 권한을 확인하고 다시 열어 주세요.',
  deletionUnknown: '삭제 여부를 확인하지 못했어요. 브라우저에서 이 사이트의 저장 정보를 확인해 주세요.',
  stale:
    '편집하는 사이 다른 탭에서 저장값이 바뀌어 이 편집은 적용하지 않았어요. 조건 편집을 다시 열어 주세요.',
  saved: '이 브라우저에 조건을 기억했어요.',
  uncertain: '저장 여부를 확인하지 못했어요. 이 브라우저에 정보가 남아 있을 수 있어요. 조건 편집에서 확인하거나 저장값을 지워 주세요.',
  unsaved:
    '이 브라우저에 저장하지 못했어요. 이번 조건은 이 탭에만 적용했고, 전에 기억한 값이 있으면 그대로 남아 있어요.',
  gear: '장비 변경을 저장하지 못했어요. 이 탭에만 적용했어요.',
  example: '예시는 이 탭에만 적용했어요. 기억한 조건은 그대로예요.',
  forgotten: '저장값을 지웠어요. 지금 조건은 이 탭에만 남아 있어요.',
  stuck: '저장값을 지우지 못했어요. 브라우저 설정에서 이 사이트의 데이터를 지워 주세요.',
}
const note = document.createElement('div')
note.id = 'memory-note'
note.setAttribute('role', 'status')
document.querySelector('main').before(note)
let told = ''
function tell(key) {
  told = key
  note.innerHTML = key
    ? `<p>${notices[key]}</p>${button('memory-close', ico('block'), 'iconbtn', '안내 닫기')}`
    : ''
  // 울산 카드에 남은 저장 안내가 상단 안내와 어긋나지 않게 한다.
  for (const outcome of [$('near-outcome'), $('route-outcome')])
    if (outcome?.textContent) outcome.textContent = notices[key] ?? ''
}
// 저장값으로 시작한 방문인지 html[data-restored]로 남긴다.
function markRestored(on) {
  document.documentElement.toggleAttribute('data-restored', on)
  // 모달 안에서 지우면 배경을 다시 그리지 않으므로 재방문 요약만 걷어 낸다.
  if (!on) document.querySelector('.news.is-return')?.remove()
}
function adopt(now) {
  memory = now
  consent = now.state === 'ok'
  profile = consent ? structuredClone(now.profile) : initial()
  soldout = null
}
// 프로필에 묶인 창만 닫는다. 진행 중인 엽서와 복사 안내도 함께 버린다.
function drop() {
  const own = ['profile', 'share', 'personal'].includes(overlay) || (overlay === 'duo' && duo?.isOwn())
  if (!dialog.open || !own) return
  discardCard()
  modalEpoch++
  mine = null
  resume = false
  fromNear = false
  dialog.close()
}
const redrawIdle = () => redraw({ quiet: document.activeElement === document.body })
// 저장값이 밖에서 달라졌으면 최신값으로 다시 그리고 true. 동의하지 않은 탭은 따르지 않는다.
function sync() {
  const now = recall()
  if (now.raw === memory.raw && memory.state === 'uncertain' && now.state === 'ok') {
    memory = now
    if (told === 'uncertain') tell('saved')
    return false
  }
  if (now.raw === memory.raw && now.state === memory.state) return false
  if (!consent) {
    if (now.state === 'blocked') return false
    memory = now
    if (['deletionUnknown', 'holdCard'].includes(told)) tell(now.state === 'empty' ? 'forgotten' : 'stuck')
    else if (now.state === 'empty' && told === 'stuck') tell('')
    return false
  }
  adopt(now)
  if (!consent) markRestored(false)
  onlyCandidates = false
  drop()
  redrawIdle()
  tell(now.state)
  return true
}
window.addEventListener('storage', (e) => {
  if (e.key === null || e.key === KEY) sync()
})
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) sync()
})
// 편집의 동의 선택을 저장소에 반영하고 안내할 말의 키를 준다. 낡은 편집이면 null이다.
function settle() {
  if (keep) {
    const saved = remember(draft, seen)
    if (saved.state === 'stale') return null
    if (!['ok', 'uncertain'].includes(saved.state)) return 'unsaved'
    memory = saved
    consent = true
    return saved.state === 'ok' ? 'saved' : 'uncertain'
  }
  if (consent) return erase()
  return ['stuck', 'deletionUnknown'].includes(told) && memory.state !== 'empty' ? told : ''
}
function rejectStale() {
  if (sync()) return
  drop()
  tell('stale')
}
function erase() {
  const gone = forget(seen)
  if (gone === null) return null
  consent = false
  memory = recall()
  markRestored(false)
  if (gone && memory.state === 'blocked') {
    memory = { ...memory, state: 'deletionUnknown' }
    return 'deletionUnknown'
  }
  return memory.state === 'empty' ? 'forgotten' : 'stuck'
}
// 예시처럼 이 탭에만 적용한 값이 섞이지 않게, 기억한 조건에서 장비만 바꾼다.
function saveGear(gear) {
  if (!consent) return
  const saved = remember({ ...memory.profile, gear }, memory.raw)
  if (saved.state === 'stale') sync()
  else if (saved.state === 'uncertain') {
    memory = saved
    tell('uncertain')
  } else if (saved.state !== 'ok') tell('gear')
  else {
    memory = saved
    if (['gear', 'example', 'uncertain'].includes(told)) tell('')
  }
}
function open(type, title, content) {
  discardCard()
  modalEpoch++
  overlay = type
  panel.innerHTML = `<div class="line pophead"><h2 id="pop-title">${title}</h2>${button('dismiss', ico('block'), 'iconbtn', '닫기')}</div>${content}`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
dialog.addEventListener('close', () => {
  if (!dialog.open) {
    discardCard()
    modalEpoch++
    overlay = ''
    // 배경을 다시 그렸다면 브라우저가 초점을 돌려줄 원래 버튼이 없다.
    // 이때 초점은 닫힌 모달 안에 잠시 남았다가 body로 풀린다.
    const active = document.activeElement
    const lost = mine && (!active || active === document.body || dialog.contains(active))
    const opener = mine && document.querySelector('.personal-open')
    mine = null
    resume = false
    fromNear = false
    if (lost) (opener ?? $('right')).focus({ preventScroll: true })
    // 배경 높이가 달라져 버튼이 화면 밖일 수 있다. 후보로 이동했다면 초점은 #right에 있다.
    if (opener && document.activeElement === opener) opener.scrollIntoView({ block: 'nearest' })
    duo?.closed()
  }
})
// A double tap can straddle a modal boundary. Do not apply its second click
// to the newly exposed control. Keep distinct clicks and keyboard activation.
let notebookTap
const tapEdges = {
  history: '[data-do="dismiss"],[data-do^="row:"]',
  notes: '[data-do="dismiss"],[data-do^="row:"]',
  personal: 'button',
  duo: 'button',
  profile: '[data-do="dismiss"],[data-do="personal-back"],[data-do="forget"],button:not([data-do])',
}
dialog.addEventListener('cancel', () => {
  notebookTap = null
})
// 레이아웃이 바뀐 뒤 같은 지점을 다시 터치할 때만 새 링크를 보호한다.
// 다른 위치를 누르거나 키보드로 새 링크를 선택한 경우에는 기다리지 않는다.
const arrivalMs = 650
// 첫 화면 아래에서 7번을 누르면 예약 링크가 손가락 밑으로 올라올 수 있다.
// 모바일 브라우저의 근처 링크로 좌표를 보정한 click보다 먼저, 같은 곳의 재탭만 취소한다.
document.addEventListener('touchend', (event) => {
  const last = notebookTap
  if (!last?.arrival || !event.cancelable || event.touches.length || event.changedTouches.length !== 1) return
  const point = event.changedTouches[0]
  if (event.timeStamp - last.time < arrivalMs && Math.hypot(point.clientX - last.x, point.clientY - last.y) <= 8)
    event.preventDefault()
}, {capture:true, passive:false})
const tapLimit = (previous, e) =>
  previous.arrival && e.target.closest('.near-jump,.booking a') ? arrivalMs : repeatMs
const repeats = (previous, e, type) =>
  previous &&
  previous.type === type &&
  e.timeStamp - previous.time < tapLimit(previous, e) &&
  Math.hypot(e.clientX - previous.x, e.clientY - previous.y) <= 8 &&
  (e.detail > 1 || type === 'touch')
// 후보로 이동한 뒤 같은 자리의 두 번째 누름이 #right의 초점을 빼앗지 않게 한다.
// mousedown에는 pointerType이 없어 직전 pointerdown의 값을 쓴다.
let pressType
document.addEventListener('pointerdown', (e) => (pressType = e.pointerType), true)
document.addEventListener(
  'mousedown',
  (e) => {
    if (notebookTap?.go && !dialog.open && repeats(notebookTap, e, pressType)) e.preventDefault()
  },
  true,
)
// 변경 알림을 놓친 탭에서는 제목, 자리, 주간 근거, 예약 링크를 한 동작으로 다시 판정한다.
// 화면이 바뀌었으면 새 조건과 판정을 먼저 보여 주고, 사용자가 다시 선택할 때까지 이동하지 않는다.
function staleAction(e) {
  if (e.target.closest('[data-do=forget]')) return false // 삭제는 편집을 시작할 때 본 값과 대조한다.
  if (!e.target.closest('button, a[href], summary') || !sync()) return false
  e.preventDefault()
  e.stopPropagation()
  return true
}
const tapOf = (e, linksOnly, go) => ({
  type: e.pointerType,
  x: e.clientX,
  y: e.clientY,
  time: e.timeStamp,
  arrival: e.pointerType === 'touch' && Boolean(e.target.closest('.to-seven')),
  linksOnly,
  go,
})
document.addEventListener('auxclick', staleAction, true)
document.addEventListener(
  'click',
  (e) => {
    if (staleAction(e)) {
      // 연속 누름의 두 번째가 방금 갱신된 화면을 실행하지 않게 한다. 키보드는 막지 않는다.
      notebookTap = e.detail ? tapOf(e, false, true) : null
      return
    }
    const previous = notebookTap
    notebookTap = null
    if (!e.detail) return
    if (repeats(previous, e, e.pointerType) && (!previous.linksOnly || e.target.closest('a[href]'))) {
      e.preventDefault()
      e.stopPropagation()
      notebookTap = previous
      return
    }
    const edges = dialog.open && tapEdges[overlay]
    const boundary =
      e.target.closest('#trail a[href="#solo"],[data-do="trail-duo"],[data-do="duo"],[data-duo],[data-do="live-apply"],[data-do="live-show"],[data-do="history"],[data-do="notes"],[data-do="personal"],[data-do="news"],[data-do^="near-"],[data-do^="route-"],[data-do^="soldout-"],.soldout button,#soldout-title,#near-title,.near-jump,.soldout-jump,.night-switch summary,.ticket-foot summary,.opening-ticket,.to-seven') ||
      (edges && (e.target === dialog || e.target.closest(edges)))
    // 버튼을 누른 자리에 예약 링크가 나타나거나, 새 탭 링크를 두 번 누를 수 있다.
    // 이때는 같은 자리의 링크만 막는다.
    const linksOnly = !boundary && (e.target === dialog || e.target.closest('button,a[target="_blank"]'))
    if (boundary || linksOnly) {
      const go = e.target.closest('#trail a[href="#solo"],.to-seven,.ticket-foot summary,.go-place,.other-go,.soldout-go,.spare-pitches button,.weight-preview,.near-go,.route-go,.near-return,.near-jump,.live-top')
      notebookTap = tapOf(e, Boolean(linksOnly), Boolean(go))
    }
  },
  true,
)
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) dialog.close()
})
const field = (id, title, value, unit) =>
  `<label class="field">${title}<span><input id="${id}" type="text" inputmode="decimal" autocomplete="off" value="${esc(value)}"><i>${unit}</i></span></label>`
const weightLabel = (name) => (name.trim() ? '체중' : '미자 체중')
function startEdit() {
  draft = structuredClone(profile)
  vehicleBase = profile
  keep = consent
  seen = memory.raw
  edit()
}
function edit() {
  const isCar = draft.gear === 'camper'
  const single = draft.weights.length === 1
  const names = namesOf(draft)
  const dog = (kg, i) => `<div class="fields per-dog">
   <label class="field">${single ? '' : i + 1 + '번째 '}이름 (선택)<span><input id="name${i}" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="24" placeholder="${single ? '미자' : ''}" value="${esc(names[i])}"></span></label>
   ${field('kg' + i, single ? weightLabel(names[i]) : i + 1 + '번째 체중', kg, 'kg')}</div>`
  const stored =
    memory.state === 'blocked'
      ? ' 지금은 브라우저가 저장을 막고 있어요.'
      : memory.raw !== null && !consent
        ? ' 이 브라우저에 다른 저장값이 있어요. 기억하기를 선택하고 적용하면 새 조건으로 바뀌어요.'
        : ''
  const types = [
    ['unknown', '아직 몰라요'],
    ['small', '승용·승합·포터 개조형'],
    ['large', '버스·트럭 개조형'],
    ['caravan', '개인 카라반'],
  ]
  open(
    'profile',
    '반려견과 장비 설정',
    `${resume ? `<div class="personal-return">${button('personal-back', '변경 없이 돌아가기', 'light')}</div>` : ''}<form id="settings"><fieldset><legend>함께 갈 반려견</legend><div class="counts">${[1, 2, 3, 4].map((n) => button('count:' + n, n + '마리', '', null, 'aria-pressed="' + (draft.weights.length === n) + '"')).join('')}</div>
 ${draft.weights.map(dog).join('')}
 ${single ? field('cm', '체고 · 발끝에서 어깨까지 (선택)', draft.height, 'cm') : ''}</fieldset>
 <fieldset><legend>가져갈 장비</legend>${gearSwitch(draft)}
 ${isCar ? `<div class="fields"><label class="vehicle">차종 ${select('차종', 'vehicle', types, draft.vehicle)}</label>${field('length', '차량 전장 (선택)', draft.length, 'm')}</div>` : ''}</fieldset>
 <p class="hint">선택 정보는 규정에 필요할 때만 사용해요. 이 창에서 입력한 값은 서버로 보내지 않아요.</p>
 <div class="remember"><label class="opt"><input type="checkbox" id="remember" autocomplete="off"${keep ? ' checked' : ''}> 이 브라우저에 기억하기</label>${memory.raw !== null ? button('forget', '저장값 지우기', 'light') : ''}
 <p>다음 주에도 같은 조건으로 달라진 후보를 볼 수 있어요. 이름과 조건을 이 브라우저에만 저장해요. 함께 쓰는 기기라면 선택하지 마세요.${stored}</p><p role="status" id="remember-note"></p></div>
 <p class="err" role="alert" id="validation"></p>
 <div class="actions">${button('reset', ico('reset') + ' 초기화', 'light')}<button class="primary">조건 적용 ${ico('arrow')}</button></div></form>`,
  )
}
// 폼을 다시 그려도 누른 버튼의 초점과 스크롤을 지킨다.
function reedit(action) {
  const scroll = dialog.scrollTop
  edit()
  dialog.scrollTop = scroll
  ;(panel.querySelector(`[data-do="${action}"]`) ?? $('remember')).focus()
}
function clearInvalid() {
  const field = panel.querySelector('#settings [aria-invalid]')
  if (!field) return
  field.removeAttribute('aria-invalid')
  field.removeAttribute('aria-describedby')
  $('validation').textContent = ''
}
function invalid(el, message) {
  clearInvalid()
  const feedback = $('validation')
  const row = el.closest('.fields') ?? el.closest('.field')
  row.after(feedback)
  feedback.textContent = message
  el.setAttribute('aria-invalid', 'true')
  el.setAttribute('aria-describedby', feedback.id)
  el.focus({ preventScroll: true })
  const top = panel.querySelector('.pophead').getBoundingClientRect().bottom
  dialog.scrollTop += el.closest('.field').getBoundingClientRect().top - top - 8
}
panel.addEventListener('input', (e) => {
  if (overlay !== 'profile') return
  if (e.target.hasAttribute('aria-invalid')) clearInvalid()
  if (e.target.id === 'name0' && draft.weights.length === 1)
    $('kg0').closest('label').firstChild.data = weightLabel(e.target.value)
})
function readDraft() {
  keep = $('remember').checked
  draft.names = draft.weights.map((_, i) => $('name' + i).value)
  draft.weights = draft.weights.map((_, i) => $('kg' + i).value.trim())
  draft.height = $('cm')?.value.trim() || ''
  if ($('vehicle')) draft.vehicle = $('vehicle').value
  if ($('length')) draft.length = $('length').value.trim()
}
panel.addEventListener('submit', (e) => {
  e.preventDefault()
  if (e.target.id !== 'settings') return // 친구 창의 폼은 duo-client.mjs가 맡는다
  if (sync()) return
  readDraft()
  for (const el of panel.querySelectorAll('input[inputmode="decimal"]')) {
    const v = el.value.trim()
    if (!v && !el.id.startsWith('kg')) continue
    if (v.length > 32) {
      return invalid(el, '숫자와 소수점을 합쳐 32자 이내로 입력해 주세요.')
    }
    if (!isMeasure(v)) {
      return invalid(el, '0보다 큰 숫자를 입력하세요. 소수점은 점으로 적어 주세요.')
    }
  }
  const names = draft.names.map(cleanName)
  if (names.includes(null)) {
    return invalid($('name' + names.indexOf(null)), '이름은 12자까지 적어 주세요. 꺾쇠(< >)와 보이지 않는 문자는 쓸 수 없어요.')
  }
  draft.names = names
  // Only fields visible in this form have passed validation.
  if (draft.gear === 'tent') {
    draft.length = vehicleBase.length
    draft.vehicle = vehicleBase.vehicle
  }
  const outcome = settle()
  if (outcome === null) return rejectStale()
  profile = draft
  onlyCandidates = false
  tell(outcome)
  // 저장이나 삭제에 실패하면 안내가 가려지지 않게 모달을 닫는다.
  if (resume && !['unsaved', 'stuck', 'uncertain', 'deletionUnknown'].includes(outcome)) {
    resume = false
    redraw()
    showPersonal()
    if (outcome) $('personal-status').textContent += ' ' + notices[outcome]
    return
  }
  const near = fromNear
  dialog.close()
  if (near) showNear(outcome, near)
  else redraw({ focus: true })
})
// 편집을 시작한 울산 카드를 펼친 채 새 판정에 초점을 둔다. 저장 안내도 그 자리에서 보인다.
function showNear(outcome, id) {
  redraw()
  const result = $(id)
  if (!result) {
    // 바꾼 조건으로 부산항에 갈 수 있으면 대안 카드가 사라진다. 새 판정을 보여 준다.
    if (id === 'route-result') redraw({ focus: true })
    return
  }
  const card = result.closest('details')
  if (card) card.open = true
  if (outcome) $(id.replace('result', 'outcome')).textContent = notices[outcome]
  result.focus({ preventScroll: true })
  result.scrollIntoView({ block: 'center' })
}
function showPersonal() {
  open('personal', personalTitle, personalShell)
  renderPersonal('dismiss')
}
function renderPersonal(action) {
  const { html, status } = personalBody(data, profile, mine)
  const pressed = () =>
    Array.from(panel.querySelectorAll('[data-do]')).find((el) => el.dataset.do === action)
  const top = pressed()?.getBoundingClientRect().top
  const scroll = dialog.scrollTop
  $('personal-body').innerHTML = html
  const next = pressed()
  ;(next ?? $('personal-condition')).focus({ preventScroll: true })
  // 위쪽 내용의 높이가 달라져도 누른 버튼은 화면의 같은 자리에 둔다.
  dialog.scrollTop = scroll
  if (next && top !== undefined) dialog.scrollTop += next.getBoundingClientRect().top - top
  $('personal-status').textContent = status
}
const jumps = {
  evidence: '#personal-answer-title',
  candidate: '.go-place',
  table: '.personal-table [aria-pressed="true"]',
}
function jump(to) {
  const el = panel.querySelector(jumps[to])
  if (!el) return
  el.focus({ preventScroll: true })
  el.scrollIntoView({ block: to === 'evidence' ? 'start' : 'center' })
}
// 주간 비교의 한 항목을 펼치고 제목에 초점을 둔다. 'card'는 카드 전체다.
function spotlight(name) {
  const box = Array.from(panel.querySelectorAll('details[data-weekly]')).find(
    (el) => el.dataset.weekly === name,
  )
  if (!box) return
  for (let el = box; el; el = el.parentElement.closest('details')) el.open = true
  const head = box.querySelector('summary')
  head.focus({ preventScroll: true })
  head.scrollIntoView({ block: 'center' })
}
function openNews() {
  mine = { index: data.answers.indexOf(view.row), example: null, pinned: false }
  resume = false
  showPersonal()
  spotlight(digest(data, profile).target)
}
// 근거를 열었던 버튼으로 돌아간다. 그사이 접었더라도 다시 펼친다.
function weeklyBack() {
  const el = mine && panel.querySelector(`[data-do="weekly:${mine.from}"]`)
  if (!el) return
  for (let box = el.closest('details'); box; box = box.parentElement.closest('details')) box.open = true
  el.focus({ preventScroll: true })
  el.scrollIntoView({ block: 'center' })
}
function personalAction(key, val, action) {
  if (!dialog.open || overlay !== 'personal' || !mine) return
  // 다시 그리거나 조건 편집으로 넘어가기 전에 펼친 항목을 기억한다.
  mine.weekly = Array.from(panel.querySelectorAll('details[data-weekly][open]'), (el) => el.dataset.weekly)
  switch (key) {
    case 'answer':
    case 'weekly':
      mine.index = Number(val)
      mine.from = key === 'weekly' ? mine.index : null
      if (mine.example) mine.pinned = true
      break
    case 'example':
      if (!mine.example) {
        mine.before = mine.index
        mine.pinned = false
      }
      if (!mine.pinned) mine.index = exampleAnswer(data) ?? mine.index
      mine.example = val
      break
    case 'personal-mine':
      if (!mine.example) return
      mine.index = mine.before
      mine.example = null
      break
    case 'personal-apply':
      if (!mine.example) return
      profile = { ...exampleProfile(profile, mine.example), names: namesOf(profile).slice(0, 1) }
      if (consent) tell('example')
      mine.example = null
      onlyCandidates = false
      redraw()
      break
    case 'other': {
      if (mine.example) return
      // 이동 직전에 현재 조건으로 다시 찾는다.
      const spot = alternatives(personal(data, profile).rows).find(({ camp }) => camp.id === val)
      if (!spot) return
      const { slug, week, model } = spot.row
      dialog.close()
      change({ slug, week, model, id: spot.camp.id }, true, null, spot.camp.key === '01' ? null : portOrigin())
      return
    }
    case 'other-edit':
    case 'personal-edit':
      mine.example = null
      resume = true
      startEdit()
      panel.querySelector('[data-do=dismiss]').focus({ preventScroll: true })
      return
    case 'go': {
      if (mine.example) return
      // 이동 직전에 현재 조건으로 다시 판정한다.
      const entry = personal(data, profile).rows.find((r) => r.index === mine.index)
      const item = entry?.items[Number(val)]
      if (item?.verdict.state !== 'pass') return
      const port = item.camp.key === '01'
      if (port && evaluate('01', profile, 7).state !== 'pass') return
      const { slug, week, model } = entry.row
      dialog.close()
      change({ slug, week, model, id: item.place.id }, true, port ? 7 : null, port ? null : portOrigin())
      return
    }
  }
  renderPersonal(action)
  if (key === 'weekly') jump('evidence')
}
function directory() {
  const line = (c) =>
    button(
      'dir:' + c.key,
      `${mini(c.key)}<b>${esc(c.name)}</b><small>${c.label} · ${c.kind === '금지' ? '동반 제한' : c.key === '28' ? '휴장·규정 확인' : c.kind === '보류' ? '자료 불일치' : c.kind + ' 규정'}</small>${ico('arrow')}`,
      'dirrow',
    )
  open(
    'directory',
    `캠핑장 ${data.camps.length}곳`,
    `<p class="hint">공식 수칙을 대조한 곳이에요. 선택한 장소가 실제로 나온 최근 답변을 열어요.</p><label class="search">${ico('search')}<input id="query" placeholder="캠핑장 또는 지역 찾기" aria-label="캠핑장 또는 지역 찾기"></label>
 <div class="dirlist">${data.camps.map(line).join('')}<p id="notfound" hidden>해당하는 캠핑장이 없어요.</p></div>`,
  )
  $('query').oninput = (e) => {
    const norm = (v) => v.replaceAll(/\s/g, '').toLowerCase()
    let count = 0
    for (const el of panel.querySelectorAll('.dirrow')) {
      el.hidden = !norm(el.textContent).includes(norm(e.target.value))
      if (!el.hidden) count++
    }
    $('notfound').hidden = count > 0
  }
}
function notes(compare = false) {
  const story = summarize(data)
  const pair = compare && comparisonPair(story, data.weeks, view.row)
  open(
    pair ? 'history' : 'notes',
    pair ? '부산항은 몇 번째였을까요?' : '발견 노트',
    notebook(data, story, pair),
  )
}

function compareAnswer(index) {
  if (!dialog.open || overlay !== 'history') return
  const story = summarize(data)
  const pair = comparisonPair(story, data.weeks, view.row)
  const selected = story.rows.find((r) => r.index === index)
  if (!pair || !selected) return
  const grid = panel.querySelector('.rank-table')
  grid.querySelector('[aria-pressed="true"]').setAttribute('aria-pressed', 'false')
  grid.querySelector(`[data-do="compare:${index}"]`).setAttribute('aria-pressed', 'true')
  $('readout').innerHTML = compareReadout(pair.current, selected)
  $('compare-proofs').innerHTML = compareProofs(pair.current, selected)
  panel.querySelector('.compare-next')?.setAttribute('aria-pressed', String(selected === pair.peer))
}

function share() {
  // 안내를 닫아도 삭제 확인을 못 한 이전 프로필은 공유에 쓰지 않는다.
  if (memory.state === 'deletionUnknown') {
    tell('holdCard')
    note.scrollIntoView({ block: 'nearest' })
    return
  }
  const c = view.focus
  const ev = evaluate(c.key, profile, pitch)
  const dogs = structuredClone(profile)
  const names = namesOf(dogs)
  const hasName = names.some(Boolean)
  // 이름을 숨길 때는 미자로 오해하지 않게 '반려견'으로 적는다.
  const make = (showName) => {
    const who = showName || !hasName ? dogName(dogs) : '반려견'
    const { gear, detail } = presentation(c, dogs, pitch, ev, who)
    const info = {
      c,
      gear,
      pitch,
      count: dogs.weights.length,
      total: data.camps.length,
      state: ev.state,
      detail,
      week: view.week,
      model: modelName(view.model),
    }
    const backup = []
    if (c.key === '01' && pitch === 7 && ev.state === 'pass') {
      const { answered, total, after, seats } = availability(data, dogs)
      if (seats.length) backup.push('A7이 찼다면 ' + seats.join('·') + '번도 예약처에서 확인해 주세요.')
      if (answered && total) {
        const period = `${data.weeks.at(-1)}~${data.weeks[0]} 시작 주`
        backup.push(`부산 AI 답변 ${answered}건 중 후보가 있는 답변은 ${total}건, 부산항을 빼면 ${after}건입니다. (${period})`)
        // 엽서 하단의 밤바다 띠와 대체 텍스트가 함께 쓴다.
        info.night = {
          key: `부산항을 빼면 후보가 있는 답변 ${total}건 → ${after}건`,
          notes: [
            `부산 AI 답변 ${answered}건 · ${period} · 동반 수칙 기준`,
            ...(seats.length ? [`A7이 찼다면 ${seats.join('·')}번도 예약처에서 확인`] : []),
          ],
        }
      }
    }
    const lines = [
      `${c.name}${pitch ? ' ' + pitch + '번' : ''} · ${stateName[ev.state]}`,
      gearName[gear] + ' · 반려견 ' + info.count + '마리',
      ...detail,
      ...backup,
      ev.state === 'check'
        ? ev.ask
        : ev.state === 'block'
          ? '이 조건으로는 이 자리를 추천하지 않아요.'
          : '예약 전 반려견과 장비 수칙을 확인해 주세요.',
      ...(c.key === '01'
        ? ['중소형견 15kg 미만, 최대 2마리. 리드줄과 행동 제한 수칙을 확인하세요.', c.links[2][1]]
        : []),
      `규정 확인 ${c.checked} · 잔여석 미확인`,
      c.links[0][1],
      `${view.week} 주 · ${modelName(view.model)} · 출처 GenRank.com`,
      source(c.slug),
    ]
    return { info, lines }
  }
  const { info, lines } = make(false)
  open('share', hasName ? '우리 개의 캠핑 엽서' : '미자의 캠핑 엽서', layout(info, lines, hasName))
  releaseCard = mountCard(dialog, make, { names, weights: dogs.weights }, sync, () => {
    modalEpoch++
    $('copy-status').textContent = ''
  })
}
// 엽서와 친구 창이 함께 쓴다. 앞선 복사가 끝나기 전에는 새로 시작하지 않는다.
async function copy(target = $('copy-status'), area = panel.querySelector('textarea')) {
  if (copyPending) {
    const token = modalEpoch
    const waiting = '앞선 복사가 끝난 뒤 다시 눌러 주세요.'
    target.textContent = waiting
    await copyPending.catch(() => {})
    if (token === modalEpoch && dialog.open && target.textContent === waiting)
      target.textContent = '이제 다시 복사할 수 있어요.'
    return
  }
  const token = ++modalEpoch
  target.textContent = '복사 중이에요.'
  try {
    copyPending = navigator.clipboard.writeText(area.value)
    await copyPending
    if (token === modalEpoch && dialog.open) target.textContent = '복사했어요.'
  } catch {
    if (token !== modalEpoch || !dialog.open) return
    area.hidden = false
    area.focus()
    area.select()
    target.textContent = '복사 권한이 없어요. 선택된 문구를 직접 복사해 주세요.'
  } finally {
    copyPending = null
  }
}
document.addEventListener('change', (e) => {
  const id = e.target.id
  if (['only', 'week', 'model', 'question'].includes(id) && sync()) return
  if (id === 'only') {
    onlyCandidates = e.target.checked
    filterPitches()
    return
  }
  if (!['week', 'model', 'question'].includes(id)) return
  const route = { slug: view.slug, week: view.week, model: view.model }
  route[id === 'question' ? 'slug' : id] = e.target.value
  change(route, false)
})
document.addEventListener('keydown', (e) => {
  if (
    e.key === 'Enter' &&
    e.repeat &&
    e.target.closest(
      '#trail button,#trail summary,#trail a,.skip,.opening-ticket,.night-switch summary,.ticket-foot summary,.crossing button,.time-trip,.booklet button,[data-do=dismiss],.personal-open,.news-open,.personal button,.personal summary,.personal-return button,.near summary,.near button,.routes button,.soldout summary,.soldout button,.near-back button,[data-do^="live-"],[data-do=duo],[data-duo],#duo-form,.duo summary,#settings,a[target="_blank"]',
    )
  )
    e.preventDefault()
})
document.addEventListener('click', (e) => {
  if (e.target.closest('.scene .dubu')) return replay()
  // 여닫기는 브라우저가 이 처리 직후에 한다. 키보드로 눌러도 click이 온다.
  if (e.target.closest('#soldout-title')) {
    if (!e.defaultPrevented) toggleSoldout(!$('soldout').open)
    return
  }
  if (e.target.closest('.soldout-jump')) {
    e.preventDefault()
    return openSoldout()
  }
  if (e.target.closest('.near-jump')) {
    e.preventDefault()
    return openNear()
  }
  const target = e.target.closest('button[data-do]')
  if (!target) return
  const [key, val] = target.dataset.do.split(':')
  switch (key) {
    case 'live-apply':
      live?.apply()
      break
    case 'live-retry':
      live?.retry()
      break
    case 'live-show':
      live?.show()
      break
    case 'memory-close':
      tell('')
      $('right').focus({ preventScroll: true })
      break
    case 'skip': {
      const target = document.querySelector('#result button, #result a:not([tabindex="-1"])') || $('right')
      target.focus({ preventScroll: true })
      target.scrollIntoView({ block: 'nearest' })
      break
    }
    case 'replay':
      replay()
      break
    case 'motion':
      still = !still
      motion()
      break
    case 'home':
      soloHome(false)
      break
    case 'dismiss':
      dialog.close()
      break
    case 'trail-duo':
    case 'duo':
      duo?.begin(target)
      break
    case 'directory':
      directory()
      break
    case 'history':
      notes(true)
      break
    case 'compare':
      compareAnswer(Number(val))
      break
    case 'notes':
      notes()
      break
    case 'row':
      dialog.close()
      change(data.answers[Number(val)])
      break
    case 'personal':
      mine = { index: data.answers.indexOf(view.row), example: null, pinned: false }
      resume = false
      showPersonal()
      break
    case 'personal-back':
      if (!resume || !mine) break
      resume = false
      showPersonal()
      break
    case 'news':
      openNews()
      break
    case 'route-open':
      openRoutes()
      break
    case 'route-others':
      mine = { index: data.answers.indexOf(view.row), example: null, pinned: false }
      resume = false
      showPersonal()
      spotlight('others')
      break
    case 'route-busan': {
      // 이동 직전에 현재 조건으로 다시 찾는다.
      const spot = routeTarget(data, profile)
      if (spot?.camp.id !== val) break
      const { slug, week, model } = spot.row
      change({ slug, week, model, id: val }, true, null, origin())
      break
    }
    case 'near-edit':
    case 'route-edit':
      resume = false
      startEdit()
      fromNear = key === 'near-edit' ? 'near-result' : 'route-result'
      if (profile.vehicle === 'unknown') $('vehicle')?.focus()
      else if (!profile.length) $('length')?.focus()
      break
    case 'near-go':
    case 'route-ulsan': {
      // 이동 직전에 현재 조건으로 다시 판정한다.
      const move = nearby(data, profile)?.move
      if (!move) break
      change(move.route, true, move.n, origin())
      break
    }
    case 'near-record': {
      const records = $(target.getAttribute('aria-controls'))
      records.hidden = !records.hidden
      target.setAttribute('aria-expanded', String(!records.hidden))
      target.focus({ preventScroll: true }) // Safari는 누른 버튼에 초점을 주지 않는다.
      break
    }
    case 'near-return':
      if (away) change(away, true, away.pitch)
      break
    case 'soldout-open':
      openSoldout()
      break
    case 'soldout-scope':
      if (['seat', 'port'].includes(val)) renderSoldout(target.dataset.do, { scope: val })
      break
    case 'weight-preview':
      renderSoldout('weight-preview', { kg: '8.1' })
      {
        const shift = document.querySelector('.soldout-shift')
        if (shift) {
          shift.focus({ preventScroll: true })
          const score = $('soldout-result')
          if (shift.getBoundingClientRect().bottom - score.getBoundingClientRect().top <= innerHeight - 20)
            score.scrollIntoView({ block: 'start' })
          else shift.scrollIntoView({ block: 'center' })
        }
      }
      break
    case 'soldout-example':
      if (exampleWeights.includes(val)) renderSoldout(target.dataset.do, { kg: val })
      break
    case 'soldout-mine':
      renderSoldout(target.dataset.do, { kg: null })
      break
    case 'spare': {
      const n = Number(val)
      if (pitch !== 7 || view.focus?.key !== '01' || soldout?.scope !== 'seat' || soldout.kg ||
          soldout.key !== soldoutKey() || !availability(data, profile).seats.includes(n)) break
      pitch = n
      redraw({ focus: true })
      break
    }
    case 'soldout-close':
      clearSoldout()
      $('soldout').open = false
      $('soldout-title').focus({ preventScroll: true })
      $('soldout-title').scrollIntoView({ block: 'nearest' })
      break
    case 'soldout-ulsan':
      if (!soldout?.kg) openNear()
      break
    case 'soldout-go': {
      if (soldout?.kg) break
      // 이동 직전에 현재 조건으로 다시 찾는다.
      const spot = alternatives(personal(data, profile).rows).find(({ camp }) => camp.id === val)
      if (!spot) break
      const { row, camp } = spot
      change({ slug: row.slug, week: row.week, model: row.model, id: camp.id }, true, null, origin())
      break
    }
    case 'weekly-open':
      spotlight(target.dataset.do.slice(key.length + 1))
      break
    case 'weekly-back':
      weeklyBack()
      break
    case 'other':
    case 'other-edit':
    case 'answer':
    case 'weekly':
    case 'example':
    case 'personal-mine':
    case 'personal-apply':
    case 'personal-edit':
    case 'go':
      personalAction(key, val, target.dataset.do)
      break
    case 'jump':
      jump(val)
      break
    case 'profile':
      resume = false
      startEdit()
      break
    case 'reset':
      keep = $('remember').checked
      vehicleBase = initial()
      draft = structuredClone(vehicleBase)
      reedit(target.dataset.do)
      break
    case 'forget': {
      readDraft()
      const outcome = erase()
      if (outcome === null) return rejectStale()
      tell(outcome)
      keep = false
      seen = memory.raw
      reedit(target.dataset.do)
      $('remember-note').textContent = notices[outcome]
      break
    }
    case 'count':
      readDraft()
      draft.weights = Array.from({ length: Number(val) }, (_, i) => draft.weights[i] ?? '')
      if (draft.weights.length > 1) draft.height = ''
      reedit(target.dataset.do)
      break
    case 'gear':
      if (dialog.open && overlay === 'profile') {
        readDraft()
        draft.gear = val
        reedit(target.dataset.do)
      } else {
        if (profile.gear === val && told !== 'gear') break
        onlyCandidates = false
        profile.gear = val
        redraw({ step: true })
        saveGear(val)
      }
      break
    case 'place': {
      // 울산에서 보던 시설을 다시 고르면 번호와 복귀 경로를 지킨다.
      const same = away && val === view.focus?.id
      change({ ...view, id: val }, true, same ? pitch : null, same ? away : null)
      break
    }
    case 'dir': {
      const c = data.camps.find((c) => c.key === val)
      const row = data.answers.find((r) => r.slug === c.slug && r.places.some((p) => p.id === c.id))
      if (!row) {
        open(
          'archive',
          c.name,
          `<p>최근 네 주 동안 기준 질문에 등장하지 않았어요. ${link('공식 수칙', c.links[0][1])}</p>`,
        )
        break
      }
      dialog.close()
      change({ ...row, id: c.id })
      break
    }
    case 'pitch':
      if (target.classList.contains('return-eight')) onlyCandidates = false
      pitch = Number(val)
      // 자리 목록에서 고르면 위쪽 판정으로 돌아가는 기존 경로를 쓴다.
      redraw({ step: true, arrive: !target.closest('.slots') })
      if (e.detail && target.matches('.to-seven')) holdJump()
      break
    case 'share':
      share()
      break
    case 'copy':
      copy()
      break
  }
})
window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    discardCard()
    notebookTap = null
    modalEpoch++
    mine = null
    resume = false
    if (duo?.keepResult()) duo.clearCopy()
    else dialog.close()
    const known = memory.raw
    const followed = consent
    const now = recall()
    if (followed) adopt(now)
    else {
      memory = now
      profile = initial()
    }
    markRestored(consent)
    change(data.route, false)
    if (followed && now.raw !== known) tell(now.state)
    duo?.enter() // 받은 링크가 주소에 남아 있으면 다시 연다
  }
})
function filterPitches() {
  const filter = $('only')
  if (!filter) {
    onlyCandidates = false
    return
  }
  filter.checked = onlyCandidates
  for (const section of document.querySelectorAll('.numbers')) {
    for (const slot of section.querySelectorAll('.slot'))
      slot.hidden = onlyCandidates && !slot.classList.contains('pass')
    section.hidden = !section.querySelector('.slot:not([hidden])')
  }
}
function revealPlace() {
  const list = document.querySelector('.places'),
    item = list?.querySelector('.active')
  if (!item) return
  const area = list.getBoundingClientRect(),
    rect = item.getBoundingClientRect()
  if (rect.right > area.right || rect.left < area.left) list.scrollLeft += rect.right - area.right + 4
  if (rect.bottom > area.bottom) list.scrollTop += rect.bottom - area.bottom
}
revealPlace()

adopt(recall())
if (consent) {
  markRestored(true)
  redrawIdle()
} else if (['broken', 'version'].includes(memory.state)) tell(memory.state)

// Do not offer a live action while the static document is still arriving.
document.querySelector('.to-seven')?.removeAttribute('disabled')

// build.mjs가 __LIVE__를 상수로 바꾼다. 기본 빌드에서는 false라 조회 코드가 빠진다.
live = __LIVE__
  ? startLive({ data, canReplace: () => !dialog.open && onHomePage(), replace: replaceData, sync: syncStatus })
  : null

duo = startDuo({
  data,
  dialog,
  panel,
  copy,
  sync,
  live: () => live,
  show(html) {
    mine = null
    resume = false
    fromNear = false
    open('duo', '친구랑 같이 갈 수 있을까?', html)
  },
  own() {
    if (memory.state !== 'deletionUnknown') return profile
    // 엽서처럼, 삭제 확인을 못 한 이전 프로필은 공유할 링크에 쓰지 않는다.
    dialog.close()
    tell('deletionUnknown')
    note.scrollIntoView({ block: 'nearest' })
    return null
  },
})
duo.enter()
