import { publicReferences } from './references.mjs'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import { setTimeout as wait } from 'node:timers/promises'

const slugs = [
  ...['busan', 'ulsan', 'incheon', 'seoul-gangdong', 'gg-guri', 'gg-gimpo'].map(
    (region) => 'places-campsites--' + region,
  ),
  'campsites-best-general-5',
]
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

class SyncError extends Error {}
function check(condition, message) {
  if (!condition) throw new SyncError(message)
}

function sunday(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const date = new Date(day)
  return date.getUTCDay() === 0 && date.toISOString().startsWith(day)
}

function completed(data, scope) {
  check(Array.isArray(data.runs), '측정 주 목록 누락')
  return new Set(
    data.runs
      .filter(
        (run) =>
          run?.scope === scope &&
          run.language === 'ko' &&
          run.status === 'completed' &&
          sunday(run.week_start),
      )
      .map((run) => run.week_start),
  )
}

// Project both cached and remote records onto the same whitelist.
function normalize(rows, slug, week) {
  const models = new Set()
  const label = week + ' ' + slug
  const start = Date.parse(week + 'T00:00:00+09:00')
  check(Array.isArray(rows) && rows.length === 6, label + ' 응답 수 불일치')
  const { questionId, regionId, method } = rows[0]
  check(
    uuid.test(questionId) &&
      (slug.includes('--') ? uuid.test(regionId) : regionId === null) &&
      typeof method === 'string' &&
      /^\d+(?:\.\d+)*$/.test(method),
    label + ' 질문 메타데이터 오류',
  )
  return rows.map((row) => {
    const { model, at, status, places } = row
    check(
      row.questionId === questionId && row.regionId === regionId && row.method === method,
      label + ' 질문 메타데이터 불일치',
    )
    check(
      typeof model === 'string' && model && model === model.trim() && !models.has(model),
      label + ' 모델 누락 또는 중복',
    )
    models.add(model)
    const measured = typeof at === 'string' && /T.*(Z|[+-]\d\d:\d\d)$/.test(at) ? Date.parse(at) : NaN
    check(measured >= start && measured < start + 7 * 86400000, label + ' 측정 시각 오류')
    check(status === 'ok' || status === 'empty', label + ' 측정 실패')
    check(Array.isArray(places) && (status !== 'empty' || !places.length), label + ' 장소 목록 오류')
    const unique = new Map()
    for (const place of places) {
      const { id, name, rank } = place ?? {}
      check(
        typeof id === 'string' &&
          uuid.test(id) &&
          typeof name === 'string' &&
          name.trim() &&
          Number.isSafeInteger(rank) &&
          rank > 0,
        label + ' 장소 필드 오류',
      )
      const key = id.toLowerCase()
      if (!unique.has(key) || unique.get(key).rank > rank) unique.set(key, { id: key, name, rank })
    }
    const sorted = [...unique.values()].sort((a, b) => a.rank - b.rank)
    check(new Set(sorted.map((place) => place.rank)).size === sorted.length, label + ' 장소 순번 중복')
    check(Array.isArray(row.citations), label + ' 인용 기록 누락')
    const citations = publicReferences(row.citations)
    return { slug, week, questionId, regionId, method, model, at, status, places: sorted, citations }
  })
}

function extract(data, slug, week) {
  const label = week + ' ' + slug
  check(data.question?.slug === slug && data.week_start === week, label + ' 질문 또는 주 불일치')
  check(
    Array.isArray(data.models) && data.models.length === 6 && Array.isArray(data.responses),
    label + ' 모델 또는 응답 목록 누락',
  )
  const scope = slug.includes('--') ? 'regional' : 'national'
  check(data.meta.scope === scope, label + ' 질문 범위 불일치')
  check(data.meta.region_id === data.question.region_id, label + ' 질문 지역 불일치')
  check(data.meta.methodology_version === data.methodology_version, label + ' 측정 방법 불일치')
  const expected = new Set(data.models.map((m) => m?.model_id))
  return normalize(
    data.responses.map((row) => {
      check(row?.week_start === week && expected.has(row.model_id), label + ' 주 또는 모델 불일치')
      check(
        Array.isArray(row.entities) && row.entities.every((e) => typeof e?.role === 'string'),
        label + ' 추출 목록 오류',
      )
      return {
        questionId: data.question.id,
        regionId: data.question.region_id,
        method: data.methodology_version,
        model: row.model_id,
        at: row.measured_at,
        status: row.status,
        citations: row.citations ?? [],
        places: row.entities.filter((e) => e.role === 'answer'),
      }
    }),
    slug,
    week,
  )
}

export async function collect({ key, previous = null, fetchImpl = fetch, delay = 2200 }) {
  check(typeof key === 'string' && key.trim(), 'GENRANK_API_KEY가 필요합니다.')
  key = key.trim()
  let requests = 0
  async function get(path, params) {
    if (requests++ && delay) await wait(delay)
    const url =
      'https://www.genrank.com/api/v2/' + path + '?' + new URLSearchParams({ language: 'ko', ...params })
    let response, data
    try {
      response = await fetchImpl(url, {
        headers: { Authorization: 'Bearer ' + key },
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
      })
      check(
        response.status === 200 && !response.redirected,
        'GenRank 요청 실패 HTTP ' + Number(response.status),
      )
      check(!response.headers?.has('x-genrank-stale'), '이전 응답을 반환해 수집을 중단했습니다.')
      const limit = Number(response.headers?.get('x-ratelimit-limit'))
      if (limit > 0) delay = Math.max(delay, Math.ceil(60000 / limit) + 100)
      data = await response.json()
    } catch (error) {
      if (error instanceof SyncError) throw error
      throw new SyncError('GenRank 연결 또는 JSON 읽기 실패')
    }
    check(data?.meta?.language === 'ko', '한국어 응답이 아닙니다.')
    return data
  }

  async function runs(scope) {
    return completed(await get('runs', { weeks: 8, scope }), scope)
  }
  const regional = await runs('regional')
  const national = await runs('national')
  const weeks = [...regional]
    .filter((week) => national.has(week))
    .sort()
    .reverse()
    .slice(0, 4)
  check(weeks.length === 4, '두 범위에서 모두 완료된 4주가 필요합니다.')
  check(
    weeks.every((w, i) => i === 0 || Date.parse(weeks[i - 1]) - Date.parse(w) === 604800000),
    '4주 연속 측정값이 필요합니다.',
  )
  const previousWeeks = Array.isArray(previous?.weeks) ? previous.weeks : []
  check(!previousWeeks.some((old) => sunday(old) && old > weeks[0]), '기존 데이터보다 이전 회차입니다.')

  const answers = []
  for (const week of weeks) {
    for (const slug of slugs) {
      let group
      if (Array.isArray(previous?.answers) && previousWeeks.includes(week)) {
        const cached = previous.answers.filter((row) => row?.slug === slug && row.week === week)
        try {
          group = normalize(cached, slug, week)
        } catch {
          /* Invalid cache: fetch this group again. */
        }
      }
      if (!group) {
        const region = slug.split('--')[1]
        const params = region ? { week, region_id: region } : { week }
        group = extract(await get('questions/' + slug + '/results', params), slug, week)
      }
      const earlier = answers.find((row) => row.slug === slug)
      if (earlier)
        check(
          earlier.questionId === group[0].questionId && earlier.regionId === group[0].regionId,
          week + ' ' + slug + ' 질문 또는 지역 ID 불일치',
        )
      answers.push(...group)
      if (import.meta.main)
        console.error(answers.length / 6 + '/28 · GET ' + requests + ' · ' + week + ' ' + slug)
    }
  }
  check(!JSON.stringify(answers).includes(key), '민감 정보 포함으로 중단')
  return { weeks, captured: new Date().toISOString(), answers }
}

// A build reads one staged snapshot while the same producer holds the sync lock.
// Never forward the operator credential to the bundler or a public page.
function publish({ root, input }) {
  execFileSync(process.execPath, ['src/build.mjs', '--from-sync', input], {
    cwd: root,
    env: { PATH: process.env.PATH, SITE_URL: process.env.SITE_URL },
    stdio: ['ignore', 'inherit', 'pipe'],
  })
  check(existsSync(join(dirname(input), 'site', 'index.html')), '정적 문서 생성 실패')
}

async function automatic(key, continuous) {
  const { refresh, schedule } = await import('./refresh.mjs')
  const root = fileURLToPath(new URL('../', import.meta.url))
  const run = async () => {
    const state = await refresh({ key, root, collect, build: publish })
    console.error({
      busy: '다른 갱신이 진행 중입니다.',
      failed: '갱신 실패 · 기존 자료를 유지합니다. 키와 연결, 빌드를 확인하세요.',
      ok: 'GenRank 확인 및 문서 생성 완료',
      pending: '새 측정 대기 · 마지막 완료 주를 표시합니다.',
    }[state])
    return state
  }
  if (!continuous) {
    if (['busy', 'failed'].includes(await run())) process.exitCode = 1
    return
  }
  // Graceful stop lets an in-flight validation finish. No follow-up is scheduled.
  const stop = new AbortController()
  const cancel = () => stop.abort()
  process.on('SIGTERM', cancel)
  process.on('SIGINT', cancel)
  try {
    await schedule({ run, signal: stop.signal })
  } finally {
    process.off('SIGTERM', cancel)
    process.off('SIGINT', cancel)
  }
}

async function cli() {
  let key = process.env.GENRANK_API_KEY?.trim()
  if (!key && !process.stdin.isTTY) {
    const lines = createInterface({ input: process.stdin })
    for await (const line of lines) {
      key = line.trim()
      break
    }
  }
  check(key, 'GENRANK_API_KEY 환경 변수 또는 한 줄 파이프 입력이 필요합니다.')
  if (process.argv.includes('--auto') || process.argv.includes('--refresh'))
    return automatic(key, process.argv.includes('--auto'))
  const dir = new URL('../data/', import.meta.url)
  const file = new URL('answers.json', dir)
  const lock = new URL('.sync.lock/', dir)
  const temp = new URL('answers.tmp', lock)
  mkdirSync(dir, { recursive: true })
  try {
    mkdirSync(lock)
  } catch (error) {
    check(error.code !== 'EEXIST', '수집 중입니다. 중단된 경우 data/.sync.lock을 확인하세요.')
    throw error
  }
  const cleanup = () => rmSync(lock, { recursive: true, force: true })
  process.once('exit', cleanup)
  process.once('SIGINT', () => process.exit(130))
  process.once('SIGTERM', () => process.exit(143))
  try {
    check(!existsSync(new URL('.answers.previous.json', dir)), '중단된 작업이 있습니다. npm run build로 먼저 복구하세요.')
    let previous = null
    try {
      previous = JSON.parse(readFileSync(file, 'utf8'))
    } catch (error) {
      if (error.code !== 'ENOENT') throw new SyncError('기존 answers.json 읽기 실패')
    }
    const snapshot = await collect({ key, previous })
    writeFileSync(temp, JSON.stringify(snapshot) + '\n', { flag: 'wx', flush: true })
    renameSync(temp, file)
    console.error(snapshot.answers.length + '건 · data/answers.json 저장 완료')
  } finally {
    process.off('exit', cleanup)
    cleanup()
  }
}

if (import.meta.main)
  cli().catch((error) => {
    console.error(error instanceof SyncError ? error.message : '수집 중 오류가 발생했습니다.')
    process.exitCode = 1
  })
