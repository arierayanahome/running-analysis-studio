/**
 * Uji end-to-end 15P tahap 2 — keputusan mingguan dari effort:
 * minggu lalu RPE tempo 9 (target 6–7), HR tempo di atas pita, HRV/RHR 7 hari di luar kisaran 60 hari → Tahan.
 * Usulan tampil di Latihan hari ini (menggantikan baris program) & Jadwal (sinyal + cakupan), jadwal TIDAK berubah
 * sebelum "Pakai"; Pakai → tempo jadi easy; Kembali ke rencana awal → pulih. Pixel 7, data sintetis.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/verdict15p-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/verdict15p'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const errors = []
const browser = await chromium.launch()
const c = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await c.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } })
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
    const tx = db.transaction(['activities', 'checkins', 'trainingPlans', 'planWorkouts', 'performanceJournal'], 'readwrite')
    const day = (i) => new Date(Date.UTC(2026, 11, 27 - i)).toISOString().slice(0, 10) // i=0 → Min 27 Des
    let n = 0
    const run = (date, km, hr, pace = 420) => { n++; const id = `r${n}`; tx.objectStore('activities').put({ id, source: 'strava', dedupeKey: id, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: km, movingSec: km * pace, elapsedSec: km * pace + 30, elevationGainM: 5, avgHr: hr, maxHr: hr + 12, importedAt: 1, reviewedAt: 1 }); return id }
    for (let i = 7; i <= 66; i += 2) run(day(i), 9, 140) // ±31 km per minggu → beban minggu lalu tidak melonjak
    run('2026-12-22', 6, 138, 440)
    const tempo = run('2026-12-24', 8, 176, 330)
    run('2026-12-26', 14, 150, 445)
    tx.objectStore('performanceJournal').put({ id: 'j1', sessionId: null, date: '2026-12-24', distance: null, averagePace: null, averageHeartRate: null, maxHeartRate: null, cadence: null, rpe: 9, bodyCondition: '', notes: '', activityId: tempo })
    for (let i = 0; i < 70; i++) tx.objectStore('checkins').put({ id: `checkin-${day(i)}`, date: day(i), sleepHours: 7.2, sleepQuality: 4, fatigue: 2, soreness: 2, pain: [], notes: '', rhr: i < 7 ? 58 : 51 + (i % 2 ? 1 : -1), hrv: i < 7 ? 40 : 50 + (i % 2 ? 1 : -1), zeppFatigue: null, zeppFitness: null, createdAt: 1, updatedAt: 1 })
    const W = (id, date, week, kind, title, km, key, hr) => tx.objectStore('planWorkouts').put({ id, planId: 'PLAN-0001', date, week, phase: 'build', kind, title, distanceKm: km, durationMin: null, paceSec: kind === 'quality' ? [330, 320] : [450, 430], effort: kind === 'quality' ? 'Agak berat tapi terkendali — bicara hanya beberapa kata' : 'Santai — masih bisa ngobrol kalimat penuh', description: '', key, strengthTemplateId: null, status: 'planned', ...(hr ? { hrBpm: hr } : {}) })
    W('p1', '2026-12-22', '2026-12-21', 'easy', 'Easy run', 6, false)
    W('p2', '2026-12-24', '2026-12-21', 'quality', 'Tempo', 8, true, [150, 165])
    W('p3', '2026-12-26', '2026-12-21', 'long', 'Long run', 14, true, [140, 155])
    W('c1', '2026-12-28', '2026-12-28', 'easy', 'Easy run', 6, false)
    W('c2', '2026-12-31', '2026-12-28', 'quality', 'Tempo', 8, true, [150, 165])
    W('c3', '2027-01-02', '2026-12-28', 'long', 'Long run', 16, true, [140, 155])
    tx.objectStore('trainingPlans').put({ id: 'PLAN-0001', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-07', races: [{ id: 'race1', name: 'Lomba 10K', date: '2027-03-07', distanceKm: 10, targetSec: 3000, goal: 'pb' }], settings: { runDays: [1, 4, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 25, longestKm: 12, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
const readPlan = () => p.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['trainingPlans', 'planWorkouts'])
    const out = {}
    tx.objectStore('trainingPlans').get('PLAN-0001').onsuccess = (e) => { out.plan = e.target.result }
    tx.objectStore('planWorkouts').getAll().onsuccess = (e) => { out.ws = e.target.result }
    tx.oncomplete = () => { r.result.close(); res(out) }
  }
}))
await p.reload()
const strip = p.locator('[data-verdict-strip="pending"]')
await strip.waitFor({ timeout: 25000 }).catch(async (e) => { await p.screenshot({ path: `${outDir}/dbg.png` }); console.log(JSON.stringify((await readPlan()).plan?.holds)); throw e })
let d = await readPlan()
const h = d.plan.holds[0]
check('minggu dinilai saat aplikasi dibuka', d.plan.evaluatedWeeks.includes('2026-12-28') && !!h, JSON.stringify({ v: h?.verdict, heavy: h?.heavy, withData: h?.withData }))
check('Tahan dari sinyal effort (RPE, HR, HRV/RHR)', h.verdict === 'hold' && h.heavy >= 2 && h.heavy <= 3 && ['rpe', 'hr', 'morning'].every((k) => h.signals.find((s) => s.key === k)?.heavy === true), h.signals.map((s) => `${s.key}:${s.heavy}`).join(' '))
check('usulan: tempo → easy, belum diterapkan', h.status === 'pending' && h.changes.some((x) => x.id === 'c2' && x.easy) && d.ws.find((w) => w.id === 'c2').kind === 'quality')
const t = (await strip.innerText()).replace(/\s+/g, ' ')
check('Latihan hari ini: keputusan + usulan + Pakai/Tetap', /Tahan/.test(t) && /Usulan: total/.test(t) && /Tempo Kam → Easy 6 km/.test(t), t)
check('baris program disembunyikan selama belum dipilih', (await p.locator('[data-home-program]').count()) === 0)
await strip.locator('xpath=ancestor::*[.//*[@data-today-card]][1]').screenshot({ path: `${outDir}/a-beranda.png` }).catch(() => {})

await p.goto(`${BASE}/#training/plan`)
const card = p.locator('[data-verdict="hold"]')
await card.waitFor({ timeout: 20000 })
check('Jadwal: 5 sinyal dengan cakupan data', (await card.locator('[data-verdict-signal]').count()) === 5 && /RPE di 1 dari 2 sesi kunci/.test(await card.innerText()), (await card.locator('[data-verdict-signal="rpe"]').innerText()).replace(/\s+/g, ' '))
check('Jadwal: label rata-rata 7 hari vs kisaran 60 hari', /rata-rata 7 hari/.test(await card.innerText()) && /kisaran/.test(await card.locator('[data-verdict-signal="morning"]').innerText()))
check('banner penahanan lama tidak muncul', (await p.locator('[data-hold]').count()) === 0)
await card.screenshot({ path: `${outDir}/b-jadwal.png` })
await card.locator('[data-verdict-apply]').click()
await p.locator('[data-verdict-status="applied"]').waitFor({ timeout: 10000 })
d = await readPlan()
const c2 = d.ws.find((w) => w.id === 'c2')
check('Pakai → tempo jadi easy 6 km (bukan sesi kunci)', c2.kind === 'easy' && c2.distanceKm === 6 && c2.key === false && d.plan.holds[0].status === 'applied', `${c2.kind} ${c2.distanceKm}`)
await p.goto(`${BASE}/`)
await p.locator('[data-verdict-strip="applied"]').waitFor({ timeout: 15000 })
check('Beranda: status diterapkan + baris program kembali', (await p.locator('[data-home-program]').count()) === 1)
await p.goto(`${BASE}/#training/plan`)
await p.locator('[data-verdict-status="applied"] [data-verdict-undo]').click()
await p.locator('[data-verdict-status="kept"]').waitFor({ timeout: 10000 })
d = await readPlan()
const r2 = d.ws.find((w) => w.id === 'c2')
check('Kembali ke rencana awal → Tempo 8 km sesi kunci pulih', r2.kind === 'quality' && r2.title === 'Tempo' && r2.distanceKm === 8 && r2.key === true && JSON.stringify(r2.hrBpm) === '[150,165]')
await p.reload()
await p.waitForTimeout(1500)
d = await readPlan()
check('tidak dinilai ulang', d.plan.holds.length === 1 && d.plan.holds[0].status === 'kept')
check('tanpa error halaman', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`)
process.exit(results.every(Boolean) ? 0 : 1)
