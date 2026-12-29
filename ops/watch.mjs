// 정규 수집이 1시간 넘게 없을 때만 같은 구간의 수집을 한 번 요청한다. 외부 접근은 모두 주입받는다.
import { due, slotOf } from '../src/window.mjs'

const GRACE = 3_600_000

/**
 * 결과: early | changed | busy | checked | claimed | unavailable | unreleased | requested | uncertain
 * claim은 원자적이고 재시작 뒤에도 남아야 한다. 직접 얻은 선점만, dispatch를 부르기 전에 멈춘 경우에만 release한다.
 * release는 실패하면 던져야 한다. unreleased는 해제를 확인하지 못해 이 구간이 막혀 있을 수 있다는 뜻이다.
 */
export async function watch({ now, readFeed, busy, claim, release, dispatch }) {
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
  } catch {
    return 'unavailable' // claim이 던지면 누구의 선점인지 알 수 없으므로 해제하지 않는다
  }

  let after
  try {
    after = await blocked() // claim을 기다리는 동안 바뀌었을 수 있다
  } catch {
    after = 'unavailable'
  }
  if (after) {
    try {
      await release(iso)
      return after
    } catch {
      return 'unreleased'
    }
  }

  // 여기부터는 접수됐을 수 있으므로 어떤 경우에도 해제하지 않는다.
  try {
    await dispatch(iso)
    return 'requested'
  } catch {
    return 'uncertain' // 접수 후 응답만 잃었을 수 있어 이 구간에는 다시 요청하지 않는다
  }
}
