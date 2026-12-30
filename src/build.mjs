import { trail } from './trail-view.mjs'
import { nightScene } from './trail-art.mjs'
import { cpSync, readFileSync, mkdirSync, writeFileSync, existsSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { publicReferences } from './references.mjs'
import { buildSync } from 'esbuild'
import { acquire, commit, pathsOf, recover } from './refresh.mjs'
import { pinsOf } from './live-feed.mjs'
import { kst } from './provenance.mjs'
import { button, homeRoute, initial, nav, workspace, esc } from './view.mjs'
import {
  catalogPath, catalogSection, frame, headingCss, leads, openView, pageInfo, rowFor, siteFiles,
} from './catalog.mjs'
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
  loader: { '.svg': 'text' },
  bundle: true,
  write: false,
  minify: true,
  format: 'iife',
  platform: 'browser',
}).outputFiles[0].text
const css = ['screen', 'motion', 'postcard', 'welcome', 'notebook', 'personal', 'weekly', 'provenance', 'opening', 'decision', 'harbor', 'duo', 'trail', ...(live ? ['live'] : [])]
  .map((name) => text('src/' + name + '.css'))
  .join('\n')
const catalogCss = headingCss(css) + '\n' + text('src/catalog.css')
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
const published = []
function page(route, path, catalog) {
  const base = path === 'camping/' ? '../' : path ? '../../' : './'
  const index = site ? '' : 'index.html'
  const pageData = { ...data, route, home, ...(catalog && { catalog: { ...catalog, base, index } }) }
  const view = openView(pageData),
    c = view.focus
  const pitch = { '01': 8, '09': 9, 10: 103, 17: 104 }[c?.key] ?? null
  const payload = JSON.stringify(pageData).replaceAll('<', '\\u003c')
  const homeTitle = '반려견 동반 캠핑장 자리 찾기'
  const { title, description: desc } = catalog
    ? pageInfo(camps, catalog)
    : {
        title: homeTitle,
        description: `${homeTitle}에서 반려견과 캠핑카가 함께 들어갈 수 있는지 시설별 수칙을 확인하세요. ${view.week} 주 GenRank.com 데이터.`,
      }
  const cover = (site ? site + '/' : base) + coverPath(path)
  const canonical = site
    ? `<link rel="canonical" href="${esc(site + '/' + path)}"><meta property="og:url" content="${esc(site + '/' + path)}">`
    : ''
  const guide = catalog ? catalogSection(pageData) : ''
  const above = leads(pageData)
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#faf8ef"><title>${esc(title)} · 미자는 7번까지</title>
 <meta name="description" content="${esc(desc)}"><meta property="og:image" content="${esc(cover)}"><meta property="og:title" content="${esc(title)} · 미자는 7번까지"><meta property="og:description" content="${esc(desc)}">${canonical}<style>${catalog ? catalogCss : css}</style></head>
 <body id="top">${catalog ? '' : '<div id="solo" aria-hidden="true"></div>'}<div id="mast">${nav(profile, camps.length)}</div>${notice}
 ${catalog ? catalogPath(pageData) : trail(pageData, nightScene(text('src/duo-banner.svg')))}${above ? guide : ''}<main>${frame(pageData, view, workspace(data, view, profile, pitch, false))}</main>${above ? '' : guide}
 <footer>${status}미자는 7번까지　·　규정 확인 2026.12.28~29·　예약 가능 여부는 공식 예약처에서 확인하세요.
 <details class="supply"><summary>AI 답변은 어디서 왔나요?</summary><p>출처 GenRank.com · ${esc(weeks.at(-1))} ~ ${esc(weeks[0])} 시작 주 · 빌드에 포함한 ${answers.length}건</p>
 <p>수집기가 GenRank.com API에서 완료 주와 질문별 장소 순서를 읽어요. 운영사 수칙을 따로 대조해 자리 번호를 정합니다. 체중과 이름은 전송하지 않아요.</p>
 <a href="https://github.com/in63119/mija-camp/blob/main/genrank-api.js" target="_blank" rel="noopener noreferrer">API 호출 코드 ↗</a>
 <a href="https://github.com/in63119/mija-camp/actions/workflows/refresh.yml" target="_blank" rel="noopener noreferrer">수집 기록 ↗</a></details>
 <details><summary>질문과 캠핑장별 바로가기</summary><div><a href="${base}camping/${index}">캠핑 카테고리</a>${[...new Set(camps.map((x) => x.slug))].map((s) => `<a href="${base}q/${s}/${index}">${camps.find((c) => c.slug === s).label} 질문</a>`).join('')}${camps
   .map((x) => `<a href="${base}camp/${x.key}/${index}">${esc(x.name)}</a>`)
   .join('')}</div></details></footer>
 <dialog id="modal" aria-labelledby="pop-title"><div id="panel"></div></dialog><div class="sr" id="status" role="status"></div>
 <script id="payload" type="application/json">${payload}</script><script>${js}</script></body></html>`
  if (/grk_[a-z\d]{16}|response_text|GENRANK_API_KEY/i.test(html)) throw Error('출력 필드 확인 필요')
  mkdirSync(join(paths.site, path), { recursive: true })
  writeFileSync(join(paths.site, path, 'index.html'), html)
  published.push(path)
}
mkdirSync(paths.site)
page(home, '')
page(home, 'camping/', { type: 'camping' })
for (const slug of new Set(camps.map((x) => x.slug))) page({ slug }, 'q/' + slug + '/', { type: 'question', slug })
for (const c of camps) {
  // 최근 답변에서 사라진 시설도 주소와 규정 안내는 유지한다.
  const r = rowFor(data, c)
  const route = r ? { slug: r.slug, model: r.model, week: r.week, id: c.id } : { slug: c.slug, id: c.id }
  page(route, 'camp/' + c.key + '/', { type: 'camp', key: c.key })
}
if (published.length !== 41) throw Error('정적 문서 수 확인 필요')
if (site)
  for (const [name, body] of Object.entries(siteFiles(site, published))) writeFileSync(join(paths.site, name), body)
if (existsSync('covers')) cpSync('covers', join(paths.site, 'covers'), { recursive: true })
if (lock) {
  if (!lock.owned()) throw Error('빌드 중에 잠금을 잃었습니다.')
  commit(paths)
  lock.release()
}
console.log('정적 문서 생성 완료 · ' + weeks[0] + ' 주 · ' + camps.length + '곳')
