import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import fs, { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { acquire, commit, kstSunday, pathsOf, recover, refresh, schedule } from '../src/refresh.mjs'

const KEY = 'secret-key-123'
const HOUR = 3_600_000
const NOW = new Date('2026-12-29T00:00:00Z')
const OLD = {
  weeks: ['2026-12-20', '2026-12-13', '2026-12-06', '2026-11-29'],
  captured: '2026-12-21T00:00:00.000Z',
  answers: [{ text: 'old' }],
}
const NEW = {
  weeks: ['2026-12-27', '2026-12-20', '2026-12-13', '2026-12-06'],
  captured: NOW.toISOString(),
  answers: [{ text: 'new' }],
}
const REFRESH_URL = JSON.stringify(new URL('../src/refresh.mjs', import.meta.url).href)
const BUILD = fileURLToPath(new URL('../src/build.mjs', import.meta.url))

function fixture(t, original = JSON.stringify(OLD)) {
  const root = mkdtempSync(join(tmpdir(), 'refresh-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = join(root, 'data', 'answers.json')
  const lock = join(root, 'data', '.sync.lock')
  const dist = join(root, 'dist')
  const previous = join(root, '.previous.tmp')
  const backup = join(root, 'data', '.answers.previous.json')
  mkdirSync(join(root, 'data'))
  mkdirSync(dist)
  writeFileSync(join(dist, 'index.html'), 'before')
  if (original !== null) writeFileSync(file, original)
  const builds = []
  const build = ({ input }) => {
    assert.ok(isAbsolute(input))
    const raw = readFileSync(input, 'utf8')
    assert.match(raw, /^[^\n]+\n$/)
    const data = JSON.parse(raw)
    builds.push(data)
    const site = join(dirname(input), 'site')
    mkdirSync(site)
    writeFileSync(join(site, 'index.html'), `${data.refresh.state}:${data.answers[0].text}`)
  }
  const run = (options) => refresh({ key: KEY, root, now: () => NOW, collect: async () => NEW, build, ...options })
  const read = () => readFileSync(file, 'utf8')
  const page = () => readFileSync(join(dist, 'index.html'), 'utf8')
  // 임시 파일과 잠금 없이 자료와 화면만 남았는지 확인한다.
  const clean = () => {
    assert.deepEqual(readdirSync(join(root, 'data')), ['answers.json'])
    assert.deepEqual(readdirSync(root).sort(), ['data', 'dist'])
  }
  return { root, file, lock, dist, previous, backup, original, builds, run, read, page, clean }
}

// 조건에 맞는 fs 호출만 실패시킨다. 반환한 restore()로 장애를 해제한다.
function breakFs(t, method, match) {
  const real = fs[method]
  let hits = 0
  const mocked = t.mock.method(fs, method, (...args) => {
    if (match(...args.map(String))) {
      hits++
      throw new Error('injected')
    }
    return real(...args)
  })
  syncBuiltinESMExports()
  const restore = () => {
    mocked.mock.restore()
    syncBuiltinESMExports()
  }
  t.after(restore)
  return { restore, hits: () => hits }
}

test('C1 주 변경 성공, 재실행해도 중복 없음', async (t) => {
  const f = fixture(t)
  const seen = []
  const collect = async ({ key, previous }) => {
    assert.equal(key, KEY)
    seen.push(previous)
    return NEW
  }
  assert.equal(await f.run({ collect }), 'ok')
  const expected = { ...NEW, refresh: { state: 'ok', attempted: NOW.toISOString() } }
  assert.deepEqual(JSON.parse(f.read()), expected)
  assert.equal(f.page(), 'ok:new')
  assert.equal(await f.run({ collect }), 'ok')
  assert.deepEqual(JSON.parse(f.read()), expected)
  assert.deepEqual(seen, [OLD, NEW])
  assert.deepEqual(f.builds, [expected, expected])
  assert.deepEqual(readdirSync(join(f.root, 'data')), ['answers.json'])
  f.clean()
})

test('C1 이번 주가 없으면 pending, 원본이 없으면 최초 수집', async (t) => {
  const f = fixture(t, null)
  rmSync(f.dist, { recursive: true })
  const collect = async ({ previous }) => {
    assert.equal(previous, null)
    return OLD
  }
  assert.equal(await f.run({ collect }), 'pending')
  assert.equal(JSON.parse(f.read()).refresh.state, 'pending')
  assert.equal(f.page(), 'pending:old')
  f.clean()
})

test('KST 일요일 경계', () => {
  assert.equal(kstSunday(new Date('2026-12-26T14:59:59.999Z')), '2026-12-20')
  assert.equal(kstSunday(new Date('2026-12-26T15:00:00Z')), '2026-12-27')
  assert.equal(kstSunday(new Date('2027-01-02T14:59:59Z')), '2026-12-27')
})

for (const [data, state] of [[OLD, 'pending'], [NEW, 'ok']]) {
  test(`C1 수집 중 토→일을 넘으면 완료 시점의 주로 판단 (${state})`, async (t) => {
    const f = fixture(t)
    const started = new Date('2026-12-26T14:59:59Z')
    let clock = started
    const collect = async () => {
      clock = new Date('2026-12-26T15:00:01Z')
      return data
    }
    assert.equal(await f.run({ collect, now: () => clock }), state)
    assert.deepEqual(JSON.parse(f.read()).refresh, { state, attempted: started.toISOString() })
  })
}

test('C2 수집 실패는 이전본에 표시하고 다음 실행에서 복구', async (t) => {
  const f = fixture(t)
  const collect = async ({ previous }) => {
    previous.answers.length = 0 // collect의 변경이 실패 화면에 새지 않아야 한다
    throw new Error(KEY)
  }
  assert.equal(await f.run({ collect }), 'failed')
  assert.equal(f.read(), f.original)
  assert.equal(f.page(), 'failed:old')
  assert.deepEqual(f.builds, [{ ...OLD, refresh: { state: 'failed', attempted: NOW.toISOString() } }])
  assert.ok(!existsSync(f.lock))
  f.clean()
  assert.equal(await f.run(), 'ok')
  assert.equal(f.builds[1].refresh.state, 'ok')
})

test('key 누락과 손상된 원본은 0요청', async (t) => {
  let calls = 0
  const collect = async () => {
    calls++
    return NEW
  }
  const f = fixture(t)
  assert.equal(await f.run({ key: undefined, collect }), 'failed')
  assert.equal(f.builds[0].refresh.state, 'failed')
  const broken = fixture(t, '{broken')
  assert.equal(await broken.run({ collect }), 'failed')
  assert.equal(calls, 0)
  assert.equal(broken.read(), '{broken')
  assert.equal(broken.builds.length, 0)
  assert.equal(broken.page(), 'before')
})

test('key가 결과에 섞이면 저장도 빌드도 하지 않음', async (t) => {
  const f = fixture(t)
  assert.equal(await f.run({ collect: async () => ({ ...NEW, answers: [{ text: KEY }] }) }), 'failed')
  assert.equal(f.read(), f.original)
  assert.ok(!JSON.stringify(f.builds).includes(KEY))
})

test('C3 동시 실행은 하나만 수집', async (t) => {
  const f = fixture(t)
  const gate = Promise.withResolvers()
  let calls = 0
  const collect = () => {
    calls++
    return gate.promise
  }
  const first = f.run({ collect })
  assert.equal(await f.run({ collect }), 'busy')
  assert.ok(existsSync(f.lock))
  gate.resolve(NEW)
  assert.equal(await first, 'ok')
  assert.equal(calls, 1)
})

test('C3 남의 잠금은 지우지 않음', async (t) => {
  const f = fixture(t)
  const collect = async () => {
    rmSync(f.lock, { recursive: true })
    mkdirSync(f.lock)
    return NEW
  }
  assert.equal(await f.run({ collect }), 'failed')
  assert.deepEqual(readdirSync(f.lock), [])
  assert.equal(f.read(), f.original)
  assert.equal(await f.run(), 'busy')
  assert.ok(existsSync(f.lock))
})

test('C3 빌드 중 잠금을 잃으면 교체하지 않음', async (t) => {
  const f = fixture(t)
  const build = () => {
    rmSync(f.lock, { recursive: true })
    mkdirSync(join(f.lock, 'site'), { recursive: true })
  }
  assert.equal(await f.run({ build }), 'failed')
  assert.deepEqual(readdirSync(f.lock), ['site'])
  assert.equal(f.read(), f.original)
  assert.equal(f.page(), 'before')
})

test('C3 SIGTERM 종료 시 자기 잠금 정리', { skip: process.platform === 'win32' }, (t) => {
  const f = fixture(t)
  const code = `
    import { refresh } from ${REFRESH_URL}
    await refresh({ key: 'x', root: ${JSON.stringify(f.root)}, build() {}, collect() {
      process.kill(process.pid, 'SIGTERM')
      return new Promise((r) => setTimeout(r, 5000))
    } })`
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], { timeout: 10_000 })
  assert.equal(child.status, 143)
  assert.ok(!existsSync(f.lock))
  assert.equal(f.read(), f.original)
})

for (const method of ['on', 'once']) {
  test(`C3 호출자의 process.${method} 핸들러가 있으면 갱신을 마침`, { skip: process.platform === 'win32' }, (t) => {
    const f = fixture(t)
    const code = `
      import { refresh } from ${REFRESH_URL}
      process.${method}('SIGTERM', () => console.log('signal'))
      const result = await refresh({
        key: '${KEY}', root: ${JSON.stringify(f.root)}, now: () => new Date(${NOW.getTime()}), build() {},
        async collect() {
          process.kill(process.pid, 'SIGTERM')
          await new Promise((r) => setTimeout(r, 200))
          return ${JSON.stringify(NEW)}
        },
      })
      console.log(result)`
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 10_000 })
    assert.equal(child.status, 0, child.stderr)
    assert.equal(child.stdout, 'signal\nok\n')
    f.clean()
  })
}

test('C3 schedule 간격과 진행 중 중단', async () => {
  const ac = new AbortController()
  const results = ['ok', 'pending', 'failed', 'busy', 'throw', 'ok']
  const waits = []
  let runs = 0
  await schedule({
    signal: ac.signal,
    run: async () => {
      const result = results[runs++]
      if (result === 'throw') throw new Error('x')
      if (runs === results.length) ac.abort()
      return result
    },
    wait: async (ms) => {
      waits.push(ms / HOUR)
    },
  })
  assert.equal(runs, 6)
  assert.deepEqual(waits, [6, 1, 1, 1, 1])
  await assert.rejects(schedule({ run() {}, interval: 13 * HOUR }), RangeError)
})

test('C3 실제 타이머 대기 중 중단', async () => {
  const ac = new AbortController()
  let runs = 0
  const done = schedule({
    signal: ac.signal,
    run: async () => {
      runs++
      return 'ok'
    },
  })
  setTimeout(() => ac.abort(), 20)
  await done
  assert.equal(runs, 1)
})

test('C4 빌드 실패는 원본을 보존하고 다음 실행에서 재시도', async (t) => {
  const f = fixture(t)
  const build = () => {
    throw new Error('boom')
  }
  assert.equal(await f.run({ build }), 'failed')
  assert.equal(f.read(), f.original)
  assert.equal(f.page(), 'before')
  assert.ok(!existsSync(f.lock))
  assert.equal(await f.run(), 'ok')
  assert.deepEqual(JSON.parse(f.read()).answers, NEW.answers)
})

const isSite = (from) => from.endsWith(join('.sync.lock', 'site'))
const faults = [
  ['JSON 교체 직전', 'renameSync', (from) => from.endsWith('candidate.json')],
  ['dist 보관', 'renameSync', (from, to) => to.endsWith('.previous.tmp')],
  ['site 설치', 'renameSync', isSite],
  ['교체 확정', 'rmSync', (path) => path.endsWith('.answers.previous.json')],
]
for (const [name, method, match] of faults) {
  test(`C4 ${name} 장애는 JSON과 화면을 함께 되돌림`, async (t) => {
    const f = fixture(t)
    const fault = breakFs(t, method, match)
    assert.equal(await f.run(), 'failed')
    fault.restore()
    assert.equal(fault.hits(), 1)
    assert.equal(f.builds.length, 1)
    assert.equal(f.read(), f.original)
    assert.equal(f.page(), 'before')
    f.clean()
    assert.equal(await f.run(), 'ok')
    assert.equal(f.page(), 'ok:new')
    assert.deepEqual(JSON.parse(f.read()).answers, NEW.answers)
  })
}

test('C4 최초 수집에서 site 설치 실패는 새 JSON도 남기지 않음', async (t) => {
  const f = fixture(t, null)
  const fault = breakFs(t, 'renameSync', isSite)
  assert.equal(await f.run(), 'failed')
  fault.restore()
  assert.equal(fault.hits(), 1)
  assert.ok(!existsSync(f.file))
  assert.equal(f.page(), 'before')
})

test('C4 실패 표시 화면의 설치 실패도 이전 화면을 보존', async (t) => {
  const f = fixture(t)
  const fault = breakFs(t, 'renameSync', isSite)
  assert.equal(await f.run({ key: '' }), 'failed')
  fault.restore()
  assert.equal(fault.hits(), 1)
  assert.equal(f.read(), f.original)
  assert.equal(f.page(), 'before')
  f.clean()
})

for (const installed of [false, true]) {
  test(`C4 시작할 때 중단된 교체를 복구 (새 화면 설치 ${installed ? '후' : '전'})`, async (t) => {
    const f = fixture(t)
    renameSync(f.dist, f.previous)
    writeFileSync(f.backup, f.original)
    writeFileSync(f.file, JSON.stringify(NEW))
    if (installed) {
      mkdirSync(f.dist)
      writeFileSync(join(f.dist, 'index.html'), 'unfinished')
    }
    const collect = async ({ previous }) => {
      assert.deepEqual(previous, OLD)
      return NEW
    }
    let built = 0
    const build = ({ input }) => {
      assert.equal(JSON.parse(readFileSync(input, 'utf8')).refresh.state, 'ok')
      assert.ok(!existsSync(join(dirname(input), 'site')))
      built++
      throw new Error('boom')
    }
    assert.equal(await f.run({ collect, build }), 'failed')
    assert.equal(built, 1)
    assert.equal(f.read(), f.original)
    assert.equal(f.page(), 'before')
    f.clean()
  })
}

test('C4 확정 뒤 남은 이전 화면은 새 화면을 덮지 않음', async (t) => {
  const f = fixture(t)
  mkdirSync(f.previous)
  writeFileSync(join(f.previous, 'index.html'), 'stale')
  const build = () => {
    throw new Error('boom')
  }
  assert.equal(await f.run({ build }), 'failed')
  assert.equal(f.page(), 'before')
  f.clean()
})

// n번째 이름 변경·삭제 직전에 강제 종료된 것처럼, 그 뒤의 모든 변경을 막는다.
function crashAt(t, n) {
  let ops = 0
  const mocks = ['renameSync', 'rmSync', 'writeFileSync'].map((method) => {
    const real = fs[method]
    return t.mock.method(fs, method, (...args) => {
      if (method !== 'writeFileSync') ops++
      if (ops >= n) throw new Error('crash')
      return real(...args)
    })
  })
  syncBuiltinESMExports()
  return {
    crashed: () => ops >= n,
    restore() {
      for (const m of mocks) m.mock.restore()
      syncBuiltinESMExports()
    },
  }
}

for (const hadFile of [true, false]) {
  for (const hadDist of [true, false]) {
    test(`C4 어느 단계에서 강제 종료돼도 쌍을 유지 (원장 ${hadFile}, 화면 ${hadDist})`, (t) => {
      const raw = hadFile ? JSON.stringify(OLD) : null
      const before = [raw, hadDist ? 'before' : null]
      const after = [JSON.stringify(NEW), 'after']
      const attempt = (f, n, work) => {
        const paths = pathsOf(f.root)
        const lock = acquire(paths.lock)
        const crash = crashAt(t, n)
        try {
          work(paths)
        } catch (error) {
          if (error.message !== 'crash') throw error
        } finally {
          lock.release()
          crash.restore()
        }
        rmSync(f.lock, { recursive: true, force: true }) // 사용자가 남은 잠금을 정리
        return crash.crashed()
      }
      const install = (paths) => {
        writeFileSync(paths.input, after[0])
        mkdirSync(paths.site)
        writeFileSync(join(paths.site, 'index.html'), after[1])
        commit(paths, raw)
      }
      const outcomes = new Set()
      let committing = true
      for (let n = 1; committing; n++) {
        let recovering = true
        for (let m = 1; recovering; m++) {
          const f = fixture(t, raw)
          if (!hadDist) rmSync(f.dist, { recursive: true })
          committing = attempt(f, n, install)
          const confirmed = !existsSync(f.backup) && existsSync(f.file) && f.read() === after[0]
          outcomes.add(confirmed)
          recovering = attempt(f, m, recover) // 복구도 중단
          attempt(f, Infinity, recover)
          const pair = [existsSync(f.file) ? f.read() : null, existsSync(f.dist) ? f.page() : null]
          assert.deepEqual(pair, confirmed ? after : before, `commit ${n}, recover ${m}`)
          assert.ok(!existsSync(f.backup))
          assert.ok(!existsSync(f.previous))
        }
      }
      assert.deepEqual([...outcomes], [false, true])
    })
  }
}

test('C4 손상된 교체 기록은 아무것도 바꾸지 않고 실패', async (t) => {
  for (const damaged of ['', '{"raw":', 'null', '{"raw":null}', '{"raw":"{","hadDist":false}']) {
    const f = fixture(t)
    mkdirSync(f.previous)
    writeFileSync(f.backup, damaged)
    assert.equal(await f.run(), 'failed')
    assert.equal(f.builds.length, 0)
    assert.equal(readFileSync(f.backup, 'utf8'), damaged)
    assert.equal(f.read(), f.original)
    assert.equal(f.page(), 'before')
    assert.ok(existsSync(f.previous))
  }
})

test('C4 복구 직후의 교체가 또 실패해도 이전 쌍으로 되돌림', async (t) => {
  const f = fixture(t)
  renameSync(f.dist, f.previous)
  mkdirSync(f.dist)
  writeFileSync(join(f.dist, 'index.html'), 'unfinished')
  writeFileSync(f.backup, JSON.stringify({ raw: f.original, hadDist: true }))
  writeFileSync(f.file, JSON.stringify(NEW))
  const fault = breakFs(t, 'rmSync', (path) => path.endsWith('.answers.previous.json'))
  assert.equal(await f.run(), 'failed')
  fault.restore()
  assert.equal(fault.hits(), 1)
  assert.equal(f.read(), f.original)
  assert.equal(f.page(), 'before')
  f.clean()
})

async function serve(t, root, hook = '') {
  const copy = join(root, 'src', 'serve.mjs')
  mkdirSync(dirname(copy))
  copyFileSync(new URL('../src/serve.mjs', import.meta.url), copy)
  const code = `${hook}\nawait import(${JSON.stringify(pathToFileURL(copy).href)})`
  const child = spawn(process.execPath, ['--input-type=module', '-e', code], {
    env: { PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => child.kill())
  const [line] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(10_000) })
  return async (path) => {
    const res = await fetch(String(line).trim() + path)
    return [res.status, await res.text()]
  }
}

test('serve는 dist가 없는 동안만 이전 화면을 제공', async (t) => {
  const f = fixture(t)
  mkdirSync(join(f.dist, 'camping'))
  writeFileSync(join(f.dist, 'camping', 'index.html'), 'old camping')
  renameSync(f.dist, f.previous)
  const get = await serve(t, f.root)
  assert.deepEqual(await get('/'), [200, 'before'])
  assert.deepEqual(await get('/camping/'), [200, 'old camping'])
  mkdirSync(f.dist)
  writeFileSync(join(f.dist, 'index.html'), 'after')
  assert.deepEqual(await get('/'), [200, 'after'])
  assert.equal((await get('/camping/'))[0], 404)
})

test('serve가 이전 화면을 읽는 사이 설치되면 새 화면을 제공', async (t) => {
  const f = fixture(t)
  renameSync(f.dist, f.previous)
  const site = join(f.root, 'site')
  mkdirSync(site)
  writeFileSync(join(site, 'index.html'), 'after')
  const get = await serve(t, f.root, `
    import { renameSync } from 'node:fs'
    import fsp from 'node:fs/promises'
    import { syncBuiltinESMExports } from 'node:module'
    const real = fsp.readFile
    fsp.readFile = async (path, ...args) => {
      const data = await real(path, ...args)
      if (String(path).includes('.previous.tmp')) renameSync(${JSON.stringify(site)}, ${JSON.stringify(f.dist)})
      return data
    }
    syncBuiltinESMExports()`)
  assert.deepEqual(await get('/'), [200, 'after'])
})

test('C4 build.mjs는 겹친 실행과 임의 인자를 거절', (t) => {
  const f = fixture(t)
  const run = (...args) => spawnSync(process.execPath, [BUILD, ...args], { cwd: f.root, encoding: 'utf8', timeout: 10_000 })
  mkdirSync(f.lock)
  writeFileSync(join(f.lock, 'candidate.json'), f.original)
  const busy = run()
  assert.equal(busy.status, 1)
  assert.match(busy.stderr, /갱신 중에는/)
  for (const args of [['--other'], ['--from-sync'], ['--from-sync', f.file], ['--from-sync', join(f.lock, 'candidate.json'), 'x']]) {
    const child = run(...args)
    assert.equal(child.status, 1)
    assert.match(child.stderr, /인자는 --from-sync/)
  }
  assert.deepEqual(readdirSync(f.lock), ['candidate.json'])
  assert.equal(f.read(), f.original)
  assert.equal(f.page(), 'before')
})
