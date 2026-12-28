/**
 * Uji end-to-end 0.11.16 — hasil olahan GPX disimpan di HP (rt40-derived-cache).
 * Data lari & rekaman SINTETIS diisi langsung ke IndexedDB. Membandingkan buka pertama (menghitung) dengan
 * buka berikutnya (memakai cache): angka di layar harus sama persis, dan HP lebih cepat selesai.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/gpxcache-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/gpxcache'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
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

// 300 lari, 150 dengan rekaman GPX sintetis (1 titik/dtk, HR & cadence)
await page.evaluate(async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => res(r.result) })
  const end = Date.parse('2026-12-23T06:00:00+07:00')
  const acts = []
  const streams = []
  for (let i = 0; i < 300; i++) {
    const st = end - i * 1.5 * 86400e3
    const date = new Date(st + 7 * 3600e3).toISOString().slice(0, 10)
    const km = 5 + (i % 7) * 2
    const sec = km * (360 + (i % 5) * 20)
    acts.push({ id: `a${i}`, source: 'gpx', dedupeKey: `a${i}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime: st, date, distanceKm: km, movingSec: sec, elapsedSec: sec + 30, elevationGainM: 20, avgHr: 145 + (i % 10), maxHr: 172, avgCadence: 172, importedAt: 1 })
    if (i < 150) {
      const t = [], d = [], mv = [], hr = [], cad = [], ele = []
      for (let k = 0; k < sec; k++) {
        // pace bervariasi per km agar split, segmen tercepat & jenis lari punya bahan
        const v = (km * 1000) / sec * (1 + 0.08 * Math.sin(k / 240 + i))
        d.push(k ? d[k - 1] + v : 0); t.push(k); mv.push(true); hr.push(135 + Math.round(20 * k / sec) + (k % 7)); cad.push(168 + (k % 6)); ele.push(10 + (k % 90) / 10)
      }
      streams.push({ activityId: `a${i}`, version: 1, source: 'gpx', fileName: `a${i}.gpx`, startTime: st, t, d, moving: mv, ele, hr, cad, quality: { points: sec, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
  }
  for (const [name, rows] of [['activities', acts], ['activityStreams', streams]])
    for (let i = 0; i < rows.length; i += 50) await new Promise((res) => { const tx = db.transaction(name, 'readwrite'); for (const r of rows.slice(i, i + 50)) tx.objectStore(name).put(r); tx.oncomplete = res })
  db.close()
})

const cacheCount = () =>
  page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('rt40-derived-cache')
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => {
      const q = r.result.transaction('kv').objectStore('kv').getAllKeys()
      q.onsuccess = () => {
        const c = {}
        for (const k of q.result) { const t = String(k).split('|')[1].split(':')[0]; c[t] = (c[t] ?? 0) + 1 }
        r.result.close()
        res(c)
      }
    }
  }))
const cdp = await context.newCDPSession(page)
/** buka ulang halaman, tunggu tenang; kembalikan teks Beranda, Progres & total long task (CPU 4×) */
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
  return { lt, home, prog }
}

const cold = await visit()
await page.goto(`${BASE}/#settings`)
await page.waitForTimeout(2500) // tulis bertahap (1,5 dtk)
const c1 = await cacheCount()
check('buka pertama: hasil analisis, jenis lari & zona HR tersimpan', (c1.analyze ?? 0) > 0 && c1.classify >= 150 && c1.zones >= 150, JSON.stringify(c1))
await visit() // buka kedua: melengkapi entri yang belum sempat ditulis
const warm = await visit()
const c2 = await cacheCount()
check('buka berikutnya tidak menambah entri (semua dari cache)', JSON.stringify(c2) === JSON.stringify(await (async () => { await page.waitForTimeout(2000); return cacheCount() })()), JSON.stringify(c2))
check('Beranda: teks & angka sama persis dengan hasil hitung ulang', warm.home === cold.home, `${cold.home.length} karakter`)
check('Progres: teks & angka sama persis dengan hasil hitung ulang', warm.prog === cold.prog, `${cold.prog.length} karakter`)
check('HP lebih cepat selesai saat memakai cache (CPU 4×)', warm.lt < cold.lt * 0.8, `${cold.lt} ms → ${warm.lt} ms`)
await page.screenshot({ path: `${outDir}/beranda-cache.png` })

// Hapus semua data → cache ikut hilang
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {})
await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true)))
await page.getByRole('button', { name: 'Hapus semua data lokal' }).click()
await page.locator('#confirm-clear').fill('HAPUS')
await page.getByRole('button', { name: 'Hapus semua', exact: true }).click()
await page.getByText('Semua data lokal dihapus').waitFor()
await page.waitForTimeout(500)
const c3 = await cacheCount()
check('"Hapus semua data lokal" juga menghapus cache hasil olahan GPX', Object.keys(c3).length === 0, JSON.stringify(c3))
check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
