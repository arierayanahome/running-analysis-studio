/**
 * Uji end-to-end 15N — relasi nilai antar halaman: pace ambang di Ringkasan progres ikut sumber LTHR (jam vs app),
 * delta pace ambang dari riwayat angka jam. Pixel 7, data sintetis. Tanpa data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/audit15n-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/audit15n'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const errors = []
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-27T09:00:00+07:00'))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

const seed = (ltSource) => page.evaluate((ltSource) => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'activityStreams', 'settings'], 'readwrite')
    let n = 0
    const run = (date, km, pace, hrBase) => {
      n++; const id = `n${n}`; const [y, m, d] = date.split('-').map(Number)
      const start = Date.UTC(y, m - 1, d, -1); const sec = Math.round(km * pace)
      tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: `n${n}`, name: 'Lari', sport: 'run', sportRaw: 'running', startTime: start, date, distanceKm: km, movingSec: sec, elapsedSec: sec + 30, elevationGainM: 0, avgHr: hrBase + 4, maxHr: hrBase + 14, importedAt: 1 })
      const t = [], dd = [], hr = []
      for (let s = 0; s <= sec; s += 5) { t.push(s); dd.push((s / sec) * km * 1000); hr.push(Math.round(hrBase - 20 + 20 * Math.min(1, s / 600) + (s / sec) * 8)) }
      tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: 'x.gpx', startTime: start, t, d: dd, moving: t.map(() => true), ele: null, hr, cad: null, quality: { points: t.length, medianSampleSec: 5, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
    for (let w = 0; w < 10; w++) {
      const day = (k) => new Date(Date.UTC(2026, 9, 20) + (w * 7 + k) * 86400000).toISOString().slice(0, 10)
      run(day(0), 8, 375, 140); run(day(2), 8, 312 - w, 166); run(day(4), 14, 390, 142)
    }
    run('2026-12-13', 5, 288, 176)
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: null, lthr: null, lthrFrom: null, zeppVo2: 45, zeppLt: { hr: 168, paceSec: 312, date: '2026-12-02' }, ltSource, zonesManual: null,
      watchLog: [{ id: 'a', date: '2026-10-25', vo2: 44, ltHr: 166, ltPace: 325 }, { id: 'b', date: '2026-12-02', vo2: 45, ltHr: 168, ltPace: 312 }] } })
    tx.oncomplete = () => { db.close(); res() }
  }
}), ltSource)

await page.goto(`${BASE}/`)
await page.waitForTimeout(1500)
await seed('zepp')
await page.goto(`${BASE}/#runs/progress`)
await page.reload()
const tile = page.locator('[data-key-number="lt"]')
await tile.waitFor({ timeout: 20000 })
await page.waitForFunction(() => /\d:\d\d/.test(document.querySelector('[data-key-number="lt"]')?.textContent ?? ''), null, { timeout: 15000 })
let t = (await tile.innerText()).replace(/\s+/g, ' ')
check('LTHR dari jam → pace ambang dari jam (5:12)', /5:12 \/km/.test(t) && /dari jam/.test(t) && /LTHR 168/.test(t), t)
check('delta pace ambang dari riwayat jam (5:25 akhir Nov → 5:12: −13 dtk/km)', /−13 dtk\/km vs bulan lalu/.test(t), t)
await tile.screenshot({ path: `${outDir}/tile-jam.png` })

await seed('app')
await page.reload()
await tile.waitFor({ timeout: 20000 })
await page.waitForFunction(() => /dari pace lari/.test(document.querySelector('[data-key-number="lt"]')?.textContent ?? ''), null, { timeout: 15000 }).catch(() => {})
t = (await tile.innerText()).replace(/\s+/g, ' ')
check('LTHR dari app → pace ambang dari pace lari (bukan 5:12)', /dari pace lari/.test(t) && !/5:12/.test(t), t)

check('tanpa error halaman', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`)
process.exit(results.every(Boolean) ? 0 : 1)
