// 빌드 전에도 돈다. 답변은 여기서 만들고, dist 검사는 새 문서가 있을 때만 한다.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import {
  catalogPath,
  catalogSection,
  frame,
  headingCss,
  leads,
  openView,
  pageInfo,
  rowFor,
  rules,
  siteFiles,
} from '../src/catalog.mjs'
import { esc, homeRoute, initial, workspace } from '../src/view.mjs'

const root = new URL('../', import.meta.url)
const camps = JSON.parse(readFileSync(new URL('data/camps.json', root), 'utf8'))
const slugs = [...new Set(camps.map((c) => c.slug))]
const weeks = ['2026-12-27', '2026-12-20', '2026-12-13', '2026-12-06']
const models = [
  'openai/gpt-6-luna',
  'anthropic/claude-haiku-5.5',
  'google/gemini-3.5-flash-lite',
  'serpapi/google-ai-overview',
  'serpapi/naver-ai-mode',
  'serpapi/naver-ai-overview',
]
const count = (html, pattern) => (html.match(pattern) ?? []).length

function fixture(without = []) {
  const answers = weeks.flatMap((week) =>
    slugs.flatMap((slug, i) =>
      models.map((model) => ({
        slug,
        week,
        model,
        questionId: `00000000-0000-4000-8000-00000000000${i}`,
        regionId: null,
        method: '1.0',
        at: week + 'T03:00:00.000Z',
        status: 'ok',
        places: camps
          .filter((c) => c.slug === slug && !without.includes(c.key))
          .map((c, n) => ({ id: c.id, name: c.name, rank: n + 1 })),
        citations: [],
      })),
    ),
  )
  return { weeks, captured: '2026-12-29T00:00:00.000Z', answers, camps }
}
function pageOf(data, catalog) {
  const c = catalog.type === 'camp' && data.camps.find((c) => c.key === catalog.key)
  const row = c && rowFor(data, c)
  const route = c
    ? { slug: c.slug, id: c.id, ...(row && { week: row.week, model: row.model }) }
    : catalog.type === 'question'
      ? { slug: catalog.slug }
      : homeRoute(data)
  return { ...data, route, catalog: { base: '../../', ...catalog } }
}
const catalogs = [
  { type: 'camping' },
  ...slugs.map((slug) => ({ type: 'question', slug })),
  ...camps.map(({ key }) => ({ type: 'camp', key })),
]
function render(page) {
  const view = openView(page)
  return { view, main: frame(page, view, workspace(page, view, initial(), null, false)) }
}

test('목차는 7개 질문과 32개 시설을 한 번씩 연결한다', () => {
  const html = catalogSection(pageOf(fixture(), { type: 'camping' }))
  assert.equal(slugs.length, 7)
  assert.deepEqual(Object.keys(rules).sort(), camps.map((c) => c.key).sort())
  for (const { key } of camps) {
    assert.equal(html.split(`camp/${key}/index.html`).length, 2, key)
    assert.ok(html.includes(rules[key]), key)
  }
  for (const slug of slugs) assert.equal(html.split(`q/${slug}/index.html`).length, 2, slug)
})

test('질문 페이지는 그 질문의 시설과 주별 응답 수만 싣는다', () => {
  for (const slug of slugs) {
    const html = catalogSection(pageOf(fixture(), { type: 'question', slug }))
    for (const c of camps) assert.equal(html.includes(`camp/${c.key}/`), c.slug === slug, c.key)
    assert.equal(count(html, /<tr><th scope="row">/g), 4)
    assert.equal(count(html, /<td>6건<\/td>/g), 12)
    assert.ok(html.includes('https://www.genrank.com/ko-kr/q/' + slug))
  }
})

test('시설 페이지에는 규정, 확인일, 공식 링크와 상위 이동이 있다', () => {
  for (const c of camps) {
    const page = pageOf(fixture(), { type: 'camp', key: c.key })
    const html = catalogSection(page)
    assert.ok(html.includes(`datetime="${c.checked}"`))
    // 시설 공식 링크와 해당 지역의 GenRank 질문 링크를 별도로 확인한다.
    const official = html.split('<h3>공식 링크</h3>')[1].split('<h3>AI 답변에서는</h3>')[0]
    assert.equal(count(official, /target="_blank"/g), c.links.length)
    for (const [, url] of c.links) assert.ok(official.includes('href="' + esc(url) + '"'))
    assert.equal(count(html, /target="_blank"/g), c.links.length + 1)
    assert.ok(html.includes('href="https://www.genrank.com/ko-kr/q/' + c.slug + '"'))
    assert.ok(html.includes(`q/${c.slug}/index.html`) && html.includes('camping/index.html'))
    assert.equal(openView(page).focus.id, c.id)
  }
})

test('모든 페이지의 h1은 하나이고 제목과 설명은 겹치지 않는다', () => {
  for (const without of [[], camps.map((c) => c.key)])
    for (const catalog of catalogs) {
      const page = pageOf(fixture(without), catalog)
      const html = catalogPath(page) + catalogSection(page) + render(page).main
      assert.equal(count(html, /<h1[\s>]/g), 1, JSON.stringify(catalog))
    }
  const info = catalogs.map((c) => pageInfo(camps, c))
  for (const field of ['title', 'description'])
    assert.equal(new Set(info.map((v) => v[field])).size, 40, field)
})

test('답변에서 사라진 시설의 주소는 다른 시설을 열지 않는다', () => {
  for (const { key, name } of camps) {
    const page = pageOf(fixture([key]), { type: 'camp', key })
    const { view, main } = render(page)
    assert.equal(leads(page), true)
    assert.equal(view.focus, undefined, name)
    assert.doesNotMatch(main, /<h1|<stage-name|class="scene"/)
    assert.match(catalogSection(page), /나오지 않았어요/)
  }
  // 자료에 다시 나오면 같은 주소에서 그 시설이 열린다.
  const page = { ...pageOf(fixture(['17']), { type: 'camp', key: '17' }), ...fixture() }
  assert.equal(openView(page).focus.key, '17')
  assert.equal(leads(page), false)
})

test('새 자료를 적용하면 측정 표시가 바뀐다', () => {
  const page = pageOf(fixture(), { type: 'question', slug: slugs[0] })
  const before = catalogSection(page)
  page.answers = page.answers.map((r) =>
    r.slug === slugs[0] && r.week === weeks[0] && r.model === models[0]
      ? { ...r, status: 'empty', places: [] }
      : r,
  )
  const after = catalogSection(page)
  assert.notEqual(after, before)
  assert.equal(count(after, /<td>5건<\/td>/g), 2)
})

test('시설 문구는 이스케이프한다', () => {
  const bad = '<img src=x onerror=alert(1)>"$&'
  const data = fixture()
  data.camps = camps.map((c) =>
    c.key === '01'
      ? { ...c, name: bad, dog: bad, car: bad, tip: bad, checked: bad, links: [[bad, 'https://a.test/"><img>']] }
      : c,
  )
  for (const catalog of [catalogs[0], { type: 'question', slug: camps[0].slug }, { type: 'camp', key: '01' }]) {
    const page = pageOf(data, catalog)
    assert.doesNotMatch(catalogPath(page) + catalogSection(page), /<img/)
  }
})

test('제목 스타일과 검색엔진 파일', () => {
  const css = headingCss('.stagehead h1,.h1,#h1{color:red}')
  assert.ok(css.endsWith('.stagehead :is(h1,stage-name),.h1,#h1{color:red}'))
  const files = siteFiles('https://example.test', ['', 'camping/'])
  assert.match(files['robots.txt'], /^Sitemap: https:\/\/example\.test\/sitemap\.xml$/m)
  assert.equal(count(files['sitemap.xml'], /<loc>/g), 2)
  assert.ok(files['sitemap.xml'].includes('<loc>https://example.test/</loc>'))
})

const dist = new URL('dist/', root)
const built = (path) => readFileSync(new URL(path + 'index.html', dist), 'utf8')
const index = new URL('camping/index.html', dist)
const ready = existsSync(index) && readFileSync(index, 'utf8').includes('id="catalog"')
test('빌드한 41개 문서', { skip: !ready && '새 dist가 없음' }, () => {
  const paths = ['', 'camping/', ...slugs.map((s) => `q/${s}/`), ...camps.map((c) => `camp/${c.key}/`)]
  const titles = new Set()
  const descriptions = new Set()
  const hasSitemap = existsSync(new URL('sitemap.xml', dist))
  for (const path of paths) {
    const html = built(path)
    const body = html.slice(html.indexOf('<body'), html.indexOf('<script id="payload"'))
    assert.equal(count(body, /<h1[\s>]/g), 1, path)
    assert.equal(body.includes('id="catalog"'), path !== '', path)
    titles.add(html.match(/<title>(.*?)<\/title>/)[1])
    descriptions.add(html.match(/<meta name="description" content="(.*?)">/)[1])
    const canonical = html.match(/<link rel="canonical" href="(.*?)">/)?.[1]
    assert.equal(Boolean(canonical), hasSitemap, path)
    if (canonical) assert.equal(new URL(canonical).pathname, '/' + path)
  }
  assert.equal(titles.size, 41)
  assert.equal(descriptions.size, 41)
  if (hasSitemap)
    assert.equal(count(readFileSync(new URL('sitemap.xml', dist), 'utf8'), /<loc>/g), 41)
})
