/**
 * Uji end-to-end 0.11.20 — hasil olahan GPX tetap tersimpan setelah update aplikasi.
 * Membuat 3 build dari salinan kode (di folder sementara) dan menyajikannya bergantian dari ALAMAT YANG SAMA
 * (server statis kecil di skrip ini), sehingga IndexedDB terbawa seperti di HP:
 *   A = kode sekarang;
 *   B = "update biasa": versi aplikasi lain + perubahan kode di luar pengolah GPX → cache harus tetap dipakai;
 *   C = rumus pengolah berubah (src/modules/streams/analyze.ts) → cache harus dihitung ulang & entri lama dibuang.
 * Data lari & rekaman SINTETIS. Tidak memakai/mengubah dist/ maupun server port 4173.
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/derivedkeep-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const outDir = process.argv[2] ?? 'test-results/derivedkeep'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

// ---------- 3 build dari salinan kode ----------
const repo = resolve(import.meta.dirname, '..')
const work = mkdtempSync(join(tmpdir(), 'rt40-keep-'))
const src = join(work, 'kode')
mkdirSync(src)
for (const f of ['src', 'public', 'scripts', 'index.html', 'vite.config.ts', 'package.json', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json', 'tsconfig.test.json'])
  if (existsSync(join(repo, f))) cpSync(join(repo, f), join(src, f), { recursive: true, filter: (p) => !/scripts[\\/].+-test\.mjs$/.test(p) })
symlinkSync(join(repo, 'node_modules'), join(src, 'node_modules'))
const build = (name) => {
  execFileSync(process.execPath, [join(repo, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', join(work, name), '--emptyOutDir'], { cwd: src, stdio: 'ignore', env: { ...process.env, COMMIT_REF: name.padEnd(7, '0') } })
  return join(work, name)
}
const version = JSON.parse(readFileSync(join(src, 'package.json'), 'utf8')).version
const dirA = build('a')
const pkg = JSON.parse(readFileSync(join(src, 'package.json'), 'utf8'))
writeFileSync(join(src, 'package.json'), JSON.stringify({ ...pkg, version: '9.9.9' }))
appendFileSync(join(src, 'src/components/ui/scrollLock.ts'), '\n// perubahan di luar pengolah GPX (uji)\n')
const dirB = build('b')
appendFileSync(join(src, 'src/modules/streams/analyze.ts'), '\n// rumus "berubah" (uji)\n')
const dirC = build('c')

// ---------- server statis: satu alamat, isi bisa diganti ----------
let root = dirA
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.woff2': 'font/woff2' }
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let f = join(root, p === '/' ? 'index.html' : p)
  if (!f.startsWith(root) || !existsSync(f)) f = join(root, 'index.html')
  try {
    const body = readFileSync(f)
    res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
    res.end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', serviceWorkers: 'block' })
await context.addInitScript(() => {
  try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ }
  window.__lt = 0
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt += e.duration }).observe({ type: 'longtask', buffered: true })
})
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-24T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()

// 200 lari, 100 dengan rekaman GPX sintetis
await page.evaluate(async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => res(r.result) })
  const end = Date.parse('2026-12-23T06:00:00+07:00')
  const acts = [], streams = []
  for (let i = 0; i < 200; i++) {
    const st = end - i * 1.5 * 86400e3, date = new Date(st + 7 * 3600e3).toISOString().slice(0, 10)
    const km = 5 + (i % 7) * 2, sec = km * (360 + (i % 5) * 20)
    acts.push({ id: `a${i}`, source: 'gpx', dedupeKey: `a${i}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime: st, date, distanceKm: km, movingSec: sec, elapsedSec: sec + 30, elevationGainM: 20, avgHr: 145 + (i % 10), maxHr: 172, avgCadence: 172, importedAt: 1 })
    if (i < 100) {
      const t = [], d = [], mv = [], hr = [], cad = [], ele = []
      for (let k = 0; k < sec; k++) {
        const v = ((km * 1000) / sec) * (1 + 0.08 * Math.sin(k / 240 + i))
        d.push(k ? d[k - 1] + v : 0); t.push(k); mv.push(true); hr.push(135 + Math.round((20 * k) / sec) + (k % 7)); cad.push(168 + (k % 6)); ele.push(10 + (k % 90) / 10)
      }
      streams.push({ activityId: `a${i}`, version: 1, source: 'gpx', fileName: `a${i}.gpx`, startTime: st, t, d, moving: mv, ele, hr, cad, quality: { points: sec, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
  }
  for (const [name, rows] of [['activities', acts], ['activityStreams', streams]])
    for (let i = 0; i < rows.length; i += 50) await new Promise((res) => { const tx = db.transaction(name, 'readwrite'); for (const r of rows.slice(i, i + 50)) tx.objectStore(name).put(r); tx.oncomplete = res })
  db.close()
})

const cacheKeys = () =>
  page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('rt40-derived-cache')
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => {
      const q = r.result.transaction('kv').objectStore('kv').getAllKeys()
      q.onsuccess = () => (r.result.close(), res(q.result.map(String).sort()))
    }
  }))
const count = (keys) => {
  const c = {}
  for (const k of keys) { const t = k.split('|')[1].split(':')[0]; c[t] = (c[t] ?? 0) + 1 }
  return c
}
const cdp = await context.newCDPSession(page)
/** buka ulang Beranda & Progres; long task Beranda (CPU 4×); lalu tunggu cache selesai ditulis */
const visit = async () => {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.goto(`${BASE}/#dashboard`)
  await page.reload()
  await page.locator('[data-home-readiness]').waitFor()
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(4000)
  const lt = await page.evaluate(() => Math.round(window.__lt))
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
  const home = await page.locator('main').innerText()
  await page.goto(`${BASE}/#runs/progress`)
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(2500)
  const prog = await page.locator('main').innerText()
  await page.goto(`${BASE}/#settings`)
  await page.waitForTimeout(2500) // tulis bertahap (1,5 dtk)
  const ver = (await page.locator('main').innerText()).match(/v\d+\.\d+\.\d+/)?.[0] ?? '?'
  return { lt, home, prog, ver }
}

// A: buka pertama (menghitung), lalu buka lagi sampai cache lengkap
const a0 = await visit()
await visit()
const a = await visit()
const keysA = await cacheKeys()
check(`build A (v${version}): cache terisi — analisis, jenis lari & zona HR`, a.ver === `v${version}` && (count(keysA).analyze ?? 0) > 0 && count(keysA).classify >= 100 && count(keysA).zones >= 100, `${a.ver} ${JSON.stringify(count(keysA))}`)

// B: update biasa
root = dirB
const b = await visit()
const keysB = await cacheKeys()
check('build B terpasang (versi aplikasi berubah)', b.ver === 'v9.9.9', b.ver)
check('B: semua entri cache tetap sama persis (tidak ada yang dihitung ulang/dibuang)', JSON.stringify(keysB) === JSON.stringify(keysA), `${keysA.length} → ${keysB.length} entri`)
check('B: Beranda & Progres sama persis dengan A', b.home === a.home && b.prog === a.prog)
check('B: buka pertama setelah update cepat seperti buka biasa, jauh di bawah hitung ulang (CPU 4×)', b.lt < a0.lt * 0.6, `hitung ulang ${a0.lt} ms · A cache ${a.lt} ms · B ${b.lt} ms`)

// C: rumus berubah
root = dirC
const c = await visit()
const keysC = await cacheKeys()
const old = new Set(keysA)
const fp = (keys, name) => [...new Set(keys.filter((k) => k.split('|')[1].startsWith(`${name}:`)).map((k) => k.split('|')[0]))]
check('C: entri lama dibuang, semua entri baru (sidik jari analisis, jenis lari & zona HR berubah)', keysC.length > 0 && keysC.every((k) => !old.has(k)) && ['analyze', 'classify', 'zones'].every((n) => fp(keysC, n).length === 1 && fp(keysC, n)[0] !== fp(keysA, n)[0]), JSON.stringify(count(keysC)))
check('C: hasil dihitung ulang (long task kembali seperti buka pertama)', c.lt > a.lt * 1.5, `${c.lt} ms`)
check('C: Beranda & Progres tetap sama (perubahan "rumus" hanya komentar)', c.home === a.home && c.prog === a.prog)
check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await page.screenshot({ path: `${outDir}/setelan-c.png` })

await browser.close()
server.close()
rmSync(work, { recursive: true, force: true })
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
