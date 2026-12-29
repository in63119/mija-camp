// 사용: node src/publish-live.mjs <출력 latest.json> [이전 latest.json]
// 이전 파일을 생략하거나 빈 문자열이면 data/answers.json에서 시작한다.
import { appendFileSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { kstSunday, parseFeed, parseSnapshot, pinsOf } from './live-feed.mjs'
import { collect } from './sync.mjs'

const LIMIT = 10 * 60_000 // 작업 제한 15분 안에 실패 상태도 발행할 시간을 남긴다

const isBehind = (next, kept) =>
  next.weeks[0] < kept.weeks[0] ||
  (next.weeks[0] === kept.weeks[0] && Date.parse(next.captured) < Date.parse(kept.captured))

/**
 * 발행할 공개 자료를 만든다. 수집이 실패하거나 뒤처지면 이전 자료에 상태만 바꾼다.
 * 이전 공개 자료가 손상됐거나 결과에 키가 섞이면 예외를 던지며, 이때는 발행하지 않는다.
 */
export async function nextFeed({ key, seed, previous = null, collect, now = () => new Date() }) {
  const pins = pinsOf(seed.answers)
  const { weeks, captured, answers } = previous === null ? parseSnapshot(seed, pins) : parseFeed(previous, pins)
  const kept = { weeks, captured, answers }
  const secret = typeof key === 'string' ? key.trim() : ''
  const leaks = (value) => {
    const text = JSON.stringify(value)
    return [JSON.stringify(secret).slice(1, -1), encodeURIComponent(secret)].some((s) => s && text.includes(s))
  }
  let data = kept
  let state = 'failed'
  let at
  try {
    if (!secret) throw new Error('key missing')
    const next = parseSnapshot(await collect({ key, previous: structuredClone(kept) }), pins)
    // 수집 중 일요일이 될 수 있으므로 완료 시점의 주로 판단한다.
    at = now()
    const current = kstSunday(at)
    if (next.weeks[0] > current || Date.parse(next.captured) > at.getTime() || leaks(next)) throw new Error('invalid result')
    if (isBehind(next, kept)) state = 'pending'
    else {
      state = next.weeks[0] === current ? 'ok' : 'pending'
      data = next
    }
  } catch {
    // 오류 원문은 키나 응답을 담을 수 있어 남기지 않는다.
    at = now()
  }
  const feed = parseFeed({ version: 1, state, checked: at.toISOString(), ...data }, pins)
  if (leaks(feed)) throw new Error('key in result')
  return feed
}

async function main([out, previous]) {
  if (!out) throw new Error('output missing')
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
  const feed = await nextFeed({
    key: process.env.GENRANK_API_KEY,
    seed: read('data/answers.json'),
    previous: previous ? read(previous) : null,
    collect: (options) =>
      Promise.race([
        collect(options),
        sleep(LIMIT).then(() => {
          throw new Error('timeout')
        }),
      ]),
  })
  writeFileSync(out, JSON.stringify(feed) + '\n')
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `state=${feed.state}\n`)
  console.log(`공개 자료 준비 완료: ${feed.state}`)
}

if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  // 'failed'도 발행해야 하므로 여기서는 0으로 끝내고, 발행한 뒤 workflow가 실패로 끝낸다.
  main(process.argv.slice(2)).then(
    () => process.exit(0), // 시간 제한 뒤에 남은 요청을 기다리지 않는다
    () => {
      console.error('공개 자료를 만들지 못했습니다. 기존 자료는 그대로입니다.')
      process.exit(1)
    },
  )
}
