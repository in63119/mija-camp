// 목차(/camping/), 질문(/q/), 시설(/camp/) 페이지의 고유 내용.
// 빌드와 브라우저가 같은 함수로 그려, 새 자료를 적용해도 정적 문서와 같은 틀을 유지한다.
// data.catalog = { type: 'camping' | 'question' | 'camp', slug?, key?, base }. 홈에는 없다.
import { create, esc, link, source, titleOf } from './view.mjs'
import { kst } from './provenance.mjs'

// camps.json의 dog·car·tip을 한 줄로 줄인 문구. 원장의 규정을 고치면 함께 고친다.
export const rules = {
  '01': '15kg 미만, 최대 2마리. 오토 1~7번과 데크 17·18번만 동반',
  '02': '전 구역 반려동물 금지. 등록된 시각장애인 안내견만 예외',
  '03': '2026년 7월부터 모든 객실에서 반려동물 금지',
  '04': '펜션과 글램핑 모두 반려동물 동반 입실 금지',
  '05': '캠핑카 요금이 있어도 반려동물은 출입 금지',
  '06': '10kg 미만 소형견만 A·B 구역 동반. C 구역은 제외',
  '07': '8kg 이하 소형견만 동반. 캠핑장 안 산책 금지',
  '08': '동물 동반 출입과 캠핑카·카라반 반입 모두 금지',
  '09': '등록견의 체급별 운영 주간 확인. 캠핑카는 9·10·14·15·16번 입차 불가',
  10: '반려견 지구는 101·102·103·105·106번. 정확히 15kg이면 문의',
  11: 'A 구역은 체중 제한 없음, B 구역은 15kg까지',
  12: '15kg 미만 소형견만 동반. 기본 2마리와 차량 1대',
  13: '체중 10kg 이하이면서 체고 40cm 이하. 최대 4마리',
  14: '반려견 동반 필수. 확인한 콩자갈 상품은 10kg 이하',
  15: '전 객실 7kg 제한, 최대 2마리',
  16: '개별 펜스가 있는 자리. 체중 기준은 미확인',
  17: '오토야영장은 목줄을 하고 동반 가능. 대여 카라반은 출입 금지',
  18: '일반 반려동물 금지. 5.5m 미만 캠핑카는 8·9·10번만 가능',
  19: '반려동물과 개인 캠핑카·카라반 모두 금지',
  20: '반려동물 금지. 개인 캠핑카와 카라반도 금지',
  21: '반려동물 동반 입실 금지. 캠핑카 반입 규정은 미확인',
  22: '예약처는 15kg 이하 조건부 허용, 인천투어는 불가로 안내',
  23: '전체 시설 반려동물 금지. 캠핑카와 개인 카라반도 불가',
  24: '반려동물 금지. 2027년 2월 28일까지 겨울철 휴장',
  25: '반려동물 동반 출입 금지. 카라반과 트레일러도 불가',
  26: '운영사 수칙상 반려동물 출입 금지',
  27: '반려동물 동반 불가. 글램핑 텐트와 고정 카라반 시설',
  28: '반려견 규정 미확인. 2027년 2월 28일까지 겨울철 휴장',
  29: '고캠핑 안내상 반려동물 동반 불가',
  30: '반려동물 출입 불가. 개인 캠핑카·텐트 반입은 미확인',
  31: '반려동물 출입 불가. 고정 카라반과 펜션 시설',
  32: '반려동물 출입 불가. 고캠핑 기준, 장비 반입은 미확인',
}
// 갈 수 있는 곳부터 보여 준다.
const kinds = [
  ['번호', '자리 번호마다 조건이 다른 곳'],
  ['구역', '구역이나 상품마다 조건이 다른 곳'],
  ['시설', '시설 공통 조건이 있는 곳'],
  ['보류', '운영사에 먼저 확인할 곳'],
  ['금지', '반려동물 동반을 금지하는 곳'],
]
const order = (c) => kinds.findIndex(([kind]) => kind === c.kind)
const tones = [
  ['some', '조건부 동반'],
  ['ask', '확인 필요'],
  ['no', '동반 금지'],
]
const toneOf = ({ kind }) => tones[kind === '금지' ? 2 : kind === '보류' ? 1 : 0]
const badge = (c) => {
  const [tone, label] = toneOf(c)
  return `<span class="cat-badge ${tone}">${label}</span>`
}
const regionOf = (c) => (c.label === '전국 애견' ? '애견 동반' : c.label)
const slugsOf = (camps) => [...new Set(camps.map((c) => c.slug))]
const campsOf = (camps, slug) =>
  camps.filter((c) => c.slug === slug).sort((a, b) => order(a) - order(b))
const questionOf = (camps, slug) =>
  titleOf(slug) || regionOf(camps.find((c) => c.slug === slug)) + ' 캠핑장 추천해 줘'
const dots = (date) => esc(date.replaceAll('-', '.'))
const has = (row, c) => row.places.some((p) => p.id === c.id)
const pageCamp = ({ camps, catalog }) => camps.find((c) => c.key === catalog.key)
const tally = (camps) =>
  tones
    .map(([tone, label]) => [tone, label, camps.filter((c) => toneOf(c)[0] === tone).length])
    .filter(([, , count]) => count)

/** 시설이 처음 나오는 답변. 최근 네 주에 없으면 undefined다. */
export const rowFor = ({ answers }, c) => answers.find((r) => r.slug === c.slug && has(r, c))

/** 안내가 main 위에 오고 h1을 맡는지. 답변에서 사라진 시설도 이름과 규정을 먼저 보여 준다. */
export const leads = (data) =>
  Boolean(data.catalog) && (data.catalog.type !== 'camp' || !rowFor(data, pageCamp(data)))

/** 주소의 첫 화면. 시설이 답변에 없으면 create가 고른 다른 시설을 비운다. */
export function openView(data) {
  const route = data.route || {}
  const view = create(data, route)
  if (data.catalog?.type !== 'camp' || view.focus?.id === pageCamp(data).id) return view
  return { ...view, focus: undefined }
}

/** 안내가 h1을 맡는 페이지에서 workspace의 제목을 2단계로 낮춘다. */
export function frame(data, view, html) {
  if (!leads(data)) return html
  const lowered = html
    .replace('<h1>', '<stage-name role="heading" aria-level="2">')
    .replace('</h1>', '</stage-name>')
  if (view.focus || !view.options.length) return lowered
  return lowered
    .replace('이 답변에서 확인할 수 있는 장소가 없어요.', '최근 답변에 이 캠핑장이 나오지 않았어요.')
    .replace(
      '다른 측정 주나 AI 서비스를 선택해 보세요.',
      '이용 규정은 위 안내에서 확인하세요. 답변 목록에서 다른 캠핑장을 고를 수도 있어요.',
    )
}
// 요소 선택자끼리 묶어 h1의 우선순위를 바꾸지 않고 낮춘 제목에도 같은 모양을 준다.
export const headingCss = (css) =>
  ':where(stage-name){display:block;margin:.67em 0;font-size:2em;font-weight:bold}\n' +
  css.replace(/(?<![\w.#-])h1(?![\w-])/g, ':is(h1,stage-name)')

export function pageInfo(camps, { type, slug, key }) {
  if (type === 'camp') {
    const c = camps.find((c) => c.key === key)
    return {
      title: c.name,
      description: `${c.name} 반려견·캠핑카 규정을 확인하세요. ${rules[key] ?? c.dog}. ${c.checked.replaceAll('-', '.')} 확인, 공식 링크와 주의할 점을 함께 정리했어요.`,
    }
  }
  const list = type === 'question' ? campsOf(camps, slug) : camps
  const counts = tally(list)
    .map(([, label, count]) => `${label} ${count}곳`)
    .join(', ')
  if (type === 'question') {
    const region = regionOf(list[0])
    return {
      title: `${region} 캠핑장 ${list.length}곳 반려견 규정 비교`,
      description: `${region} 캠핑장 ${list.length}곳의 공식 수칙을 비교했어요. ${counts}. AI 답변의 주별 측정 기록과 GenRank 원문도 확인하세요.`,
    }
  }
  return {
    title: `캠핑장 ${camps.length}곳 반려견 동반 규정 목차`,
    description: `질문 ${slugsOf(camps).length}개에 나온 캠핑장 ${camps.length}곳의 반려견 수칙을 한 줄씩 정리했어요. ${counts}.`,
  }
}

const url = ({ catalog }, path) => esc(catalog.base + path + (catalog.index ?? 'index.html'))
const campLink = (data, c) => `<a href="${url(data, `camp/${c.key}/`)}">${esc(c.name)}</a>`
const questionLink = (data, slug, label) => `<a href="${url(data, `q/${slug}/`)}">${label}</a>`
const chips = (camps) =>
  `<ul class="cat-tally">${tally(camps)
    .map(([tone, label, count]) => `<li class="cat-badge ${tone}">${label} ${count}곳</li>`)
    .join('')}</ul>`

/** main 위의 경로와 본문 바로가기. 자료가 바뀌어도 그대로다. */
export function catalogPath(data) {
  const { camps, catalog } = data
  const c = catalog.type === 'camp' && pageCamp(data)
  const slug = c ? c.slug : catalog.slug
  const crumbs = [`<a href="${url(data, '')}">홈</a>`]
  if (slug) crumbs.push(`<a href="${url(data, 'camping/')}">캠핑장 목차</a>`)
  else crumbs.push('<span aria-current="page">캠핑장 목차</span>')
  if (slug) {
    const label = esc(regionOf(camps.find((c) => c.slug === slug)))
    crumbs.push(c ? questionLink(data, slug, label) : `<span aria-current="page">${label}</span>`)
  }
  if (c) crumbs.push(`<span aria-current="page">${esc(c.name)}</span>`)
  return `<div class="cat-path"><nav aria-label="현재 위치"><ol>${crumbs.map((v) => `<li>${v}</li>`).join('')}</ol></nav>
 <nav aria-label="본문 바로가기"><a href="#catalog">${c ? esc(c.name) + ' ' : ''}규정 안내 보기</a><a href="#right">조건별 판정 보기</a></nav></div>`
}

function directory(data) {
  const { camps } = data
  const slugs = slugsOf(camps)
  const group = (slug) => {
    const list = campsOf(camps, slug)
    return `<section class="cat-group"><h2>${questionLink(data, slug, `“${esc(questionOf(camps, slug))}”`)}</h2>
 <p class="cat-note">${list.length}곳 확인. 질문을 누르면 규정 차이와 주별 측정 기록을 볼 수 있어요.</p>
 <ul class="cat-list">${list
   .map((c) => `<li><div>${campLink(data, c)}${badge(c)}</div><p>${esc(rules[c.key] ?? c.dog)}</p></li>`)
   .join('')}</ul></section>`
  }
  return `<h1 id="catalog-title">캠핑장 ${camps.length}곳, 반려견과 갈 수 있을까요?</h1>
 <p class="cat-lead">AI에 물은 캠핑장 질문 ${slugs.length}개에서 나온 곳을 공식 수칙과 대조했어요. 추천에 나왔어도 동반을 금지하는 곳이 있어요.</p>
 ${chips(camps)}
 <div class="cat-groups">${slugs.map(group).join('')}</div>`
}

function measurements({ answers, weeks, captured }, slug, camps) {
  const rows = answers.filter((r) => r.slug === slug)
  const line = (week) => {
    const local = rows.filter((r) => r.week === week)
    const found = local.filter((r) => camps.some((c) => has(r, c))).length
    const answered = local.filter((r) => r.status === 'ok').length
    return `<tr><th scope="row"><time datetime="${esc(week)}">${dots(week)}</time></th><td>${local.length}건</td><td>${answered}건</td><td>${found}건</td></tr>`
  }
  return `<section class="cat-measure"><h2>AI 답변 측정 기록</h2>
 <p>${dots(weeks.at(-1))} 시작 주부터 ${dots(weeks[0])} 시작 주까지 ${weeks.length}주 동안 응답 ${rows.length}건을 모았어요. 한 주는 일요일에 시작해요.</p>
 <table><caption class="sr">주별 응답 수</caption><thead><tr><th scope="col">주 시작일</th><th scope="col">응답</th><th scope="col">답변 있음</th><th scope="col">아래 시설 포함</th></tr></thead><tbody>${weeks.map(line).join('')}</tbody></table>
 <p class="cat-note">자료 수집 ${esc(kst(captured) ?? '시각 기록 없음')}</p>
 <p class="cat-links">${link('GenRank 최신 원문', source(slug) + '#model-answers')}</p></section>`
}

function question(data) {
  const { camps, catalog } = data
  const { slug } = catalog
  const list = campsOf(camps, slug)
  const item = (c) => `<li><h4>${campLink(data, c)}</h4>
 <dl><dt>반려견</dt><dd>${esc(c.dog)}</dd><dt>장비와 구역</dt><dd>${esc(c.car)}</dd></dl><p class="cat-note">${dots(c.checked)} 확인</p></li>`
  const groups = kinds
    .map(([kind, title]) => [title, list.filter((c) => c.kind === kind)])
    .filter(([, found]) => found.length)
    .map(
      ([title, found]) =>
        `<section><h3>${title} <small>${found.length}곳</small></h3><ul class="cat-rules">${found.map(item).join('')}</ul></section>`,
    )
    .join('')
  const others = slugsOf(camps)
    .filter((s) => s !== slug)
    .map((s) => `<li>${questionLink(data, s, esc(questionOf(camps, s)))}</li>`)
    .join('')
  return `<h1 id="catalog-title">${esc(regionOf(list[0]))} 캠핑장 ${list.length}곳 반려견 규정 비교</h1>
 <p class="cat-lead">“${esc(questionOf(camps, slug))}”라는 질문에서 찾아 공식 수칙을 대조한 곳이에요.</p>
 ${chips(list)}
 ${measurements(data, slug, list)}
 <section class="cat-compare"><h2>시설별 규정 차이</h2>${groups}</section>
 <nav class="cat-more" aria-labelledby="cat-others"><h2 id="cat-others">다른 질문</h2><ul>${others}</ul></nav>`
}

function facility(data) {
  const { answers, camps, weeks } = data
  const c = pageCamp(data)
  const rows = answers.filter((r) => r.slug === c.slug && r.status === 'ok')
  const found = rows.filter((r) => has(r, c))
  const best = Math.min(...found.flatMap((r) => r.places.filter((p) => p.id === c.id).map((p) => p.rank)))
  const tag = leads(data) ? 'h1' : 'h2'
  const measured = found.length
    ? `최근 ${weeks.length}주 답변 ${rows.length}건 중 ${found.length}건에 나왔고, 가장 앞선 순서는 ${best}번째였어요.`
    : `최근 ${weeks.length}주 답변 ${rows.length}건에는 나오지 않았어요. 아래 규정은 ${dots(c.checked)}에 확인한 내용이에요.`
  const others = campsOf(camps, c.slug).filter((other) => other.key !== c.key)
  return `<${tag} id="catalog-title" class="cat-title">${esc(c.name)} 이용 규정</${tag}>
 <p class="cat-lead">${esc(rules[c.key] ?? c.dog)}</p>
 <p class="cat-meta">${badge(c)} <span>공식 자료 확인일 <time datetime="${esc(c.checked)}">${dots(c.checked)}</time></span></p>
 <dl class="cat-facts"><dt>반려견</dt><dd>${esc(c.dog)}</dd><dt>장비와 구역</dt><dd>${esc(c.car)}</dd><dt>확인할 점</dt><dd>${esc(c.tip)}</dd></dl>
 <h3>공식 링크</h3><p class="cat-links">${c.links.map(([label, target]) => link(label, target)).join('')}</p>
 <h3>AI 답변에서는</h3><p>${measured}</p>
 <p class="cat-note">측정 주 ${dots(weeks.at(-1))}~${dots(weeks[0])} · ${esc(kst(data.captured) ?? '수집 시각 미확인')}</p>
 <p class="cat-links">${link(esc(regionOf(c)) + ' 최신 질문 · GenRank.com', source(c.slug))}</p>
 <p class="cat-links">${questionLink(data, c.slug, `“${esc(questionOf(camps, c.slug))}” 규정 비교`)}<a href="${url(data, 'camping/')}">캠핑장 ${camps.length}곳 목차</a></p>
 ${others.length ? `<nav class="cat-more" aria-labelledby="cat-others"><h3 id="cat-others">같은 질문의 다른 캠핑장</h3><ul>${others.map((other) => `<li>${campLink(data, other)}</li>`).join('')}</ul></nav>` : ''}`
}

export function catalogSection(data) {
  const body = { camping: directory, question, camp: facility }[data.catalog.type](data)
  return `<section id="catalog" class="catalog" tabindex="-1" aria-labelledby="catalog-title">${body}</section>`
}

/** 검색엔진용 파일. 절대 주소가 필요하므로 SITE_URL이 있을 때만 쓴다. */
export const siteFiles = (site, paths) => ({
  'robots.txt': `User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`,
  'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths
    .map((path) => `<url><loc>${esc(site + '/' + path)}</loc></url>`)
    .join('\n')}\n</urlset>\n`,
})
