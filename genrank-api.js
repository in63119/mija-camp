// Node 수집 전용. src/sync.mjs의 collect()가 CLI와 GitHub Actions에서 함께 사용한다.
import { setTimeout as wait } from 'node:timers/promises'

export class SyncError extends Error {}

export function genRank({ key, fetch = globalThis.fetch, delay = 2200 }) {
  if (typeof key !== 'string' || !key.trim()) throw new SyncError('GENRANK_API_KEY가 필요합니다.')
  const counts = { runs: 0, results: 0 }
  const options = () => ({
    method: 'GET',
    headers: { Authorization: `Bearer ${key.trim()}` },
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  })

  // URL은 이 두 경로로 고정한다. 키와 응답 본문은 오류나 실행 기록에 남기지 않는다.
  function runs(scope) {
    const query = new URLSearchParams({ language: 'ko', weeks: 8, scope })
    return read('runs', () => fetch(`https://www.genrank.com/api/v2/runs?${query}`, options()))
  }

  function results(slug, week) {
    if (!/^[a-z0-9-]+$/.test(slug)) throw new SyncError('질문 주소 오류')
    const query = new URLSearchParams({ language: 'ko', week })
    const region = slug.split('--')[1]
    if (region) query.set('region_id', region)
    return read('results', () =>
      fetch(`https://www.genrank.com/api/v2/questions/${slug}/results?${query}`, options()),
    )
  }

  async function read(kind, request) {
    if ((counts.runs || counts.results) && delay) await wait(delay)
    counts[kind]++
    let response, data
    try {
      response = await request()
    } catch {
      throw new SyncError('GenRank 연결 또는 JSON 읽기 실패')
    }
    if (response.status !== 200 || response.redirected)
      throw new SyncError('GenRank 요청 실패 HTTP ' + Number(response.status))
    if (response.headers?.has('x-genrank-stale'))
      throw new SyncError('이전 응답을 반환해 수집을 중단했습니다.')
    const limit = Number(response.headers?.get('x-ratelimit-limit'))
    if (limit > 0) delay = Math.max(delay, Math.ceil(60000 / limit) + 100)
    try {
      data = await response.json()
    } catch {
      throw new SyncError('GenRank 연결 또는 JSON 읽기 실패')
    }
    if (data?.meta?.language !== 'ko') throw new SyncError('한국어 응답이 아닙니다.')
    return data
  }

  return { runs, results, counts: () => ({ ...counts }) }
}
