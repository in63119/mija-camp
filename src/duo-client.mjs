import { cleanTeam, duoHash, readDuo } from './duo.mjs'
import { duoView } from './duo-view.mjs'
import { isMeasure } from './remember.mjs'
import { reminder } from './revisit.mjs'
import { initial } from './view.mjs'

// 친구 창의 상태와 주소를 맡는다. 단독 프로필은 읽기만 하고, 저장하거나 전송하지 않는다.
const LINK = '#duo='
const $ = (id) => document.getElementById(id)
const blank = () => ({ weights: [''], gear: 'tent', vehicle: 'unknown', height: '', length: '' })
const draftOf = ({ weights, gear, vehicle, height, length }) => ({
  weights: [...weights],
  gear,
  vehicle,
  height,
  length,
})
const linkedHash = () => location.hash.startsWith(LINK)

// 화면에 보이는 칸만 읽는다. 사라진 칸의 값은 남기지 않는다.
function readForm(form) {
  const fields = new FormData(form)
  const text = (name) => (fields.get(name) ?? '').trim()
  const typed = fields.getAll('weight')
  const count = Math.min(4, Math.max(1, Number(text('count')) || 1))
  const gear = text('gear') === 'camper' ? 'camper' : 'tent'
  const camper = gear === 'camper'
  return {
    weights: Array.from({ length: count }, (_, i) => (typed[i] ?? '').trim()),
    gear,
    vehicle: (camper && text('vehicle')) || 'unknown',
    height: count === 1 ? text('height') : '',
    length: camper ? text('length') : '',
  }
}

/**
 * show(html): 기존 모달에 본문을 연다. own(): 공유해도 되는 현재 프로필, 없으면 null.
 * live(): 자료 조회 제어. 정적 빌드에서는 null이다.
 * copy(status, area): 카드와 함께 쓰는 복사. sync(): 저장값이 바뀌었으면 true.
 */
export function startDuo({ data, dialog, panel, show, own, live, copy, sync }) {
  let state = null // 창이 열린 동안만 있다. linked: 주소의 조건을 그대로 보고 있다.
  let opener = '.duo-open'
  const observer = new MutationObserver(syncLive)

  function urlOf({ stage, a, b, tried }) {
    // 미리 보기 값은 친구의 조건이 아니므로 내보낼 주소를 만들지 않는다.
    if (stage === 'result' && tried) return ''
    const hash = stage === 'start' ? duoHash(a) : stage === 'result' ? duoHash(a, b) : null
    // 기기에서 연 파일의 경로는 친구가 열 수 없고 사용자 이름이 담길 수 있어 링크를 만들지 않는다.
    if (!hash || !/^https?:$/.test(location.protocol)) return ''
    // 사이트는 도메인 루트에 있다. 지금 주소의 경로와 query는 담지 않는다.
    return location.origin + '/' + hash
  }
  // find: 다시 그린 뒤 초점을 둘 곳. 빈 문자열이면 제목에 두고, 넘기면 스크롤을 지킨다.
  // restore: 초점을 두기 전에 되살릴 것. 조건이 그대로일 때만 넘긴다.
  function draw(find, restore) {
    const top = dialog.scrollTop
    const { a, b, stage, draft, invite, returned, tried } = state
    show(duoView({ data, a, b, stage, draft, invite, returned, tried, url: urlOf(state) }))
    restore?.()
    const title = $('pop-title')
    title.tabIndex = -1
    if ($('live')) observer.observe($('live'), { attributes: true, childList: true, characterData: true, subtree: true })
    syncLive()
    ;((find && panel.querySelector(find)) || title).focus({ preventScroll: true })
    // 복사 실패 때 펼친 주소 칸처럼 다시 그리며 숨은 요소는 초점을 받지 못한다.
    if (!panel.contains(document.activeElement)) title.focus({ preventScroll: true })
    // 새 화면은 맨 위에서 시작한다. 아래로 내려가 제출해도 두 번호부터 보인다.
    dialog.scrollTop = find === undefined ? 0 : top
  }
  // 결과에서 펼친 곳과 고른 날짜를 기억하고, 다시 그린 뒤 되살릴 함수를 준다.
  function keepView() {
    const opened = Array.from(panel.querySelectorAll('.duo details[open] > summary'), ({ id }) => id)
    const date = $('duo-date')?.value
    return () => {
      for (const id of opened) if ($(id)) $(id).parentElement.open = true
      if (date && $('duo-date')) $('duo-date').value = date
    }
  }
  // 하단 #live의 상태를 옮긴다. 폼은 건드리지 않는다. 정적 빌드에서는 view의 안내를 그대로 둔다.
  function syncLive() {
    const box = $('duo-live')
    const source = $('live')
    if (!box || !source) return
    const below = box.nextElementSibling
    const place = below.getBoundingClientRect().top
    if (!$('duo-live-title')) {
      box.innerHTML =
        '<p role="status"><b id="duo-live-title"></b> <span id="duo-live-detail"></span></p><small id="duo-live-time"></small>'
    }
    for (const part of ['title', 'detail', 'time']) {
      const next = $('live-' + part).textContent
      const el = $('duo-live-' + part)
      if (el.textContent !== next) el.textContent = next
    }
    const toggle = (name, label, wanted) => {
      const old = box.querySelector(`[data-duo="${name}"]`)
      if (wanted && !old)
        box.insertAdjacentHTML('beforeend', `<button type="button" class="light" data-duo="${name}">${label}</button>`)
      if (wanted || !old) return
      const focused = old === document.activeElement
      old.remove()
      // 상자는 화면 아래로 내려가므로 항상 보이는 제목에 둔다. 다른 칸의 초점은 빼앗지 않는다.
      if (focused) $('pop-title').focus({ preventScroll: true })
    }
    toggle('apply', '새 자료 적용', !source.querySelector('[data-do="live-apply"]').disabled)
    // 누른 버튼은 확인하는 동안에도 남겨 초점을 지킨다.
    toggle('retry', '다시 확인', source.dataset.tone === 'warn' || document.activeElement?.dataset.duo === 'retry')
    // 누를 것이 있을 때만 맨 위에 보인다. 요소를 옮기지 않아 초점과 읽기 도구의 알림이 끊기지 않는다.
    box.classList.toggle('is-urgent', Boolean(box.querySelector('[data-duo]')))
    // 아래로 내려가 입력하던 중이면 보던 칸을 화면의 같은 자리에 둔다.
    const moved = below.getBoundingClientRect().top - place
    if (moved && dialog.scrollTop > 0) dialog.scrollTop += moved
  }
  // 공용 복사가 끝나면 전송은 따로 해야 한다고 알린다.
  async function copyFrom(status, area, other, what) {
    // 클립보드에는 마지막에 복사한 것만 남는다.
    if (other) other.textContent = ''
    await copy(status, area)
    // 그사이 다시 그렸으면 이전 조건의 완료를 알리지 않는다.
    if (status.isConnected && status.textContent === '복사했어요.')
      status.textContent = `${what} 복사했어요. 아직 보내지 않았으니 친구에게 직접 보내 주세요.`
  }
  const copyLink = () => copyFrom($('duo-copy-status'), $('duo-url'), $('duo-message-status'), '링크를')
  const copyMessage = () => copyFrom($('duo-message-status'), $('duo-message'), $('duo-copy-status'), '문구를')

  function clearRemind() {
    $('duo-date').removeAttribute('aria-invalid')
    $('duo-remind-error').textContent = ''
    $('duo-remind-status').textContent = ''
  }
  // 지금 조건의 링크로 일정 파일을 만든다. 날짜와 파일은 어디에도 저장하지 않는다.
  function saveReminder() {
    const input = $('duo-date')
    clearRemind()
    const file = input.value ? reminder(input.value, urlOf(state)) : null
    if (!file) {
      $('duo-remind-error').textContent = input.value
        ? '이 날짜로는 일정을 만들 수 없어요. 한국 시각으로 내일 이후 날짜를 골라 주세요. 전날 밤 11시 45분이 지나도 만들 수 없어요.'
        : input.validity.badInput
          ? '없는 날짜이거나 덜 입력했어요. 날짜를 다시 확인해 주세요.'
          : '캠핑 시작일을 골라 주세요.'
      input.setAttribute('aria-invalid', 'true')
      input.focus({ preventScroll: true })
      input.scrollIntoView({ block: 'center' })
      return
    }
    const blob = URL.createObjectURL(new Blob([file], { type: 'text/calendar;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = blob
    anchor.download = 'mija-camping-reminder.ics' // 파일 이름에는 조건을 담지 않는다.
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(blob), 60_000)
    const [, year, month, day, hour, minute] = file.match(/DTSTART:(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)/).map(Number)
    const at = new Date(Date.UTC(year, month - 1, day, hour + 9, minute)).toISOString()
    $('duo-remind-status').textContent =
      `${at.slice(0, 10).replaceAll('-', '.')} ${at.slice(11, 16)}(한국 시각) 일정 파일을 만들었어요. 파일을 열어 캘린더에 추가해야 알림을 받을 수 있어요.`
  }

  // 받은 조건을 현재 방문 기록에서 지운다. 이 창이 읽은 주소가 아니면 건드리지 않는다.
  // close 이벤트는 늦게 오므로 그사이 다른 링크가 열렸을 수 있다.
  function unlink() {
    const { hash } = state
    Object.assign(state, { linked: false, hash: '' })
    if (location.hash !== hash) return
    try {
      history.replaceState(history.state, '', location.href.split('#')[0])
    } catch {
      try {
        location.replace('#')
      } catch {
        // 주소를 바꿀 수 없는 환경에서도 창은 계속 쓸 수 있다.
      }
    }
    state.hash = location.hash // 지우지 못한 주소를 새 링크로 오해하지 않는다.
  }
  // 주소가 이미 바뀌었는데 hashchange가 아직 오지 않았는지. 조건을 고쳐 주소를 지운 뒤에 온 링크도 본다.
  const pending = () => location.hash !== state.hash && (state.linked || linkedHash())
  function begin(from) {
    if (from) opener = from.matches('[data-do="trail-duo"]')
      ? '[data-do="trail-duo"]'
      : from.matches('.duo-again') ? '.duo-again' : '.duo-open'
    const profile = own()
    if (!profile) return
    if (state?.linked) unlink()
    const a = cleanTeam(profile) ?? cleanTeam(initial())
    const hash = state?.hash ?? ''
    state = { a, b: null, stage: 'start', invite: false, returned: false, linked: false, hash, own: true }
    draw()
  }
  // 첫 로드, hashchange, BFCache 복원에서 부른다.
  function enter() {
    if (!linkedHash()) {
      if (state?.linked) dialog.close()
      return
    }
    const { hash } = location
    // 이미 연 링크의 이벤트가 겹쳐 와도 입력과 초점을 지킨다.
    if (dialog.open && state?.linked && state.hash === hash && panel.querySelector('.duo')) return
    const teams = readDuo(hash)
    const { a = null, b = null } = teams ?? {}
    state = { a, b, stage: 'broken', invite: Boolean(a && !b), returned: Boolean(b), linked: true, hash, own: false }
    if (b) state.stage = 'result'
    else if (a) Object.assign(state, { stage: 'editB', draft: blank() })
    draw()
  }
  function edit(stage) {
    if (state.stage === stage) return
    const form = $('duo-form')
    const { draft, back } = state
    // 상대 조건을 고치러 가도 쓰던 입력은 취소할 때 되돌린다.
    // 결과의 펼친 곳과 날짜도 취소할 때만 되돌린다. 조건이나 주소가 바뀌면 back과 함께 버린다.
    const restore = state.stage === 'result' ? keepView() : undefined
    state.back = { stage: state.stage, draft: draft && form ? readForm(form) : draft, back, restore }
    // 미리 보기 값은 채워 두지 않는다. 직접 넣은 값만 실제 조건이 된다.
    const team = stage === 'editA' ? state.a : state.tried ? null : state.b
    Object.assign(state, { stage, draft: team ? draftOf(team) : blank() })
    draw()
  }
  function cancel() {
    const { stage, draft, back, restore } = state.back ?? { stage: state.b ? 'result' : 'start' }
    Object.assign(state, { stage, draft, back })
    draw(undefined, restore)
  }
  function apply(patch) {
    const waiting = state.back?.stage === 'editB' ? state.back.draft : null
    Object.assign(state, patch, { draft: undefined, back: undefined })
    if (state.b) state.stage = 'result'
    else if (state.invite) Object.assign(state, { stage: 'editB', draft: waiting ?? blank() })
    else state.stage = 'start'
    // 받은 조건과 달라졌을 때만 주소에서 지운다. 같으면 새로고침으로 복원할 수 있다.
    if (state.linked && location.hash !== duoHash(state.a, state.b)) {
      state.returned = false
      unlink()
    }
    draw()
  }
  function fail(el, message) {
    clearError()
    $('duo-error').textContent = message
    el.setAttribute('aria-invalid', 'true')
    el.setAttribute('aria-errormessage', 'duo-error')
    el.focus({ preventScroll: true })
    el.scrollIntoView({ block: 'center' })
  }
  function clearError() {
    for (const el of panel.querySelectorAll('#duo-form [aria-invalid]')) {
      el.removeAttribute('aria-invalid')
      el.removeAttribute('aria-errormessage')
    }
    $('duo-error').textContent = ''
  }

  panel.addEventListener('input', (e) => {
    if (e.target.id === 'duo-date') clearRemind()
    if (e.target.form?.id === 'duo-form' && e.target.hasAttribute('aria-invalid')) clearError()
  })
  panel.addEventListener('change', (e) => {
    const { name, form } = e.target
    if (form?.id !== 'duo-form' || !state?.draft || !['count', 'gear'].includes(name)) return
    state.draft = readForm(form)
    draw(name === 'gear' ? '[name="gear"]:checked' : '[name="count"]')
  })
  panel.addEventListener('submit', (e) => {
    const form = e.target
    if (form.id !== 'duo-form') return
    e.preventDefault()
    if (!state?.draft || sync()) return
    if (pending()) return enter()
    for (const el of form.querySelectorAll('[name="weight"],[name="height"],[name="length"]')) {
      const value = el.value.trim()
      if (!value && el.name !== 'weight') continue
      if (value.length > 32) return fail(el, '숫자와 소수점을 합쳐 32자 이내로 입력해 주세요.')
      if (!isMeasure(value)) return fail(el, '0보다 큰 숫자를 입력하세요. 소수점은 점으로 적어 주세요.')
    }
    const team = cleanTeam(readForm(form))
    if (!team) return fail(form.querySelector('[name="weight"]'), '입력한 조건을 다시 확인해 주세요.')
    apply(state.stage === 'editA' ? { a: team } : { b: team, tried: false })
  })
  panel.addEventListener('click', (e) => {
    const target = e.target.closest('[data-duo]')
    if (!target || !state) return
    e.preventDefault()
    const action = target.dataset.duo
    if (action === 'restart') return begin()
    if (action === 'apply' || action === 'retry') {
      target.focus({ preventScroll: true }) // Safari는 누른 버튼에 초점을 주지 않는다.
      live()?.[action]()
      return
    }
    if (!state.a) return
    // 이전 조건을 내보내거나 되살리지 않고 새 링크부터 연다.
    if (pending()) return enter()
    if (action === 'sample') apply({ b: cleanTeam({ ...blank(), weights: ['8'] }), tried: true })
    else if (action === 'editA' || action === 'editB') edit(action)
    else if (action === 'cancel') cancel()
    else if (action === 'copy') copyLink()
    else if (action === 'copy-message') copyMessage()
    else if (action === 'remind') saveReminder()
  })
  window.addEventListener('hashchange', enter)

  return {
    begin,
    enter,
    // 이 기기의 프로필에서 시작한 창인지. 저장값이 철회되면 함께 닫아야 한다.
    isOwn: () => Boolean(state?.own),
    // BFCache 복원 때 창을 그대로 둘지. 지금 주소의 링크로 연 결과가 열려 있을 때만 true다.
    keepResult: () =>
      Boolean(
        dialog.open &&
          state?.linked &&
          state.stage === 'result' &&
          state.hash === location.hash &&
          panel.querySelector('.duo[data-stage="result"]'),
      ),
    // 떠나기 전의 복사는 끝났는지 알 수 없으므로 대기·완료·실패 안내를 모두 지운다.
    // 늦은 완료는 copy()의 token이 막고, 날짜와 펼친 곳은 건드리지 않는다.
    clearCopy() {
      for (const el of panel.querySelectorAll('#duo-copy-status, #duo-message-status')) el.textContent = ''
    },
    // 새 자료로 결과만 다시 계산한다. 편집 중인 폼은 그대로 둔다.
    refresh() {
      if (!dialog.open || state?.stage !== 'result') return
      const active = document.activeElement
      const action = active?.dataset.duo
      const tally = () =>
        Array.from(panel.querySelectorAll('.duo-score, .duo-camps'), (el) => el.textContent).join('\n')
      const before = tally()
      // 조건과 링크는 그대로이므로 펼친 곳과 고른 날짜를 지킨다.
      draw(action ? `[data-duo="${action}"]` : active?.id ? '#' + CSS.escape(active.id) : '', keepView())
      if (tally() === before) return
      // 주간 집계가 달라졌으면 바뀐 곳을 바로 보여 준다.
      const title = $('duo-weekly-title')
      title.focus({ preventScroll: true })
      title.scrollIntoView({ block: 'start' })
    },
    closed() {
      // 닫은 창에 두 팀 조건을 남기지 않는다. 다른 창의 내용이면 건드리지 않는다.
      if (panel.querySelector('.duo')) panel.replaceChildren()
      if (!state) return
      observer.disconnect()
      if (state.linked) unlink()
      state = null
      const active = document.activeElement
      if (active && active !== document.body && !dialog.contains(active)) return
      // 배경을 다시 그렸거나 링크로 바로 열었으면 돌아갈 버튼이 없다.
      for (const selector of [opener, '.duo-open', '#right']) {
        const el = document.querySelector(selector)
        el?.focus({ preventScroll: true })
        if (el && document.activeElement === el) break
      }
    },
  }
}
