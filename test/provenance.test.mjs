import assert from 'node:assert/strict'
import { test } from 'node:test'
import { busan, comparisonPair, summarize } from '../src/evidence.mjs'
import { notebook } from '../src/notebook.mjs'
import { personalBody } from '../src/personal-view.mjs'
import { citationsOf, kst, provenance, refreshStatus } from '../src/provenance.mjs'
import { create, gpt, initial, side, source } from '../src/view.mjs'

// 모두 가상 데이터다. 실제 측정값을 검증하지 않는다.
const weeks = ['2026-12-27', '2026-12-20']
const links = [
  ['변경 공지', 'https://example.com/notice'],
  ['예약 수칙', 'https://example.com/rules'],
  ['NOL 예약', 'https://example.com/nol'],
]
const fixture = () => ({
  captured: '2026-12-27T15:30:00Z',
  weeks,
  camps: [
    { id: 'port', key: '01', name: '부산항', slug: busan, label: '부산', kind: '조건부', checked: '2026-12-28', links },
  ],
  answers: weeks.map((week, i) => ({
    slug: busan,
    model: gpt,
    week,
    method: i ? '7.2' : '7.3',
    at: week + 'T16:05:00Z',
    status: 'ok',
    places: [{ id: 'port', name: '부산항', rank: 1 }],
    citations: [`https://site${i}.example/page`],
  })),
})
const hrefs = (html) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1])
const count = (html, url) => hrefs(html).filter((href) => href === url).length

test('시각은 KST로 바꾸고 시간대가 없으면 추측하지 않는다', () => {
  assert.equal(kst('2026-12-27T15:30:00Z'), '2026.12.28 00:30 KST')
  assert.equal(kst('2026-12-28T00:30:00+09:00'), '2026.12.28 00:30 KST')
  for (const bad of [undefined, null, '', '2026-12-27', '2026-12-27T15:30:00']) assert.equal(kst(bad), null)
})

test('인용 링크는 https만 남기고 GenRank, 계정 정보, 중복을 뺀다', () => {
  const citations = [
    'https://www.a.example/1?x="<',
    'https://www.a.example/1?x="<',
    'https://a.example/2',
    'http://b.example/',
    'javascript:alert(1)',
    'https://user:pw@c.example/',
    'https://www.genrank.com/ko-kr/q/x',
    'https://genrank.com./x',
    'https://notgenrank.com/',
    '깨진 주소',
    null,
  ]
  assert.deepEqual(citationsOf({ citations }).map((c) => c.host), ['a.example', 'a.example', 'notgenrank.com'])
  const html = provenance({ model: '<m>', method: '7.3', at: '2026-12-27T15:30:00Z', citations })
  assert.equal(html.split('target="_blank" rel="noopener noreferrer"').length, 4)
  assert.match(html, /1\. a\.example[\s\S]*2\. a\.example[\s\S]*3\. notgenrank\.com/)
  assert.match(html, /모델 &#60;m&#62;/)
  assert.doesNotMatch(html, /<details[^>]* open/)
})

test('인용이 없으면 안내하고 링크를 만들지 않는다', () => {
  for (const citations of [undefined, []]) {
    const html = provenance({ model: gpt, citations })
    assert.match(html, /0개[\s\S]*인용 링크 기록이 없어요/)
    assert.match(html, /시각 기록 없음[\s\S]*방법론 기록 없음/)
    assert.deepEqual(hrefs(html), [])
  }
})

test('갱신 성공, 실패, 대기, 상태 없음을 구분한다', () => {
  const data = fixture()
  const status = (state) =>
    refreshStatus({ ...data, refresh: state && { state, attempted: '2026-12-28T01:00:00Z' } })
  assert.match(status('ok'), /갱신 완료.*마지막 성공 2026\.12\.28 00:30 KST.*최근 시도 2026\.12\.28 10:00 KST/)
  assert.match(status('failed'), /갱신 실패.*이전에 저장한 자료.*다음 갱신 후 다시 열어/)
  assert.match(status('pending'), /측정 대기/)
  assert.doesNotMatch(status('pending'), /실패/)
  assert.match(status(), /표시 주차 12\.27 주.*저장 시각 2026\.12\.28 00:30 KST/)
  assert.doesNotMatch(status(), /성공|실패|시도|대기/)
  assert.match(refreshStatus(data, weeks[1]), /표시 주차 12\.20 주.*저장된 최신 주차 12\.27 주/)
})

test('세 화면에서 선택한 답변의 근거와 각 요약의 GenRank 질문 링크를 검증한다', () => {
  const data = fixture()
  const left = side(data, create(data, { week: weeks[1] }), initial())
  assert.deepEqual([0, 1].map((i) => count(left, data.answers[i].citations[0])), [0, 1])
  assert.equal(count(left, source(busan)), 2) // 답변 출처와 네 주 요약 출처
  assert.match(left, /class="by"[\s\S]*class="provenance"[\s\S]*class="refresh-status/)

  const { html } = personalBody(data, initial(), { index: 1 })
  assert.deepEqual([0, 1].map((i) => count(html, data.answers[i].citations[0])), [0, 1])
  assert.equal(count(html, source(busan)), 3)
  for (const [section, closing] of [['score-unique', 'p'], ['weekly-body', 'p'], ['personal-answer', 'p']]) {
    const part = html.split('class="' + section)[1]
    assert.ok(part, section)
    assert.equal(count(part.split('</' + closing + '>')[0], source(busan)), 1, section)
  }
  for (const [, url] of links) assert.equal(count(html, url), 1)
  assert.match(html, /2026-12-28 확인/)

  const story = summarize(data)
  const book = notebook(data, story, comparisonPair(story, weeks, data.answers[0]))
  for (const { citations } of data.answers) assert.equal(count(book, citations[0]), 1)
  assert.equal(count(book, source(busan)), 1)
})

test('같은 도메인과 개수여도 비교 대상과 기준의 주와 서비스를 보조 기술이 구별한다', () => {
  for (const label of ['기준 · 12.27 주 GPT', '비교 · 12.13 주 GPT']) {
    const html = provenance(fixture().answers[0], label)
    for (const tag of ['summary', 'a']) {
      const contents = html.match(new RegExp('<' + tag + '\\b[^>]*>(.*?)</' + tag + '>', 's'))[1]
      assert.ok(contents.includes(label), tag)
    }
  }
})
