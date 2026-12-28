/**
 * Uji end-to-end 15P tahap 1 — fondasi penyesuaian adaptif:
 * A) HRV turun & RHR naik (Kesiapan pagi "tidak biasa") → Latihan hari ini menyarankan interval jadi easy; Pakai saran tersimpan.
 * B) Penilaian minggu dihitung tanpa membuka Jadwal (cukup buka Beranda); tahap 2: usulan baru diterapkan setelah Pakai, dan bisa dikembalikan.
 * Pixel 7, data sintetis. Tanpa data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/fondasi15p-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/fondasi15p'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const errors = []
const browser = await chromium.launch()

async function page0() {
  const c = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
  await c.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } })
  const p = await c.newPage()
  await p.clock.setFixedTime(new Date('2026-12-30T07:00:00+07:00'))
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
  await p.goto(`${BASE}/`)
  await p.waitForTimeout(1200)
  return p
}
const seed = (p, scen) => p.evaluate((scen) => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'checkins', 'trainingPlans', 'planWorkouts'], 'readwrite')
    const day = (i) => new Date(Date.UTC(2026, 11, 30 - i)).toISOString().slice(0, 10)
    let n = 0
    const run = (date, km) => { n++; tx.objectStore('activities').put({ id: `r${n}`, source: 'strava', dedupeKey: `r${n}`, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: km, movingSec: km * 420, elapsedSec: km * 430, elevationGainM: 5, avgHr: 145, maxHr: 165, importedAt: 1, reviewedAt: 1 }) }
    const settings = { runDays: [1, 3, 4, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }
    const W = (id, date, week, kind, title, km, key) => tx.objectStore('planWorkouts').put({ id, planId: 'PLAN-0001', date, week, phase: 'build', kind, title, distanceKm: km, durationMin: null, paceSec: kind === 'quality' ? [280, 270] : [430, 410], effort: '', description: '', key, strengthTemplateId: null, status: 'planned' })
    if (scen === 'A') {
      for (let i = 3; i <= 41; i += 2) run(day(i), 6)
      for (let i = 0; i < 9; i++) tx.objectStore('checkins').put({ id: `checkin-${day(i)}`, date: day(i), sleepHours: 7.2, sleepQuality: 4, fatigue: 2, soreness: 2, pain: [], notes: '', rhr: i === 0 ? 58 : 51, hrv: i === 0 ? 38 : 50, zeppFatigue: null, zeppFitness: null, createdAt: 1, updatedAt: 1 })
      W('a1', '2026-12-28', '2026-12-28', 'easy', 'Easy run', 6, false); W('a2', '2026-12-30', '2026-12-28', 'quality', 'Interval', 8, true); W('a3', '2027-01-02', '2026-12-28', 'long', 'Long run', 14, true)
    } else {
      for (let i = 10; i <= 40; i += 2) run(day(i), 6)
      run('2026-12-22', 5) // minggu lalu cuma 5 dari 30 km
      W('p1', '2026-12-22', '2026-12-21', 'easy', 'Easy run', 8, false); W('p2', '2026-12-24', '2026-12-21', 'quality', 'Tempo', 8, true); W('p3', '2026-12-26', '2026-12-21', 'long', 'Long run', 14, true)
      W('c1', '2026-12-30', '2026-12-28', 'easy', 'Easy run', 9, false); W('c2', '2026-12-31', '2026-12-28', 'quality', 'Tempo', 9, true); W('c3', '2027-01-02', '2026-12-28', 'long', 'Long run', 16, true)
    }
    tx.objectStore('trainingPlans').put({ id: 'PLAN-0001', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'race1', name: 'Lomba 10K', date: '2027-03-07', distanceKm: 10, targetSec: 3000, goal: 'pb' }], settings, start: { weeklyKm: 25, longestKm: 12, runsPerWeek: 4, ref: null, source: 'manual' }, evaluatedWeeks: scen === 'A' ? ['2026-12-28'] : [], holds: [] })
    tx.oncomplete = () => { db.close(); res() }
  }
}), scen)
const readPlan = (p) => p.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['trainingPlans', 'planWorkouts'])
    const out = {}
    tx.objectStore('trainingPlans').get('PLAN-0001').onsuccess = (e) => { out.plan = e.target.result }
    tx.objectStore('planWorkouts').getAll().onsuccess = (e) => { out.ws = e.target.result }
    tx.oncomplete = () => { r.result.close(); res(out) }
  }
}))

// ---------- A ----------
let p = await page0()
await seed(p, 'A')
await p.reload()
const box = p.locator('[data-adjust-suggestion]')
await box.waitFor({ timeout: 20000 }).catch(async (e) => { await p.screenshot({ path: `${outDir}/dbg.png` }); throw e })
const t = (await box.innerText()).replace(/\s+/g, ' ')
check('HRV & RHR tidak biasa → saran di Latihan hari ini', /Saran dari kesiapan pagi & beban/.test(t) && /HRV 38 ms/.test(t) && /RHR 58 bpm/.test(t), t)
check('interval → easy run pendek', (await box.getAttribute('data-adjust-suggestion')) === 'easy' && /Easy run · 5 km/.test(t), t)
await p.locator('[data-today-card]').first().screenshot({ path: `${outDir}/a-saran.png` }).catch(() => p.screenshot({ path: `${outDir}/a-saran.png` }))
await p.locator('[data-adjust-apply]').click()
await p.locator('[data-adjust-decision="applied"]').waitFor({ timeout: 10000 })
const a = await readPlan(p)
check('Pakai saran tersimpan di sesi', a.ws.find((w) => w.id === 'a2')?.adjustment?.decision === 'applied')
await p.context().close()

// ---------- B ----------
p = await page0()
await seed(p, 'B')
await p.reload()
await p.waitForTimeout(3000)
let b = await readPlan(p)
const hold = b.plan.holds[0]
// 15P tahap 2: penahanan lama digantikan keputusan mingguan — kepatuhan rendah → Tahan, tapi menunggu "Pakai"
check('minggu dinilai hanya dengan membuka Beranda', !!hold && b.plan.evaluatedWeeks.includes('2026-12-28') && hold.verdict === 'hold' && /tercatat 17%/.test(hold.reason), JSON.stringify({ v: hold?.verdict, r: hold?.reason }))
check('usulan belum mengubah jadwal', b.ws.find((w) => w.id === 'c3').distanceKm === 16 && hold.status === 'pending')
await p.goto(`${BASE}/#training/plan`)
const card = p.locator('[data-verdict="hold"]')
await card.waitFor({ timeout: 20000 })
await card.screenshot({ path: `${outDir}/b-hold.png` })
await card.locator('[data-verdict-apply]').click()
await p.locator('[data-verdict-status="applied"]').waitFor({ timeout: 10000 })
b = await readPlan(p)
check('Pakai → long run minggu ini ikut dikecilkan, jarak asli disimpan', b.ws.find((w) => w.id === 'c3').distanceKm < 16 && b.plan.holds[0].orig?.length >= 2, String(b.ws.find((w) => w.id === 'c3').distanceKm))
await p.locator('[data-verdict-undo]').click()
await p.locator('[data-verdict-status="kept"]').waitFor({ timeout: 10000 })
b = await readPlan(p)
check('Kembali ke rencana → jarak asli pulih', b.ws.find((w) => w.id === 'c3').distanceKm === 16 && b.plan.holds[0].status === 'kept')
await p.reload()
await p.waitForTimeout(1500)
b = await readPlan(p)
check('tidak ditahan ulang setelah dikembalikan', b.ws.find((w) => w.id === 'c3').distanceKm === 16 && b.plan.holds.length === 1)

check('tanpa error halaman', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`)
process.exit(results.every(Boolean) ? 0 : 1)
