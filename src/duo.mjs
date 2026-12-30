import { personal } from './personal.mjs'
import { checkProfile, isMeasure } from './remember.mjs'
import { evaluate } from './rules.mjs'
import { compareWeeks } from './weekly.mjs'

// 두 팀이 같은 캠핑장에서 서로 다른 자리를 쓸 수 있는지 본다. DOM을 쓰지 않는다.
const PREFIX = '#duo=1_'
// 32자 체중 4개와 32자 전장을 두 팀 모두 채운 길이다.
const HASH_LIMIT = 346
const gears = ['camper', 'tent']
const vehicles = ['unknown', 'small', 'large', 'caravan']

// 이름과 화면에 숨은 값을 뺀 사본. 숨은 값이라도 형식이 틀리면 고치지 않고 null을 준다.
export function cleanTeam(profile) {
  if (!Array.isArray(profile?.weights)) return null
  const weights = [...profile.weights]
  const blank = weights.map(() => '')
  const { names = blank, height } = profile
  const hidden = weights.length > 1 && isMeasure(height)
  const team = checkProfile({ ...profile, weights, names, height: hidden ? '' : height })
  if (!team) return null
  return { ...team, names: blank, ...(team.gear === 'tent' ? { vehicle: 'unknown', length: '' } : {}) }
}

// 필드 순서: 장비, 체중들, 체고, 전장, 차종. 장비와 차종은 첫 글자만 쓴다.
const encode = ({ gear, weights, height, length, vehicle }) =>
  [gear[0], weights.join('-'), height, length, vehicle[0]].join('_')

function decode([gear, weights, height, length, vehicle]) {
  const full = (values, code) => values.find((value) => value[0] === code)
  return cleanTeam({
    weights: weights.split('-'),
    gear: full(gears, gear),
    height,
    length,
    vehicle: full(vehicles, vehicle),
  })
}

export function duoHash(a, b = null) {
  const teams = (b === null ? [a] : [a, b]).map(cleanTeam)
  return teams.every(Boolean) ? PREFIX + teams.map(encode).join('_') : null
}

export function readDuo(hash) {
  if (typeof hash !== 'string' || hash.length > HASH_LIMIT || !hash.startsWith(PREFIX)) return null
  const fields = hash.slice(PREFIX.length).split('_')
  if (![5, 10].includes(fields.length)) return null
  const a = decode(fields.slice(0, 5))
  const b = fields.length === 10 ? decode(fields.slice(5)) : null
  // 다시 만든 링크와 한 글자라도 다르면 받지 않는다.
  return duoHash(a, b) === hash ? { a, b } : null
}

// 두 팀이 쓸 서로 다른 번호. 부산항은 7·6번을 먼저 고르고 나머지는 작은 번호부터 고른다.
// 황방산은 111번이 먼저다. 104번은 공식 시설표와 배치도가 달라 다른 조합이 없을 때만 쓴다.
export function pickPair(key, leftSites, rightSites) {
  const ulsan = key === '17'
  const first = (n) => Number(ulsan && n === 111)
  const [left, right] = [leftSites, rightSites].map((sites) =>
    sites
      .filter(({ state }) => state === 'pass')
      .map(({ n }) => n)
      .sort((x, y) => first(y) - first(x) || x - y),
  )
  if (key === '01' && left.includes(7) && right.includes(6)) return [7, 6]
  const pairs = left.flatMap((x) => right.filter((y) => y !== x).map((y) => [x, y]))
  return (ulsan && pairs.find((pair) => !pair.includes(104))) || (pairs[0] ?? null)
}

function stateOf(left, right, pair) {
  const states = [left.state, right.state]
  if (states.includes('check')) return 'check'
  if (states.every((state) => state === 'block')) return 'block'
  if (states.includes('block')) return 'single'
  if (pair) return 'pair'
  return left.sites.length || right.sites.length ? 'check' : 'both'
}

// 화면에 순번과 이름을 그대로 보이므로 셋 중 하나라도 없으면 읽을 수 없는 장소다.
const isPlace = (place) =>
  [place?.id, place?.name].every((text) => typeof text === 'string' && text.trim() !== '') &&
  Number.isSafeInteger(place.rank) &&
  place.rank > 0

// 같은 질문·주·서비스의 행이 겹치면 어느 쪽이 맞는지 알 수 없어 모두 비운다.
// 읽을 수 없는 장소가 섞인 답변도 비운다. 근거 보기가 쓰는 배열 순번은 유지한다.
function reliable(answers) {
  const keyOf = (row) => JSON.stringify([row?.slug, row?.week, row?.model])
  const counts = new Map()
  for (const row of answers) counts.set(keyOf(row), (counts.get(keyOf(row)) ?? 0) + 1)
  const readable = ({ status, places }) =>
    status !== 'ok' || (Array.isArray(places) && places.every(isPlace))
  return answers.map((row) =>
    row?.model && counts.get(keyOf(row)) === 1 && readable(row) ? row : {},
  )
}

// now와 before는 답변에 나왔다는 기록일 뿐이며 state에 영향을 주지 않는다.
export function matchTeams(data, a, b) {
  const [last, latest] = compareWeeks(data, []).weeks
  const answers = reliable(data.answers).filter(
    ({ status, week }) => status === 'ok' && data.weeks.includes(week),
  )
  const mentions = (camp, week) =>
    answers.filter(
      (row) => row.slug === camp.slug && row.week === week && row.places.some(({ id }) => id === camp.id),
    )
  return [...data.camps]
    .sort((x, y) => Number(x.key) - Number(y.key))
    .map((camp) => {
      const left = evaluate(camp.key, a)
      const right = evaluate(camp.key, b)
      const pair = pickPair(camp.key, left.sites, right.sites)
      const state = stateOf(left, right, pair)
      return { camp, left, right, state, pair, now: mentions(camp, latest), before: mentions(camp, last) }
    })
}

// 한 팀이라도 제한됐으면 나머지를 확인해도 함께 갈 수 없다.
export const limited = ({ left, right }) => [left.state, right.state].includes('block')

// 서로 다른 번호까지 확인한 시설만 주간 비교의 후보로 센다.
const verdictOf = (match) => (limited(match) ? 'block' : match.state === 'pair' ? 'pass' : 'check')

// 부산 답변 전체를 두 팀 기준으로 다시 판정한 행. 주를 거르지 않는다.
export function teamRows(data, matches) {
  const verdicts = new Map(matches.map((match) => [match.camp.key, verdictOf(match)]))
  const { rows } = personal({ ...data, answers: reliable(data.answers) }, null)
  return rows.map((entry) => {
    const items = entry.items.map((item) => ({
      ...item,
      verdict: { state: verdicts.get(item.camp?.key) ?? 'check' },
    }))
    const found = items.filter(({ verdict }) => verdict.state === 'pass')
    const unknown = items.some(({ verdict }) => verdict.state === 'check')
    const state = ['empty', 'unextracted'].includes(entry.state)
      ? entry.state
      : found.length
        ? 'found'
        : unknown
          ? 'unknown'
          : 'none'
    return { ...entry, items, matches: found, state }
  })
}

export const busanWeeks = (data, matches) => compareWeeks(data, teamRows(data, matches))
