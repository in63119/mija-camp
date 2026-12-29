// 정규 수집이 1시간 넘게 없을 때만 같은 구간의 수집을 한 번 요청한다. 외부 접근은 모두 주입받는다.
import { due, slotOf } from '../src/window.mjs'

const GRACE = 3_600_000

/**
 * 결과: early | changed | busy | checked | claimed | unavailable | requested | uncertain
 * claim은 재시작 뒤에도 남아야 하며, 성공한 뒤에는 어떤 결과든 되돌리지 않는다.
 */
export async function watch({ now, readFeed, busy, claim, dispatch }) {
  const start = now()
  const slot = slotOf(start)
  if (!(start - slot >= GRACE)) return 'early'
  const iso = new Date(slot).toISOString()

  async function blocked() {
    // busy를 먼저 본다. 반대 순서면 두 조회 사이에 끝난 수집을 놓친다.
    const running = await busy()
    const feed = await readFeed()
    const at = now()
    if (slotOf(at) !== slot) return 'changed'
    if (at - slot < GRACE) return 'early'
    if (running !== false) return 'busy'
    if (!Number.isFinite(Date.parse(feed?.checked))) return 'unavailable'
    return due(feed, at, iso) ? null : 'checked'
  }

  try {
    const before = await blocked()
    if (before) return before
    if ((await claim(iso)) !== true) return 'claimed'
    const after = await blocked() // claim을 기다리는 동안 바뀌었을 수 있다
    if (after) return after
  } catch {
    return 'unavailable'
  }
  try {
    await dispatch(iso)
    return 'requested'
  } catch {
    return 'uncertain' // 접수 후 응답만 잃었을 수 있어 이 구간에는 다시 요청하지 않는다
  }
}
