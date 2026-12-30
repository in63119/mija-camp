import { cleanTeam, matchTeams, teamRows } from './duo.mjs'

// 텐트 팀의 체중만 바꿔 15kg 경계의 앞뒤를 비교한다. DOM을 쓰지 않는다.
const team = (gear, weight) =>
  cleanTeam({ weights: [weight], gear, height: '', length: '', vehicle: 'unknown' })

// 온전한 자료는 질문·주마다 서비스가 6개다.
const SERVICES = 6

// 한 질문·주에 있어야 할 답변 수. 주끼리는 합치지 않아 model id가 바뀌어도 늘지 않는다.
// 같은 주의 다른 질문에만 남은 서비스도 세되, 질문마다 id가 다를 수 있어 6개까지만 인정한다.
// 서비스를 하나도 알 수 없으면 주마다 적어도 한 건이 빠진 것으로 본다.
function width({ answers, weeks }) {
  const perWeek = new Map()
  const perQuestion = new Map()
  const add = (groups, key, model) => groups.set(key, (groups.get(key) ?? new Set()).add(model))
  for (const row of answers) {
    if (!row?.model || !weeks.includes(row.week)) continue
    add(perWeek, row.week, row.model)
    add(perQuestion, JSON.stringify([row.slug, row.week]), row.model)
  }
  const widest = (groups) => Math.max(1, ...[...groups.values()].map(({ size }) => size))
  return Math.max(widest(perQuestion), Math.min(widest(perWeek), SERVICES))
}

// 주마다 따로 센다.
function missingOf(data, rows) {
  const each = width(data)
  const judged = rows.filter(({ state }) => ['found', 'unknown', 'none'].includes(state))
  return [...new Set(data.weeks)].reduce(
    (sum, week) => sum + each - judged.filter(({ row }) => row.week === week).length,
    0,
  )
}

function assignments({ left, right }) {
  const [a, b] = [left, right].map(({ sites }) =>
    sites.filter(({ state }) => state === 'pass').map(({ n }) => n),
  )
  return a.reduce((sum, x) => sum + b.filter((y) => y !== x).length, 0)
}

// weight는 십진수 문자열이다. 형식이 틀리면 null을 준다.
// missing이 0보다 크면 found가 0이어도 '후보 없음'으로 단정할 수 없다.
export function boundary(data, weight) {
  const b = team('tent', weight)
  if (!b) return null
  const matches = matchTeams(data, team('camper', '11'), b)
  const rows = teamRows(data, matches).filter(({ row }) => data.weeks.includes(row.week))
  const count = (state) => rows.filter((entry) => entry.state === state).length
  const [found, unknown, none] = ['found', 'unknown', 'none'].map(count)
  const port = matches.find(({ camp }) => camp.key === '01') ?? null
  return {
    rows,
    found,
    unknown,
    none,
    missing: missingOf(data, rows),
    port,
    pair: port?.pair ?? null,
    combinations: port && assignments(port),
  }
}
