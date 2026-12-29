import { cpSync, readFileSync, mkdirSync, writeFileSync, existsSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { publicReferences } from './references.mjs'
import { buildSync } from 'esbuild'
import { acquire, commit, pathsOf, recover } from './refresh.mjs'
import { pinsOf } from './live-feed.mjs'
import { kst } from './provenance.mjs'
import { button, create, homeRoute, initial, nav, workspace, esc } from './view.mjs'
const text = (p) => readFileSync(p, 'utf8')
const args = process.argv.slice(2)
const staged = args.length > 0
const paths = pathsOf('.')
const isCandidate = (p) => existsSync(p) && existsSync(paths.input) && realpathSync(p) === realpathSync(paths.input)
if (staged && !(args.length === 2 && args[0] === '--from-sync' && isCandidate(args[1])))
  throw Error('인자는 --from-sync와 잠금 안의 candidate.json만 쓸 수 있습니다.')
// --from-sync는 refresh가 잠금과 교체를 맡는다. 단독 실행의 잠금은 예외로 끝나도 exit에서 풀린다.
const lock = staged ? null : acquire(paths.lock)
if (!staged && !lock) throw Error('갱신 중에는 기존 자료를 빌드할 수 없습니다.')
if (lock) recover(paths)
const data = { ...JSON.parse(text(staged ? paths.input : paths.file)), camps: JSON.parse(text('data/camps.json')) }
const { answers, camps, weeks } = data
if (
  weeks.length !== 4 ||
  answers.length !== 168 ||
  new Set(answers.map((a) => a.slug + a.week + a.model)).size !== 168 ||
  camps.length !== 32
)
  throw Error('응답 또는 시설 데이터 누락')
// A failed refresh may build from a snapshot written by an older version.
for (const row of answers) row.citations = publicReferences(row.citations)
// MIJA_LIVE=1일 때만 공개 자료를 조회한다. 기본 빌드에는 조회 코드가 들어가지 않는다.
const live = process.env.MIJA_LIVE === '1'
if (live) {
  pinsOf(answers) // 고정 ID가 없으면 화면에서 새 자료를 검증할 수 없다
  delete data.refresh // 로컬 갱신 상태 대신 공개 자료의 상태를 쓴다
}
const js = buildSync({
  entryPoints: ['src/client.mjs'],
  define: { __LIVE__: String(live) },
  bundle: true,
  write: false,
  minify: true,
  format: 'iife',
  platform: 'browser',
}).outputFiles[0].text
const css = ['screen', 'motion', 'postcard', 'welcome', 'notebook', 'personal', 'weekly', 'provenance', ...(live ? ['live'] : [])]
  .map((name) => text('src/' + name + '.css'))
  .join('\n')
const home = homeRoute(data)
const status = live
  ? `<section id="live" class="live" data-tone="wait" aria-label="자료 자동 확인"><div class="live-copy"><p><b id="live-title">저장된 자료예요</b> <span id="live-detail"></span></p><p id="live-time">저장 자료 ${kst(data.captured) ?? '시각 기록 없음'}</p></div>
 <div class="live-actions">${button('live-apply', '새 자료 적용', 'is-off', '', 'disabled')}${button('live-retry', '다시 확인')}</div><div class="sr" id="live-say" role="status"></div></section>`
  : ''
// 평소에는 숨긴다. 지연, 오류, 새 자료일 때 하단 상태로 가는 바로가기다.
const notice = live ? button('live-show', '<b></b><span></span>', 'live-top', '', 'id="live-top" hidden') : ''
const profile = initial()
const site = process.env.SITE_URL ? new URL(process.env.SITE_URL).origin : null
const coverPath = (path) => 'covers/' + (path ? path.slice(0, -1).replaceAll('/', '-') : 'home') + '.png'
function page(route, path, title) {
  const view = create(data, route),
    c = view.focus
  const pitch = { '01': 8, '09': 9, 10: 103, 17: 104 }[c?.key] ?? null
  const payload = JSON.stringify({ ...data, route, home }).replaceAll('<', '\\u003c')
  const desc = `${title}에서 반려견과 캠핑카가 함께 들어갈 수 있는지 시설별 수칙을 확인하세요. ${view.week} 주 GenRank.com 데이터.`
  const base = path === 'camping/' ? '../' : path ? '../../' : './'
  const cover = (site ? site + '/' : base) + coverPath(path)
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#faf8ef"><title>${esc(title)} · 미자는 7번까지</title>
 <meta name="description" content="${esc(desc)}"><meta property="og:image" content="${esc(cover)}"><meta property="og:title" content="${esc(title)} · 미자는 7번까지"><meta property="og:description" content="${esc(desc)}"><style>${css}</style></head>
 <body id="top"><div id="mast">${nav(profile, camps.length)}</div>${notice}
 <main>${workspace(data, view, profile, pitch, false)}</main>
 <footer>${status}미자는 7번까지　·　규정 확인 2026.12.28~29·　예약 가능 여부는 공식 예약처에서 확인하세요.
 <details><summary>질문과 캠핑장별 바로가기</summary><div><a href="${base}camping/index.html">캠핑 카테고리</a>${[...new Set(camps.map((x) => x.slug))].map((s) => `<a href="${base}q/${s}/index.html">${camps.find((c) => c.slug === s).label} 질문</a>`).join('')}${camps
   .filter((x) => rowFor(x))
   .map((x) => `<a href="${base}camp/${x.key}/index.html">${esc(x.name)}</a>`)
   .join('')}</div></details></footer>
 <dialog id="modal" aria-labelledby="pop-title"><div id="panel"></div></dialog><div class="sr" id="status" role="status"></div>
 <script id="payload" type="application/json">${payload}</script><script>${js}</script></body></html>`
  if (/grk_[a-z\d]{16}|response_text|GENRANK_API_KEY/i.test(html)) throw Error('출력 필드 확인 필요')
  mkdirSync(join(paths.site, path), { recursive: true })
  writeFileSync(join(paths.site, path, 'index.html'), html)
}
function rowFor(c) {
  return answers.find((r) => r.slug === c.slug && r.places.some((p) => p.id === c.id))
}
mkdirSync(paths.site)
page(home, '', '반려견 동반 캠핑장 자리 찾기')
page(home, 'camping/', `반려견 동반 캠핑장 ${camps.length}곳`)
for (const slug of new Set(camps.map((x) => x.slug)))
  page({ slug }, 'q/' + slug + '/', camps.find((x) => x.slug === slug).label + ' 캠핑장 추천')
for (const c of camps) {
  const r = rowFor(c)
  if (r) page({ slug: r.slug, model: r.model, week: r.week, id: c.id }, 'camp/' + c.key + '/', c.name)
}
if (existsSync('covers')) cpSync('covers', join(paths.site, 'covers'), { recursive: true })
if (lock) {
  if (!lock.owned()) throw Error('빌드 중에 잠금을 잃었습니다.')
  commit(paths)
  lock.release()
}
console.log('정적 문서 생성 완료 · ' + weeks[0] + ' 주 · ' + camps.filter(rowFor).length + '곳')
