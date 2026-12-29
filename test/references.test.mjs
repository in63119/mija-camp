import assert from 'node:assert/strict'
import test from 'node:test'
import { publicReferences } from '../src/references.mjs'

const base = 'https://example.org/'
const keeps = (query, expected = query) =>
  assert.deepEqual(publicReferences([base + query]), [base + expected], query)
const drops = (query) => assert.deepEqual(publicReferences([base + query]), [], query)

test('removes tracking without re-encoding the remaining query', () => {
  keeps('?q=%B0%A1&utm_source=abc', '?q=%B0%A1')
  keeps('?q=%B0%A1')
  keeps('?utm_source=a&q=%b0%a1+x%20y&q=2&fbclid=z&q=2&flag&e=', '?q=%b0%a1+x%20y&q=2&q=2&flag&e=')
  keeps('?q=%EA%B0%80&%75tm_medium=a', '?q=%EA%B0%80')
  keeps('?utm_source=a&gclid=b', '')
})

test('allows author but not auth parameters', () => {
  for (const key of ['author', 'authors', 'author_id']) keeps(`?${key}=dubu`)
  for (const key of ['auth', 'oauth', 'auth_key', 'authentication', 'authorization', 'authorize', 'author_token'])
    drops(`?${key}=x`)
})

test('keeps excluding private and nested values', () => {
  for (const query of [
    '?token=x',
    '?code=x',
    '?u=https%3A%2F%2Fa.com%2F%3Fsig%3Dx',
    '?u=https%253A%252F%252Fa.com%252F%253Fsig%253Dx',
    '?u=%2525252525253D',
  ]) drops(query)
})

test('checks repeatedly encoded top-level keys', () => {
  for (const query of ['?%2574oken=x', '?%252574oken=x']) drops(query)
  keeps('?%2561uthor=dubu')
})

test('still checks ASCII next to bytes that are not UTF-8', () => {
  for (const query of [
    '?q=%B0%A1&%74oken=x',
    '?q=%B0%A1%26%73ig%3Dx',
    '?q=%B0%A1%2526sig%253Dx',
    '?q=%B0%0A',
    '?q=%B0%0D',
    '?q=%B0%00',
    '?q=%B0%67rk_x',
    '%B0%67rk%5Fx',
  ]) drops(query)
})

const cafes = ['https://cafe.naver.com/sample/1', 'https://m.cafe.naver.com/sample/1']

test('removes only the Naver Cafe share signature and keeps the post', () => {
  for (const cafe of cafes) {
    for (const [query, expected] of [
      ['?art=dummy', ''],
      ['?ART=dummy', ''],
      ['?%61rt=dummy', ''],
      ['?%41%52%54=dummy', ''],
      ['?art', ''],
      ['?art=sig=dummy', ''],
      ['?art=a&q=%b0%a1+x%20y&Art=b&q=2&%61Rt=c&flag&e=', '?q=%b0%a1+x%20y&q=2&flag&e='],
      ['?q=%B0%A1&utm_source=a&art=b', '?q=%B0%A1'],
      ['?article=1&start=2&art_id=3', '?article=1&start=2&art_id=3'],
      ['?%2561rt=dummy', '?%2561rt=dummy'],
      ['?q=x%26art%3Ddummy', '?q=x%26art%3Ddummy'],
    ]) assert.deepEqual(publicReferences([cafe + query]), [cafe + expected], cafe + query)
  }
})

test('keeps art on every other host', () => {
  keeps('?art=modern&ART=x&%61rt=y')
  for (const host of ['naver.com', 'blog.naver.com', 'x.cafe.naver.com', 'notcafe.naver.com', 'cafe.naver.com.example.org']) {
    const url = `https://${host}/sample/1?art=modern`
    assert.deepEqual(publicReferences([url]), [url])
  }
})

test('keeps private filters, order and deduplication for Naver Cafe', () => {
  const [cafe, mobile] = cafes
  for (const query of ['?art=dummy&token=x', '?sig=x&art=dummy', '?art=dummy&u=https%3A%2F%2Fa.com%2F%3Fsig%3Dx'])
    assert.deepEqual(publicReferences([cafe + query]), [], query)
  assert.deepEqual(
    publicReferences([`${mobile}?art=a`, `${base}?art=x`, { url: `${cafe}?art=a` }, `${cafe}?art=b`, mobile]),
    [mobile, `${base}?art=x`, cafe],
  )
})
