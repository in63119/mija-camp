// 6시간 구간(UTC 00:17/06:17/12:17/18:17)마다 수집을 한 번만 허용한다.
import { readFileSync } from 'node:fs'
import { INTERVAL, parseFeed, pinsOf } from './live-feed.mjs'

const OFFSET = 17 * 60_000

/** now가 속한 구간의 시작(epoch ms). */
export const slotOf = (now = Date.now()) => Math.floor((now - OFFSET) / INTERVAL) * INTERVAL + OFFSET

/**
 * previous는 parseFeed를 통과한 자료이거나, 최초 수집이면 null이다.
 * requested는 보완할 구간의 시작이며 현재 구간과 정확히 같아야 한다.
 */
export function due(previous, now, requested) {
  const slot = slotOf(now)
  if (!Number.isFinite(slot)) return false
  if (requested !== undefined) {
    const iso = new Date(slot).toISOString()
    if (requested !== iso && requested !== iso.replace('.000Z', 'Z')) return false
  }
  // 결과와 무관하게 시도는 구간당 한 번이다. 시계보다 앞선 checked도 막는다.
  return previous == null || Date.parse(previous.checked) < slot
}

if (import.meta.main) {
  const [path, requested] = process.argv.slice(2)
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
  try {
    const previous = path
      ? parseFeed(read(path), pinsOf(read(new URL('../data/answers.json', import.meta.url)).answers))
      : null
    console.log(due(previous, Date.now(), requested || undefined))
  } catch {
    // 손상된 자료를 최초 수집으로 오인하지 않는다. 원문도 싣지 않는다.
    console.error('window: invalid input')
    process.exitCode = 1
  }
}
