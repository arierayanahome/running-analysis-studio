/**
 * Uji end-to-end 0.11.5 — satu dasar pace: pace Jadwal = prediksi 10K di Beranda.
 * Acuan lama = lari 10,1 km 49:58 (2 Nov, di luar 42 hari); tempo 8 km 19 Des (usaha keras) → prediksi 10K lebih lambat.
 * Jadwal mengusulkan (tidak mengubah apa pun), Pakai → pace sesi mendatang bergeser & Beranda menandai 10K,
 * Kembali ke acuan lama → pace pulih. Pixel 7, data sintetis.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/dasarpace-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/dasarpace'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const errors = []
const browser = await chromium.launch()
const c = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await c.addInitScript(() => { try { sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } })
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
    const tx = db.transaction(['activities', 'settings', 'trainingPlans', 'planWorkouts'], 'readwrite')
    const put = (id, date, km, sec, hr, type) => tx.objectStore('activities').put({ id, source: 'strava', dedupeKey: id, name: type === 'tempo' ? 'Tempo' : 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: km, movingSec: sec, elapsedSec: sec + 30, elevationGainM: 5, avgHr: hr, maxHr: hr + 10, importedAt: 1, reviewedAt: 1, ...(type ? { runType: { type, confirmedAt: 1 } } : {}) })
    put('fast', '2026-11-02', 10.1, 2998, 176, 'race')
    put('tempo', '2026-12-19', 8, 2423, 172, 'tempo')
    for (const d of ['2026-11-12', '2026-11-16', '2026-11-20', '2026-11-24', '2026-12-02', '2026-12-06', '2026-12-10', '2026-12-14', '2026-12-22', '2026-12-25']) put(`e${d}`, d, 6, 6 * 400, 135, 'easy')
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 185, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
    const W = (id, date, week, kind, title, km, pace, key) => tx.objectStore('planWorkouts').put({ id, planId: 'PLAN-0001', date, week, phase: 'build', kind, title, distanceKm: km, durationMin: null, paceSec: pace, effort: '', description: '', key, strengthTemplateId: null, status: 'planned' })
    W('c1', '2026-12-29', '2026-12-28', 'easy', 'Easy run', 6, [352, 392], false)
    W('c2', '2026-12-31', '2026-12-28', 'quality', 'Tempo', 8, [307, 317], true)
    W('c3', '2027-01-02', '2026-12-28', 'long', 'Long run', 14, [357, 397], true)
    tx.objectStore('trainingPlans').put({ id: 'PLAN-0001', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-28', races: [{ id: 'race1', name: 'Lomba 10K', date: '2027-03-07', distanceKm: 10, targetSec: 3000, goal: 'pb' }], settings: { runDays: [2, 4, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 25, longestKm: 12, runsPerWeek: 3, ref: { distanceKm: 10.1, timeSec: 2998, date: '2026-11-02' }, source: 'strava' }, evaluatedWeeks: [], holds: [] })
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
const pace = (d, id) => JSON.stringify(d.ws.find((w) => w.id === id).paceSec)
await p.reload()
const tile10 = p.locator('[data-tile="10K"] [data-tile-time]')
await tile10.waitFor({ timeout: 20000 })
const t10 = (await tile10.textContent()).trim()

await p.goto(`${BASE}/#training/plan`)
await p.locator('[data-plan-manage="proposal"]').click() // 0.11.9: usulan ditandai di baris Kelola program
const card = p.locator('[data-pace-basis="pending"]')
await card.waitFor({ timeout: 20000 })
const ct = (await card.innerText()).replace(/\s+/g, ' ')
check('Jadwal: usulan menyebut prediksi 10K yang sama dengan Beranda', ct.includes(t10.replace(/^(\d+:\d+)$/, '$1')), `Beranda ${t10} · ${ct.slice(0, 80)}`)
const delta = Number((await card.locator('[data-pace-delta]').textContent()).replace(/[^\d]/g, '')) * ((await card.locator('[data-pace-delta]').textContent()).includes('+') ? 1 : -1)
check('usulan: pace lebih lambat (+dtk/km) dengan keyakinan bukan Rendah', delta >= 3 && /Keyakinan (Sedang|Tinggi)/.test(ct), `${delta} dtk/km`)
check('usulan: 3 sesi berubah, pace lomba ber-target tetap', /3 sesi berubah/.test(ct) && /tetap/.test(ct))
let d = await readPlan()
check('belum dipilih → jadwal tidak berubah', pace(d, 'c2') === '[307,317]' && d.plan.paceMode === undefined)
await card.screenshot({ path: `${outDir}/a-usulan.png` })
await card.locator('[data-pace-apply]').click()
await p.locator('[data-pace-basis="prediction"]').waitFor({ timeout: 15000 })
d = await readPlan()
check('Pakai → tempo & easy bergeser sebesar selisih', pace(d, 'c2') === JSON.stringify([307 + delta, 317 + delta]) && pace(d, 'c1') === JSON.stringify([352 + delta, 392 + delta]) && d.plan.paceMode === 'prediction', `${pace(d, 'c2')} ${pace(d, 'c1')}`)
const repaced = (await p.locator('[data-plan-repaced]').textContent()).replace(/\s+/g, ' ')
check('catatan: pace diperbarui dari prediksi 10K', /prediksi 10K/.test(repaced) && /3 sesi/.test(repaced), repaced.slice(0, 90))
await p.locator('[data-pace-basis="prediction"]').screenshot({ path: `${outDir}/b-dipakai.png` })
await p.goto(`${BASE}/`)
await p.locator('[data-tile="10K"] [data-tile-sub]').waitFor({ timeout: 15000 })
check('Beranda: 10K ditandai sebagai dasar pace Jadwal', /pace Jadwal/.test(await p.locator('[data-tile="10K"] [data-tile-sub]').textContent()))
await p.locator('[data-race-tiles]').screenshot({ path: `${outDir}/c-beranda.png` }).catch(() => {})
await p.reload()
await p.waitForTimeout(2500)
d = await readPlan()
check('dibuka ulang: tidak digeser lagi', pace(d, 'c2') === JSON.stringify([307 + delta, 317 + delta]))
await p.goto(`${BASE}/#training/plan/program`)
await p.locator('[data-pace-back]').click()
await p.locator('[data-pace-apply]').waitFor({ timeout: 15000 })
d = await readPlan()
check('Kembali ke acuan lama → pace pulih', pace(d, 'c2') === '[307,317]' && pace(d, 'c1') === '[352,392]' && d.plan.paceMode === 'ref' && d.plan.start.ref.date === '2026-11-02', pace(d, 'c2'))
check('acuan lama: tautan Pakai prediksi tersedia', /sebagai dasar pace/.test(await p.locator('[data-pace-apply]').textContent()))
check('tanpa error halaman', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`)
process.exit(results.every(Boolean) ? 0 : 1)
