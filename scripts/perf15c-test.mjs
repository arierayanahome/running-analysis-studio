/**
 * Uji kecepatan pindah menu (Pixel 7, CPU diperlambat 2×, data SINTETIS: 3 GPX contoh digandakan jadi 400 lari, 300 berekaman GPS, 2 tahun check-in).
 * Dulu header dipasang ulang tiap pindah menu dan menghitung ulang ringkasan widget dari semua rekaman → layar macet ±1 dtk per tap.
 * 15D: saat dibuka, cek tanggal lari tidak lagi membaca tiap lari satu per satu sambil mengunci tabel.
 * Cek: setelah putaran pertama, pindah menu tidak memicu long task besar; Lari & Progres tidak menganalisis ulang semua rekaman.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/perf15c-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const REPO = resolve('.')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const OUT = resolve(process.argv[2] ?? 'test-results/perf15c'); mkdirSync(OUT, { recursive: true })
const N = 400, NS = 300, CPU = 2
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const shifted = (name, days) => {
  const src = readFileSync(`${REPO}/tests/fixtures/gpx/${name}.gpx`, 'utf8')
  const out = src.replace(/<time>([^<]+)<\/time>/g, (_, t) => `<time>${new Date(Date.parse(t) + days * 86400000).toISOString().replace('.000', '')}</time>`)
  const p = `${OUT}/${name}.gpx`; writeFileSync(p, out); return p
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
const errors = []; page.on('pageerror', (e) => errors.push(String(e)))
await page.addInitScript(() => {
  // 15D: hitung baca satu-per-satu ke tabel lari (dulu cek tanggal saat dibuka membaca tiap lari sendiri-sendiri sambil mengunci tabel)
  window.__gets = 0
  const og = IDBObjectStore.prototype.get
  IDBObjectStore.prototype.get = function (...x) { if (this.name === 'activities') window.__gets++; return og.apply(this, x) }
  window.__lt = []
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push({ s: e.startTime, d: e.duration }))).observe({ type: 'longtask', buffered: true })
})
await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').waitFor({ state: 'attached' })
const lag = (Date.now() - Date.parse(readFileSync(`${REPO}/tests/fixtures/gpx/zepp-easy-run.gpx`, 'utf8').match(/<time>([^<]+)/)[1])) / 86400000 | 0
await page.getByTestId('activity-input').setInputFiles(['zepp-easy-run', 'zepp-long-run', 'zepp-fartlek'].map((n) => shifted(n, lag - 1)))
await page.waitForTimeout(4000)
const seeded = await page.evaluate(({ N, NS }) => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'activityStreams', 'checkins'], 'readwrite')
    const A = tx.objectStore('activities'), S = tx.objectStore('activityStreams')
    A.getAll().onsuccess = (ea) => S.getAll().onsuccess = (es) => {
      const acts = ea.target.result, streams = es.target.result
      const byId = new Map(streams.map((s) => [s.activityId, s]))
      const now = Date.now()
      for (let i = 0; i < N; i++) {
        const src = acts[i % acts.length], st = now - (i + 1) * 1.8 * 86400000
        const id = `perf${i}`
        A.put({ ...src, id, dedupeKey: `perf:${i}`, startTime: st, date: new Date(st + 7 * 3600000).toISOString().slice(0, 10) })
        const s = byId.get(src.id)
        if (s && i < NS) S.put({ ...s, activityId: id, startTime: st })
      }
      for (let i = 0; i < 730; i++) { const d = new Date(now - i * 86400000 + 7 * 3600000).toISOString().slice(0, 10); tx.objectStore('checkins').put({ id: `checkin-${d}`, date: d, sleepHours: 7, sleepQuality: 3, fatigue: 2, soreness: 2, pain: [], notes: '', rhr: 55 + (i % 7), hrv: 40 + (i % 9), createdAt: 1, updatedAt: 1 }) }
      tx.oncomplete = () => { db.close(); res({ acts: acts.length, streams: streams.length, pts: streams[0]?.t.length }) }
    }
  }
}), { N, NS })
check('data sintetis besar tersimpan (3 GPX contoh → 400 lari)', seeded.acts === 3 && seeded.pts > 500, JSON.stringify(seeded))
const cdp = await context.newCDPSession(page)
await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
const settle = async (label, go) => {
  await page.evaluate(() => (window.__lt = []))
  const t0 = Date.now(); await go()
  // tunggu sampai 1,5 dtk tanpa long task (maks 60 dtk)
  let last = Date.now()
  for (;;) {
    await page.waitForTimeout(250)
    const n = await page.evaluate(() => window.__lt.length)
    if (n !== settle.n) { settle.n = n; last = Date.now() }
    if (Date.now() - last > 1500 || Date.now() - t0 > 60000) break
  }
  const lt = await page.evaluate(() => window.__lt.map((x) => x.d))
  const heap = await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null)
  const row = { label, ms: Date.now() - t0 - 1500, max: Math.round(Math.max(0, ...lt)), total: Math.round(lt.reduce((a, b) => a + b, 0)), n: lt.length, heapMB: heap }
  return row
}
settle.n = -1
const rows = []
rows.push(await settle('cold:beranda', () => page.goto(`${BASE}/`)))
const coldGets = await page.evaluate(() => window.__gets)
for (const round of [1, 2]) for (const h of ['runs', 'runs/progress', 'training', 'analysis', 'settings', 'health', 'coach', 'dashboard']) rows.push(await settle(`${round}:${h}`, () => page.evaluate((h) => (location.hash = '#' + h), h)))
writeFileSync(`${OUT}/rows.json`, JSON.stringify(rows, null, 1))
const r2 = (h) => rows.find((r) => r.label === `2:${h}`)
const light = ['training', 'analysis', 'settings', 'health', 'coach']
check('putaran 2: pindah ke Latihan/Video/Setelan/Kesehatan/Tanya AI tanpa macet (long task < 250 ms)', light.every((h) => r2(h).max < 250), light.map((h) => `${h} ${r2(h).max}`).join(', '))
check('putaran 2: Lari & Lari › Progres tidak menganalisis ulang (long task < 400 ms)', ['runs', 'runs/progress'].every((h) => r2(h).max < 400), ['runs', 'runs/progress'].map((h) => `${h} ${r2(h).max}`).join(', '))
check('putaran 2: balik ke Beranda < 400 ms', r2('dashboard').max < 400, String(r2('dashboard').max))
check('buka aplikasi: tidak membaca lari satu per satu (< 20 baca)', coldGets < 20, String(coldGets))
check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
