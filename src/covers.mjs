import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { art } from './scenery.mjs'
import { esc, busan } from './view.mjs'
import camps from '../data/camps.json' with { type: 'json' }
const files = [
  ['home', '미자는 7번까지', busan],
  ['camping', `반려견 동반 수칙 ${camps.length}곳`, busan],
  ...[...new Set(camps.map((c) => c.slug))].map((slug) => [
    'q-' + slug,
    camps.find((c) => c.slug === slug).label + ' 캠핑장 추천',
    slug,
  ]),
  ...camps.map((c) => ['camp-' + c.key, c.name, c.slug]),
]
mkdirSync('covers', { recursive: true })
const b = await chromium.launch({
  executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
})
try {
  const p = await b.newPage({ viewport: { width: 1200, height: 630 } })
  for (const [file, title, slug] of files) {
    const key = file.startsWith('camp-') ? file.slice(5) : camps.find((c) => c.slug === slug)?.key
    await p.setContent(`<!doctype html><html lang="ko"><meta charset="utf-8">
  <style>body{margin:0;background:#fff8e5;color:#143e32;text-align:center;font:700 29px -apple-system,sans-serif}p{margin:15px 0 2px;color:#a73d20}h1{font-size:57px;letter-spacing:-.045em;margin:0}svg{position:absolute;bottom:0;width:100%;left:0}</style>
  <p>${file === 'home' ? '우리 개와 캠핑카, 함께 들어갈 수 있을까?' : '미자는 7번까지　/　반려견 동반 수칙'}</p><h1>${esc(title)}</h1>${art('camper', null, 'neutral', key)}</html>`)
    await p.screenshot({ path: 'covers/' + file + '.png' })
  }
} finally {
  await b.close()
}
console.log(files.length + '개 공유 그림 생성')
