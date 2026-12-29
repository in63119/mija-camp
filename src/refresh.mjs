import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const HOUR = 3_600_000
const MAX_WAIT = 12 * HOUR
const SIGNALS = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 }

/** date가 속한 주의 KST 일요일(YYYY-MM-DD). */
export function kstSunday(date) {
  const kst = new Date(date.getTime() + 9 * HOUR)
  kst.setUTCDate(kst.getUTCDate() - kst.getUTCDay())
  return kst.toISOString().slice(0, 10)
}

export function pathsOf(root) {
  const base = resolve(root)
  const lock = join(base, 'data', '.sync.lock')
  return {
    base,
    lock,
    file: join(base, 'data', 'answers.json'),
    // 이 파일이 있으면 교체가 확정되지 않은 것이다. 잠금을 정리해도 남도록 밖에 둔다.
    backup: join(base, 'data', '.answers.previous.json'),
    input: join(lock, 'candidate.json'),
    site: join(lock, 'site'),
    dist: join(base, 'dist'),
    previous: join(base, '.previous.tmp'),
  }
}

// 호출자가 등록한 신호 핸들러가 있으면 종료 여부는 그쪽에 맡긴다.
function onSignal(signal) {
  if (process.listeners(signal).every((l) => l === onSignal)) process.exit(SIGNALS[signal])
}

/** 잠금을 얻으면 { owned, release }, 이미 있으면 null. */
export function acquire(lock) {
  try {
    mkdirSync(lock)
  } catch (error) {
    if (error.code === 'EEXIST') return null
    throw error
  }
  const marker = join(lock, `owner-${randomUUID()}`)
  try {
    writeFileSync(marker, '')
  } catch (error) {
    rmdirSync(lock)
    throw error
  }
  const owned = () => existsSync(marker)
  const cleanup = () => {
    try {
      if (owned()) rmSync(lock, { recursive: true, force: true })
    } catch { /* 남은 잠금은 다음 실행에서 busy로 드러난다. */ }
  }
  process.on('exit', cleanup)
  // once 핸들러는 호출 직전에 목록에서 빠지므로, 그보다 먼저 확인한다.
  for (const s of Object.keys(SIGNALS)) process.prependListener(s, onSignal)
  const release = () => {
    cleanup()
    process.off('exit', cleanup)
    for (const s of Object.keys(SIGNALS)) process.off(s, onSignal)
  }
  return { owned, release }
}

/** 교체 전 상태 { raw, hadDist }, 기록이 없으면 null. 손상됐으면 예외를 던진다. */
function readBackup(backup) {
  const text = readOriginal(backup)
  if (text === null) return null
  const record = JSON.parse(text)
  if (record === null || typeof record !== 'object') throw new Error('invalid backup')
  // 이전 버전은 원장을 그대로 저장했다. 화면 유무를 알 수 없으므로 있던 것으로 보고 지우지 않는다.
  if (!('raw' in record) && !('hadDist' in record)) return { raw: text, hadDist: true }
  const { raw, hadDist } = record
  if ((raw !== null && typeof raw !== 'string') || typeof hadDist !== 'boolean') throw new Error('invalid backup')
  if (raw !== null) JSON.parse(raw)
  return { raw, hadDist }
}

/** 중단된 교체를 되돌리거나 마무리한다. 잠금을 가진 상태에서만 부른다. */
export function recover({ lock, file, backup, dist, previous }) {
  const undo = readBackup(backup) // 손상됐으면 아무것도 건드리지 않고 멈춘다
  // 버릴 것은 잠금과 함께 지운다. 한 잠금에서 두 번 복구할 수 있어 이름이 겹치지 않게 한다.
  const temp = () => join(lock, `discarded-${randomUUID()}`)
  if (undo && existsSync(dist) && (existsSync(previous) || !undo.hadDist)) renameSync(dist, temp())
  if (existsSync(previous)) {
    if (existsSync(dist)) rmSync(previous, { recursive: true, force: true })
    else renameSync(previous, dist)
  }
  if (!undo) return
  if (undo.raw === null) {
    rmSync(file, { force: true })
  } else {
    const copy = temp()
    writeFileSync(copy, undo.raw, { flush: true })
    renameSync(copy, file)
  }
  // 둘 다 되돌린 뒤 마지막에 치워야, 도중에 실패해도 다음 실행이 이어서 복구한다.
  renameSync(backup, temp())
}

/**
 * 새 JSON과 site를 함께 설치하고, 도중에 실패하면 둘 다 되돌린 뒤 예외를 던진다.
 * raw를 생략하면 JSON은 그대로 둔다. null은 아직 원본이 없다는 뜻이다.
 */
export function commit(paths, raw) {
  const { lock, file, backup, input, site, dist, previous } = paths
  if (existsSync(previous) || existsSync(backup)) throw new Error('unfinished commit')
  const hadDist = existsSync(dist)
  try {
    if (raw !== undefined) {
      const copy = join(lock, 'original.json')
      writeFileSync(copy, JSON.stringify({ raw, hadDist }), { flush: true })
      renameSync(copy, backup)
      renameSync(input, file) // 같은 파일시스템이라 원자적 교체
    }
    if (existsSync(site)) {
      if (hadDist) renameSync(dist, previous)
      renameSync(site, dist)
    }
    rmSync(backup, { force: true }) // 여기서 교체가 확정된다
  } catch (error) {
    recover(paths)
    throw error
  }
  try {
    rmSync(previous, { recursive: true, force: true })
  } catch { /* 이미 확정됐다. 남은 이전 화면은 다음 실행의 recover가 지운다. */ }
}

function readOriginal(file) {
  try {
    const raw = readFileSync(file, 'utf8')
    JSON.parse(raw)
    return raw
  } catch (error) {
    if (error.code === 'ENOENT') return null // 최초 실행
    throw error
  }
}

/**
 * 한 번 갱신하고 'busy' | 'failed' | 'ok' | 'pending'을 반환한다.
 * weeks는 최신순 KST 일요일 날짜 문자열(YYYY-MM-DD) 배열이어야 한다.
 * build({ root, input })는 동기 함수이며, 화면을 input 옆의 site 디렉토리에 만든다.
 * 오류 원문은 key나 응답을 담을 수 있어 노출하지 않는다.
 */
export async function refresh({ key, root = process.cwd(), now = () => new Date(), collect, build }) {
  const paths = pathsOf(root)
  let lock
  try {
    mkdirSync(join(paths.base, 'data'), { recursive: true })
    lock = acquire(paths.lock)
  } catch {
    return 'failed'
  }
  if (!lock) return 'busy'

  const checkLock = () => {
    if (!lock.owned()) throw new Error('lock lost')
  }
  const publish = (snapshot, raw) => {
    checkLock()
    writeFileSync(paths.input, `${JSON.stringify(snapshot)}\n`, { flush: true })
    build({ root: paths.base, input: paths.input })
    checkLock()
    commit(paths, raw)
  }

  try {
    recover(paths)
    const attempted = now().toISOString()
    const raw = readOriginal(paths.file) // 손상된 원본이면 요청 없이 실패
    let next
    try {
      if (typeof key !== 'string' || !key.trim()) throw new Error('key missing')
      const previous = raw === null ? null : JSON.parse(raw)
      if (previous) delete previous.refresh
      const { weeks, captured, answers } = await collect({ key, previous })
      if (!Array.isArray(weeks) || !Array.isArray(answers)) throw new Error('invalid result')
      // 수집 중 일요일이 될 수 있으므로 시작이 아닌 완료 시점의 주로 판단한다.
      const state = weeks.includes(kstSunday(now())) ? 'ok' : 'pending'
      next = { weeks, captured, answers, refresh: { state, attempted } }
      if (JSON.stringify(next).includes(JSON.stringify(key).slice(1, -1))) throw new Error('key in result')
    } catch {
      // 원본은 건드리지 않고 이전 답변에 실패 표시만 얹은 화면을 설치한다.
      if (raw !== null) publish({ ...JSON.parse(raw), refresh: { state: 'failed', attempted } })
      return 'failed'
    }
    publish(next, raw)
    return next.refresh.state
  } catch {
    return 'failed'
  } finally {
    lock.release()
  }
}

/**
 * 즉시 run() 후, 완료 시점부터 'ok'면 interval, 그 외(예외 포함)면 retry만큼 기다려 반복한다.
 * wait(ms, signal)은 Promise를 반환하고, 중단되면 resolve나 reject로 즉시 끝나야 한다.
 * 중단 시 진행 중인 run()은 끝까지 기다리고 후속 실행 없이 반환한다.
 */
export async function schedule({
  run,
  signal,
  wait = (ms, s) => sleep(ms, undefined, { signal: s }),
  interval = 6 * HOUR,
  retry = HOUR,
}) {
  for (const ms of [interval, retry]) {
    if (!(ms > 0 && ms <= MAX_WAIT)) throw new RangeError('간격은 0보다 크고 12시간 이하여야 합니다')
  }
  while (!signal?.aborted) {
    let result
    try {
      result = await run()
    } catch {
      result = 'failed'
    }
    if (signal?.aborted) return
    try {
      await wait(result === 'ok' ? interval : retry, signal)
    } catch (error) {
      if (!signal?.aborted) throw error
    }
  }
}
