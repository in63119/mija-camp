// 발행(Node)과 화면(브라우저)이 함께 쓰는 공개 자료 검증. Node 전용 모듈을 import하지 않는다.
import { regressed } from './measurement.mjs'
import { publicReferences } from './references.mjs'

export const FEED_URL = 'https://raw.githubusercontent.com/in63119/mija-camp/live/latest.json'
const HOUR = 3_600_000
const WEEK = 7 * 24 * HOUR
export const INTERVAL = 6 * HOUR
export const STALE = 8 * HOUR
const QUESTIONS = 7
const MODELS = 6

/** date가 속한 주의 KST 일요일(YYYY-MM-DD). */
export function kstSunday(date) {
  const kst = new Date(date.getTime() + 9 * HOUR)
  kst.setUTCDate(kst.getUTCDate() - kst.getUTCDay())
  return kst.toISOString().slice(0, 10)
}

function check(valid) {
  if (!valid) throw new Error('invalid feed') // 원문은 오류에 싣지 않는다
}
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isUuid = (v) => typeof v === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(v)
const isText = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max
function time(v) {
  check(typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(v))
  const ms = Date.parse(v)
  check(Number.isFinite(ms))
  return ms
}

/** 내장 자료에서 질문별 고정 ID를 얻는다. */
export function pinsOf(answers) {
  check(Array.isArray(answers))
  const pins = new Map()
  for (const { slug, questionId, regionId } of answers) {
    check(isText(slug, 200) && isUuid(questionId) && (regionId === null || isUuid(regionId)))
    const pin = pins.get(slug)
    if (pin) check(pin.questionId === questionId && pin.regionId === regionId)
    else pins.set(slug, { questionId, regionId })
  }
  check(pins.size === QUESTIONS)
  return pins
}

function parsePlace(place) {
  check(isObject(place))
  const { id, name, rank } = place
  check(isUuid(id) && isText(name, 300) && Number.isSafeInteger(rank) && rank > 0)
  return { id: id.toLowerCase(), name, rank } // 시설 원장과 같은 소문자로 맞춘다
}

function parseAnswer(row, pins, weeks, captured) {
  check(isObject(row))
  const { slug, week, questionId, regionId, method, model, at, status, places, citations } = row
  const pin = pins.get(slug)
  check(pin && pin.questionId === questionId && pin.regionId === regionId)
  // 방법론 버전은 주마다 달라질 수 있다. 같은 질문과 주 안의 일치는 parseSnapshot이 본다.
  check(typeof method === 'string' && /^\d+(?:\.\d+)*$/.test(method))
  // 수집기와 같은 계약이다. 앞뒤 공백을 고쳐 받지 않는다.
  check(weeks.includes(week) && isText(model, 120) && model === model.trim())
  const measured = time(at)
  check(measured <= captured && kstSunday(new Date(measured)) === week) // 수집보다 늦은 측정은 없다
  check(status === 'ok' || status === 'empty')
  check(Array.isArray(places) && places.length <= 100 && (status === 'ok' || !places.length))
  check(Array.isArray(citations) && citations.length <= 500 && citations.every((c) => typeof c === 'string'))
  const list = places.map(parsePlace)
  check(new Set(list.map((p) => p.id)).size === list.length)
  check(list.every((p, i) => i === 0 || list[i - 1].rank < p.rank))
  return {
    slug, week, questionId, regionId, method, model, at, status,
    places: list,
    citations: publicReferences(citations), // 비공개 링크는 버린다
  }
}

/** 연속 4주 × 7질문 × 6모델이 모두 있는 자료만 허용하고, 아는 필드만 옮긴다. */
export function parseSnapshot(value, pins) {
  check(isObject(value))
  const { weeks, captured, answers } = value
  check(Array.isArray(weeks) && weeks.length === 4)
  const days = weeks.map((week) => {
    const day = time(week + 'T00:00:00Z')
    const date = new Date(day)
    check(date.getUTCDay() === 0 && date.toISOString().slice(0, 10) === week)
    return day
  })
  check(days.every((day, i) => i === 0 || days[i - 1] - day === WEEK))
  const collected = time(captured)
  check(Array.isArray(answers) && answers.length === weeks.length * QUESTIONS * MODELS)
  const rows = answers.map((row) => parseAnswer(row, pins, weeks, collected))
  const groups = new Map()
  for (const { slug, week, model, method } of rows) {
    const key = slug + ' ' + week
    if (!groups.has(key)) groups.set(key, { method, models: new Set() })
    const group = groups.get(key)
    check(group.method === method)
    group.models.add(model)
  }
  check(groups.size === weeks.length * QUESTIONS)
  check([...groups.values()].every(({ models }) => models.size === MODELS))
  return { weeks: [...weeks], captured, answers: rows }
}

/** 공개 latest.json. checked는 최근 시도, captured는 마지막 성공 시각이다. */
export function parseFeed(value, pins) {
  const snapshot = parseSnapshot(value, pins)
  const { version, state, checked } = value
  check(version === 1 && ['ok', 'pending', 'failed'].includes(state))
  check(time(snapshot.captured) <= time(checked))
  const current = kstSunday(new Date(checked))
  check(snapshot.weeks[0] <= current && (state !== 'ok' || snapshot.weeks[0] === current))
  const feed = { version, state, checked, ...snapshot }
  check(!/grk_|response_?text|genrank_?api/i.test(JSON.stringify(feed)))
  return feed
}

export const isStale = ({ checked }, now = Date.now()) => now - Date.parse(checked) > STALE
/** 자료의 최신 주가 KST 기준으로 이미 지났는지. 자료가 시계보다 앞서면 지난 것이 아니다. */
export const isPastWeek = (weeks, now = Date.now()) => weeks[0] < kstSunday(new Date(now))

const fingerprint = ({ weeks, answers }) =>
  JSON.stringify([
    weeks,
    answers
      .map((r) =>
        JSON.stringify([
          r.slug, r.week, r.model, r.at, r.status, r.method,
          r.places.map((p) => [p.id, p.name, p.rank]),
          r.citations,
        ]),
      )
      .sort(),
  ])

/** 화면의 자료와 비교해 'same' | 'behind' | 'new'. */
export function relation(shown, feed) {
  if (fingerprint(shown) === fingerprint(feed)) return 'same'
  if (regressed(shown.answers, feed.answers)) return 'behind'
  if (feed.weeks[0] !== shown.weeks[0]) return feed.weeks[0] < shown.weeks[0] ? 'behind' : 'new'
  return Date.parse(feed.captured) <= Date.parse(shown.captured) ? 'behind' : 'new'
}

/**
 * 새 자료에서 보던 장소를 다시 찾는다. 최신 주를 보고 있었다면 새 최신 주를 따른다.
 * 그 질문의 답변에서 장소가 사라졌으면 null이다.
 */
export function relocate({ weeks, answers }, oldLatest, { slug, week, model, id }) {
  const target = week === oldLatest || !weeks.includes(week) ? weeks[0] : week
  const rows = answers
    .filter((r) => r.slug === slug && (!id || r.places.some((p) => p.id === id)))
    .sort((a, b) => weeks.indexOf(a.week) - weeks.indexOf(b.week))
  const row =
    rows.find((r) => r.week === target && r.model === model) ?? rows.find((r) => r.model === model) ?? rows[0]
  return row ? { slug, week: row.week, model: row.model, id } : null
}

/** 복귀할 답변을 새 자료에서 찾고 자리 번호를 지킨다. 떠나온 시설이 사라졌으면 null이다. */
export function relocateBack(data, oldLatest, back) {
  const moved = back && relocate(data, oldLatest, back)
  return moved ? { ...moved, pitch: back.pitch } : null
}
