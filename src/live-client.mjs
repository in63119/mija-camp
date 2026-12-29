// MIJA_LIVE=1로 만든 화면에서만 쓴다. 공개 파일을 읽기만 하고 사용자 값은 보내지 않는다.
import {
  FEED_URL,
  INTERVAL,
  STALE,
  isPastWeek,
  isStale,
  kstSunday,
  parseFeed,
  pinsOf,
  relation,
} from './live-feed.mjs'
import { kst } from './provenance.mjs'

const SLOW = 2_000
const LIMIT = 12_000
const AGAIN = 60_000 // 탭을 자주 오가도 실패한 조회를 연달아 반복하지 않는다
const MAX_LENGTH = 4_000_000
const MINUTE = 60_000

/**
 * KST 일요일이 바뀌면 onChange를 부른다. 돌려준 함수는 지금 바로 다시 본다.
 * 기기가 잠들면 긴 타이머가 밀리므로 매분 정각에 날짜를 본다. 네트워크는 쓰지 않는다.
 */
export function watchWeek(onChange) {
  let week = kstSunday(new Date())
  let timer
  function look() {
    clearTimeout(timer)
    timer = setTimeout(look, MINUTE - (Date.now() % MINUTE))
    const current = kstSunday(new Date())
    if (current === week) return
    week = current
    onChange()
  }
  look()
  return look
}

// ok로 확인한 자료도 주가 바뀌면 이번 주 측정을 기다리는 상태다.
const stateOf = (feed, now) => (feed.state === 'ok' && isPastWeek(feed.weeks, now) ? 'pending' : feed.state)

/**
 * 요약이 지난 자료를 '이번 주'라고 부르지 않게 하는 data.refresh 값.
 * feed: 화면 자료를 확인한 기록이나 제안 중인 새 자료. 없으면 내장 상태 built와 화면의 주만 본다.
 */
export function refreshOf(weeks, feed, { offered = false, built, now = Date.now() } = {}) {
  if (!feed)
    return isPastWeek(weeks, now) && !['failed', 'pending'].includes(built?.state)
      ? { ...built, state: 'pending' }
      : built
  const known = stateOf(feed, now)
  const state = known === 'ok' && isStale(feed, now) ? 'pending' : known
  const attempted = feed.checked
  return offered ? { state: state === 'ok' ? 'offered' : state, attempted, offered: true } : { state, attempted }
}

/** 조회 순서와 시간 제한을 맡는다. 화면은 onChange(state)에서 그린다. */
export function monitor({
  parse,
  onChange,
  fetchImpl = (...args) => fetch(...args),
  online = () => navigator.onLine !== false,
}) {
  const state = { phase: 'loading', slow: false, error: '', manual: false, feed: null }
  let turn = 0
  let started = 0
  let controller
  let timers = []
  const clear = () => {
    timers.forEach(clearTimeout)
    timers = []
  }
  function settle(patch) {
    turn++ // 이 뒤에 오는 응답은 버린다
    clear()
    Object.assign(state, { slow: false, error: '' }, patch)
    // 오래됐다고 알리기 전에 한 번 더 확인한다.
    const left = state.feed ? Date.parse(state.feed.checked) + STALE - Date.now() : 0
    timers.push(setTimeout(() => check(), left > 0 ? Math.min(INTERVAL, left + 1_000) : INTERVAL))
    onChange(state)
  }
  async function check({ manual = false } = {}) {
    const mine = ++turn
    controller?.abort()
    clear()
    started = Date.now()
    if (!online()) return settle({ phase: 'error', error: 'offline', manual })
    const request = (controller = new AbortController())
    Object.assign(state, { phase: 'loading', slow: false, error: '', manual })
    timers.push(
      setTimeout(() => {
        state.slow = true
        onChange(state)
      }, SLOW),
      setTimeout(() => {
        settle({ phase: 'error', error: 'timeout' })
        request.abort()
      }, LIMIT),
    )
    onChange(state)
    let feed
    try {
      const response = await fetchImpl(FEED_URL, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal: request.signal,
      })
      if (!response.ok) throw new Error('unavailable')
      const body = await response.text()
      if (mine !== turn) return
      if (body.length > MAX_LENGTH) throw new Error('too large')
      feed = parse(JSON.parse(body))
    } catch {
      if (mine === turn) settle({ phase: 'error', error: online() ? 'failed' : 'offline' })
      return
    }
    // 중간 캐시가 이미 본 것보다 오래된 파일을 줄 수 있다.
    const known = state.feed
    if (known && Date.parse(feed.checked) < Date.parse(known.checked)) feed = known
    settle({ phase: 'done', feed })
  }
  // 오래 닫아 둔 탭으로 돌아왔을 때. 확인한 지 얼마 안 됐으면 아무것도 하지 않는다.
  function resume() {
    if (state.phase === 'loading') return
    const age = Date.now() - started
    const urgent = state.phase === 'error' || isStale(state.feed)
    if (age >= (urgent ? AGAIN : INTERVAL)) check()
  }
  return { state, check, resume }
}

const errors = {
  offline: ['오프라인이에요', '연결되면 자동으로 다시 확인해요. 화면의 자료는 그대로예요.'],
  timeout: ['응답이 없어 확인을 멈췄어요', '화면의 자료는 그대로예요. 잠시 뒤 다시 확인해 주세요.'],
  failed: ['최신 자료를 불러오지 못했어요', '화면의 자료는 그대로예요. 잠시 뒤 다시 확인해 주세요.'],
}
const results = {
  ok: ['최신 자료까지 확인했어요', ''],
  pending: ['이번 주 측정을 기다리고 있어요', '마지막으로 완성된 자료를 보여 드려요.'],
  failed: ['최근 자동 수집에 실패했어요', '마지막으로 성공한 자료를 보여 드려요.'],
}

/**
 * 상태 문구. say는 화면 읽기 도구에 알릴 말이며, 조용히 끝난 자동 확인에는 비운다.
 * offered: 적용을 기다리는 새 자료가 있다. behind: 받은 자료가 화면보다 오래됐다.
 */
export function describe({ phase, slow, error, manual, feed }, offered = false, now = Date.now(), behind = false) {
  const make = (tone, [title, detail], aloud = true) => ({ tone, title, detail, say: aloud ? title : '' })
  if (phase === 'loading')
    return slow
      ? make('wait', ['확인이 늦어지고 있어요', '화면의 자료는 그대로 볼 수 있어요.'])
      : make('wait', ['최신 자료를 확인하고 있어요', ''], false)
  if (phase === 'error') return make('warn', errors[error])
  const state = stateOf(feed, now)
  if (offered) {
    const trouble =
      state === 'failed'
        ? ' · 최근 자동 수집은 실패했어요'
        : isStale(feed, now)
          ? ' · 자동 수집은 늦어지고 있어요'
          : state === 'pending'
            ? ' · 이번 주 측정은 기다리고 있어요'
            : ''
    return make('new', ['새 자료가 도착했어요' + trouble, '보던 화면은 그대로예요. 원할 때 적용하세요.'])
  }
  if (isStale(feed, now))
    return make('warn', ['자동 수집이 늦어지고 있어요', '8시간 넘게 새 확인 기록이 없어요. 저장된 자료를 보여 드려요.'])
  if (behind && state !== 'failed')
    return make('wait', ['받은 자료가 화면보다 오래됐어요', '화면의 자료는 그대로예요.'], manual)
  return make(state === 'ok' ? 'ok' : 'warn', results[state], manual || state !== 'ok')
}

/**
 * canReplace(): 처음 연 기본 홈이라 새 자료로 바로 바꿔도 되는지.
 * replace(feed, auto): 자료와 화면을 바꾼다. auto면 초점과 스크롤을 건드리지 않는다.
 * sync(cards): 열린 창과 입력을 둔 채 시각과 경고 문구만 고친다. cards면 요약 카드의 경고도 고친다.
 */
export function startLive({ data, canReplace, replace, sync }) {
  const $ = (id) => document.getElementById(id)
  const applyButton = document.querySelector('#live [data-do=live-apply]')
  const retryButton = document.querySelector('#live [data-do=live-retry]')
  const notice = $('live-top')
  const [noticeTitle, noticeAction] = notice.children
  const pins = pinsOf(data.answers)
  const built = data.refresh
  let used = null // 화면에 있는 자료를 확인한 마지막 기록
  let offered = null
  let behind = false
  let touched = false
  const touch = (e) => {
    // 안쪽 목록의 스크롤은 프로그램이 움직인 것일 수 있다. 직접 움직였다면 다른 이벤트가 먼저 온다.
    if (e.type !== 'scroll' || e.target === document) touched = true
  }
  for (const type of ['pointerdown', 'touchstart', 'wheel', 'keydown', 'click', 'input', 'change', 'scroll'])
    window.addEventListener(type, touch, { capture: true, passive: true })
  const untouched = () => {
    const active = document.activeElement
    return !touched && window.scrollY < 1 && (!active || active === document.body) && canReplace()
  }

  const write = (id, text) => {
    if ($(id).textContent !== text) $(id).textContent = text
  }
  // 상단 안내는 그림의 빈 곳에 겹쳐 둔다. 나타나거나 사라져도 다른 내용이 밀리지 않는다.
  // 화면을 다시 그리면 그림도 새로 생기므로 그때마다 옮긴다.
  function place() {
    const host = document.querySelector('.scene') ?? $('right')
    if (host && notice.parentElement !== host) host.append(notice)
  }
  function renderNotice({ phase, slow }, { tone, title }) {
    // 빠른 확인 중에는 앞선 안내를 그대로 두어 깜빡이지 않게 한다.
    if (phase === 'loading' && !slow) return
    notice.dataset.tone = tone
    noticeTitle.textContent = title
    noticeAction.textContent = offered ? '적용하러 가기 ↓' : '다시 확인하기 ↓'
    // 초점이 있는 버튼은 숨기지 않는다.
    notice.hidden = !slow && !['warn', 'new'].includes(tone) && document.activeElement !== notice
  }
  function render(state) {
    const text = describe(state, Boolean(offered), Date.now(), behind)
    const { tone, title, detail, say } = text
    $('live').dataset.tone = tone
    write('live-title', title)
    const savedWeek = data.weeks[0].replaceAll('-', '.')
    const fallback = tone === 'warn' || state.slow
      ? ` ${savedWeek} 주까지의 답변으로 자리와 수칙을 계속 확인할 수 있어요.`
      : ''
    write('live-detail', detail + fallback)
    const saved = kst(data.captured) ?? '시각 기록 없음'
    const times = !state.feed
      ? [`저장 자료 ${saved}`]
      : behind
        ? [`화면 자료 ${saved}`, `받은 자료의 확인 ${kst(state.feed.checked)}`]
        : [`최근 확인 ${kst(state.feed.checked)}`, `마지막 성공 ${kst(state.feed.captured)}`]
    write('live-time', [...times, '6시간마다 자동 확인'].join(' · '))
    write('live-say', say)
    // 자리를 비워 두고 보이기만 바꿔 주변이 밀리지 않게 한다.
    applyButton.classList.toggle('is-off', !offered)
    applyButton.disabled = !offered
    renderNotice(state, text)
  }
  const refresh = () => refreshOf(data.weeks, offered ?? used, { offered: Boolean(offered), built })
  // 상태가 그대로면 화면을 건드리지 않는다. force면 시각만 바뀐 경우까지 맞춘다.
  function mark(force = false) {
    const next = refresh()
    if (!force && JSON.stringify(next) === JSON.stringify(data.refresh)) return
    data.refresh = next
    sync(true)
  }
  function accept(feed) {
    offered = null
    const kind = relation(data, feed)
    // 내용이 같아도 화면 자료를 저장하기 전의 확인 기록이면 최신 확인으로 쓰지 않는다.
    behind = kind === 'behind' || (kind === 'same' && Date.parse(feed.checked) < Date.parse(data.captured))
    if (behind) return mark()
    if (kind === 'new' && !untouched()) offered = feed
    else used = feed
    if (kind === 'new' && !offered) {
      data.refresh = refresh()
      return replace(feed, true)
    }
    if (kind === 'same' && Date.parse(feed.captured) > Date.parse(data.captured)) data.captured = feed.captured
    mark(true)
  }

  const feeds = monitor({
    parse: (value) => parseFeed(value, pins),
    onChange(state) {
      if (state.phase === 'done') accept(state.feed)
      // 조회가 계속 실패하는 사이 앞서 받은 기록이 오래됐을 수 있다.
      else if (state.phase === 'error') mark()
      render(state)
    },
  })
  const lookWeek = watchWeek(() => {
    mark()
    render(feeds.state)
  })
  window.addEventListener('online', () => feeds.check())
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return
    lookWeek()
    feeds.resume()
  })
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return
    lookWeek()
    feeds.check()
  })
  place()
  mark() // 응답을 기다리거나 오프라인이어도 내장 자료의 주가 지났으면 바로 알린다
  feeds.check()
  return {
    place,
    retry: () => feeds.check({ manual: true }),
    show() {
      $('live').scrollIntoView({ block: 'center' })
      ;(offered ? applyButton : retryButton).focus({ preventScroll: true })
    },
    apply() {
      if (!offered) return
      const feed = offered
      offered = null
      used = feed
      data.refresh = refresh()
      replace(feed, false)
      render(feeds.state)
    },
  }
}
