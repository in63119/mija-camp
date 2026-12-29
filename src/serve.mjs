import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
const port = Number(process.env.PORT || 4177)
const dist = new URL('../dist', import.meta.url)
const previous = new URL('../.previous.tmp', import.meta.url)

// 교체 중 dist가 잠시 없을 때만 이전 화면을 쓴다. 새 화면에서 사라진 경로는 404여야 한다.
async function load(path) {
  try {
    return await readFile(new URL(dist + path))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (!existsSync(dist)) {
    const old = await readFile(new URL(previous + path)).catch(() => null)
    if (old && !existsSync(dist)) return old
  }
  return readFile(new URL(dist + path)) // 그사이 설치됐을 수 있다
}

const app = createServer(async (req, res) => {
  let path = req.url.split('?')[0]
  if (/^\/(?:camping|camp\/\d{2}|q\/[a-z0-9-]+)$/.test(path)) {
    res.writeHead(308, { Location: path + '/' }).end()
    return
  }
  path = path.replace(/\/$/, '/index.html')
  const type = /^\/covers\/[a-z0-9-]+\.png$/.test(path)
    ? 'image/png'
    : { '/robots.txt': 'text/plain; charset=utf-8', '/sitemap.xml': 'application/xml; charset=utf-8' }[path]
  if (!type &&!/^\/(?:camping\/|camp\/\d{2}\/|q\/[a-z0-9-]+\/)?index\.html$/.test(path)) {
    res.writeHead(404).end()
    return
  }
  try {
    const body = await load(path)
    res.writeHead(200, {
      'Content-Type': type ?? 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    res.end(body)
  } catch {
    res.writeHead(404).end('Run npm run build first')
  }
})
app.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + app.address().port))
