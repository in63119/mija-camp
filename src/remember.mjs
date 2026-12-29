// 반려견 이름과, 동의한 브라우저에만 남기는 프로필 기록. DOM을 쓰지 않는다.
export const KEY = 'dubu-profile'
const VERSION = 1
const NAME_LIMIT = 12
const RECORD_LIMIT = 1024

// 다듬은 이름. 너무 길거나 제어문자·꺾쇠가 있으면 null이다.
export function cleanName(raw) {
  if (typeof raw !== 'string' || raw.length > 64) return null
  const name = raw.normalize('NFC').trim().replace(/ +/g, ' ')
  return [...name].length > NAME_LIMIT || /[\p{C}\p{Zl}\p{Zp}<>]/u.test(name) ? null : name
}

export const namesOf = ({ weights, names }) => weights.map((_, i) => names?.[i] || '')

// 이름을 하나도 적지 않았으면 기본 예시인 미자다.
export function dogName(profile) {
  const names = namesOf(profile)
  const given = names.filter(Boolean)
  if (!given.length) return '미자'
  const rest = names.length - given.length
  return given.join('·') + (rest ? ` 외 ${rest}마리` : '')
}

const particles = {
  가: ['가', '이', '이(가)'],
  는: ['는', '은', '은(는)'],
  를: ['를', '을', '을(를)'],
  와: ['와', '과', '과(와)'],
  랑: ['랑', '이랑', '(이)랑'],
}
// 0: 받침 없음, 1: 받침 있음, 2: 읽는 법을 알 수 없음
function ending(name) {
  const last = name.at(-1)
  if (last >= '가' && last <= '힣') return (last.charCodeAt(0) - 0xac00) % 28 ? 1 : 0
  if (/[2459aeiouy]/i.test(last)) return 0
  return /[013678lmn]/i.test(last) ? 1 : 2
}
// 미자로 쓴 문장을 다른 이름으로 바꾸고 조사를 맞춘다. 브랜드 이름은 그대로 둔다.
export const named = (text, name, escape = String) =>
  text.replace(
    /미자(?!는 7번까지)([가는를와랑])?/g,
    (_, particle) => escape(name) + (particle ? particles[particle][ending(name)] : ''),
  )

export const isMeasure = (v) =>
  typeof v === 'string' && v.length <= 32 && /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(v) && Number(v) > 0

const hasKeys = (value, keys) =>
  value !== null &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  Object.keys(value).sort().join() === keys

// 저장 전후에 같은 검사를 쓴다. 하나라도 어긋나면 고치지 않고 null을 준다.
export function checkProfile(value) {
  if (!hasKeys(value, 'gear,height,length,names,vehicle,weights')) return null
  const { names, weights, gear, height, length, vehicle } = value
  const optional = (v) => v === '' || isMeasure(v)
  const valid =
    Array.isArray(weights) &&
    weights.length >= 1 &&
    weights.length <= 4 &&
    weights.every(isMeasure) &&
    Array.isArray(names) &&
    names.length === weights.length &&
    names.every((name) => typeof name === 'string' && cleanName(name) === name) &&
    ['camper', 'tent'].includes(gear) &&
    ['unknown', 'small', 'large', 'caravan'].includes(vehicle) &&
    optional(height) &&
    optional(length) &&
    (weights.length === 1 || height === '')
  return valid ? { names: [...names], weights: [...weights], gear, height, length, vehicle } : null
}

// 차단된 브라우저에서는 localStorage를 읽는 것만으로 예외가 난다.
const browser = () => localStorage

// state: ok, empty, broken, version(다른 버전), blocked(읽기 차단)
export function recall(storage = browser) {
  let raw
  try {
    raw = storage().getItem(KEY)
  } catch {
    return { state: 'blocked', raw: null, profile: null }
  }
  const failed = (state) => ({ state, raw, profile: null })
  if (raw === null) return failed('empty')
  if (raw.length > RECORD_LIMIT) return failed('broken')
  let record
  try {
    record = JSON.parse(raw)
  } catch {
    return failed('broken')
  }
  if (Number.isInteger(record?.version) && record.version !== VERSION) return failed('version')
  const profile =
    hasKeys(record, 'profile,version') && record.version === VERSION ? checkProfile(record.profile) : null
  return profile ? { state: 'ok', raw, profile } : failed('broken')
}

// known: 이 탭이 마지막으로 본 원문. 그사이 달라졌으면 쓰지 않고 stale을 준다. 재시도하지 않는다.
export function remember(profile, known, storage = browser) {
  const now = recall(storage)
  if (now.state === 'blocked') return now
  if (now.raw !== known) return { ...now, state: 'stale' }
  const checked = checkProfile(profile)
  if (!checked) return { state: 'failed' }
  const raw = JSON.stringify({ version: VERSION, profile: checked })
  try {
    storage().setItem(KEY, raw)
  } catch {
    return { state: 'failed' }
  }
  // 쓰기가 끝난 뒤에는 검증 읽기 실패와 실제 저장 실패를 구별한다.
  const confirmed = recall(storage)
  if (confirmed.state === 'blocked') return { state: 'uncertain', raw, profile: checked }
  return confirmed.raw === raw ? confirmed : { ...confirmed, state: 'stale' }
}

// 편집 도중 다른 탭에서 바뀌었으면 null을 반환하고 저장된 값을 보존한다.
export function forget(known, storage = browser) {
  try {
    const store = storage()
    if (store.getItem(KEY) !== known) return null
    store.removeItem(KEY)
    // 삭제 요청은 끝났다. 실제 빈 값인지 여부는 호출자가 recall()로 한 번만 검증한다.
    return true
  } catch {
    return false
  }
}
