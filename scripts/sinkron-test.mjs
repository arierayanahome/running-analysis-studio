/**
 * Uji end-to-end audit relasi nilai (0.11.4): saran harian yang dipakai (istirahat hari ini, long run dipendekkan)
 * → km rencana minggu ini di Beranda Ringkas sama dengan kolom "Rencana" di Jadwal. Pixel 7, data sintetis.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/sinkron-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/sinkron'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const errors = []
const browser = await chromium.launch()
const c = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
const p = await c.newPage()
await p.clock.setFixedTime(new Date('2026-12-28T07:00:00+07:00'))
p.on('pageerror', (e) => errors.push(String(e)))
p.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
await p.goto(`${BASE}/`)
await p.waitForTimeout(1200)
await p.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'trainingPlans', 'planWorkouts'], 'readwrite')
    for (let i = 3; i <= 40; i += 3) {
      const date = new Date(Date.UTC(2026, 11, 27 - i)).toISOString().slice(0, 10)
      tx.objectStore('activities').put({ id: `r${i}`, source: 'strava', dedupeKey: `r${i}`, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: 6, movingSec: 2640, elapsedSec: 2700, elevationGainM: 5, avgHr: 140, maxHr: 152, importedAt: 1, reviewedAt: 1 })
    }
    const W = (id, date, kind, title, km, key, extra = {}) => tx.objectStore('planWorkouts').put({ id, planId: 'PLAN-0001', date, week: '2026-12-28', phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: [450, 430], effort: 'Santai — masih bisa ngobrol kalimat penuh', description: '', key, strengthTemplateId: null, status: 'planned', ...extra })
    W('c1', '2026-12-28', 'easy', 'Easy run', 6, false, { adjustment: { decision: 'applied', to: 'rest', km: null, reason: 'Lelah 4/5', at: 1 } })
    W('c2', '2026-12-31', 'quality', 'Tempo', 8, true)
    W('c3', '2027-01-02', 'long', 'Long run', 16, true, { adjustment: { decision: 'applied', to: 'shorten', km: 10, reason: 'Nyeri ringan', at: 1 } })
    tx.objectStore('trainingPlans').put({ id: 'PLAN-0001', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-28', races: [{ id: 'race1', name: 'Lomba 10K', date: '2027-03-07', distanceKm: 10, targetSec: 3000, goal: 'pb' }], settings: { runDays: [1, 4, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await p.reload()
const tile = p.locator('[data-ringkas-tile="km"] [data-ringkas-value]')
await tile.waitFor({ timeout: 20000 })
await p.waitForTimeout(800)
const km = (await tile.textContent()).replace(/\s+/g, ' ').trim()
check('Beranda Ringkas: rencana minggu ini 18 km (istirahat & dipendekkan ikut)', /\/ 18$/.test(km), km)
const ss = (await p.locator('[data-ringkas-tile="sessions"] [data-ringkas-value]').textContent()).replace(/\s+/g, ' ').trim()
check('Beranda Ringkas: sesi yang diistirahatkan tidak dihitung', /\/ 2$/.test(ss), ss)
await p.locator('[data-ringkas-tile="km"]').screenshot({ path: `${outDir}/a-ringkas.png` }).catch(() => {})
await p.goto(`${BASE}/#training/plan`)
const vol = p.locator('[data-week-volume]')
await vol.waitFor({ timeout: 20000 })
const v = (await vol.textContent()).replace(/\s+/g, ' ')
check('Jadwal: Rencana 18 km — sama dengan Beranda', /Rencana 18 km/.test(v), v)
check('tanpa error halaman', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`)
process.exit(results.every(Boolean) ? 0 : 1)
