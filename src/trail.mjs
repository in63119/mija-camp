import { readings } from './trail-view.mjs'
import { ico } from './view.mjs'

const $ = (id) => document.getElementById('trail-' + id)

export function startTrail(data, pause, solo) {
  const card = document.getElementById('trail')
  if (!card) return
  for (const el of card.querySelectorAll('[disabled]')) el.disabled = false
  const control = $('kg')
  const step = $('step')
  $('motion').addEventListener('click', pause)
  function update() {
    const weight = (control.valueAsNumber / 10).toFixed(1)
    const v = readings(data, weight)
    const together = control.valueAsNumber < 150
    card.dataset.mood = v.mood
    control.setAttribute('aria-valuetext', weight + 'kg')
    $('output').textContent = weight
    step.innerHTML = together ? '15kg 기준까지 <span>→ 15.0kg</span>' : '기준 아래로 <span>→ 14.9kg</span>'
    if (control.value === '149') step.innerHTML = '100g 더해 보기 <span>→ 15.0kg</span>'
    if (control.value === '150') step.innerHTML = '100g 되돌리기 <span>→ 14.9kg</span>'
    for (const id of ['bulbs', 'proof', 'seats']) $(id).innerHTML = v[id]
    $('count').innerHTML = v.verdict
    for (const id of ['reason', 'note', 'change', 'stamp', 'flip']) $(id).textContent = v[id]
    $('say').textContent =
      `${weight}kg. ${$('seats').textContent}. 두 자리 후보가 있는 AI 답변 ${$('count').textContent}. ${v.note}. ${v.flip}`
  }
  step.addEventListener('click', () => {
    control.value = control.valueAsNumber < 150 ? '150' : '149'
    update()
  })
  control.addEventListener('input', update)
  window.addEventListener('pageshow', () => {
    // 뒤로 가기에서 브라우저가 값만 되살린 경우에 맞춘다.
    if (Number($('output').textContent) * 10 !== control.valueAsNumber) update()
  })
  card.querySelector('a[href="#solo"]').addEventListener('click', (event) => {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    solo()
  })
  window.addEventListener('hashchange', (event) => {
    // 앞으로 가기로 아래쪽까지 복귀했을 때 화면 위 로고에 초점이 남지 않게 한다.
    if (location.hash === '#solo' && document.activeElement?.matches('.brand') && window.scrollY > 0) {
      const target = [...document.querySelectorAll('main button:not([disabled]), main summary, main a[href]')]
        .find((el) => {
          const r = el.getBoundingClientRect()
          return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight
        })
      target?.focus({ preventScroll: true })
    }
    if (
      event.oldURL?.endsWith('#solo') &&
      ['', '#top'].includes(location.hash) &&
      !document.querySelector('dialog[open]')
    ) {
      document.querySelector('.brand')?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    }
  })
  const status = document.getElementById('live')
  if (status) {
    const reflect = () => {
      const link = $('live')
      link.hidden = status.dataset.tone === 'ok' && document.activeElement !== link
      link.textContent = document.getElementById('live-title').textContent + ' · 갱신 상태 보기 ↓'
    }
    new MutationObserver(reflect).observe(status, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-tone'],
    })
    reflect()
  }
  return update
}

export function trailMotion(still) {
  const toggle = $('motion')
  if (!toggle) return
  toggle.innerHTML = ico(still ? 'play' : 'pause')
  toggle.setAttribute('aria-label', still ? '움직임 켜기' : '움직임 끄기')
}
