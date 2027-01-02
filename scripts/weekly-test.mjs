/**
 * Uji end-to-end Phase 9 tahap 7D (ringkasan mingguan) — Pixel 7, jam dipatok Senin 14 Des 2026.
 * Data sintetis disuntik ke IndexedDB (lari, program, check-in, strength).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/weekly-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/weekly'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
// 11B: kartu detail Progres terlipat bawaan — uji ini memeriksa isinya, jadi semua bagian dibuka
await context.addInitScript(() => localStorage.setItem('rt40-progress-open', JSON.stringify(['monthly', 'load', 'physio', 'prediction', 'intensity', 'trend', 'best', 'volume', 'habit', 'weekly', 'widget'])))
const page = await context.newPage()
const MONDAY = new Date('2026-12-14T07:00:00+07:00')
await page.clock.setFixedTime(MONDAY)
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
check('tanpa data lari: tidak ada ringkasan mingguan', (await page.locator('[data-home-weekly]').count()) === 0)

// ---- data sintetis
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'trainingPlans', 'planWorkouts', 'checkins', 'strengthSessions'], 'readwrite')
    const day = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
    let i = 0
    const run = (date, km) => {
      i++
      tx.objectStore('activities').put({ id: `wk-run-${String(i).padStart(4, '0')}`, source: 'strava', dedupeKey: `wk:${i}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T23:00:00Z`) - 86400000, date, distanceKm: km, movingSec: km * 400, elapsedSec: km * 410, elevationGainM: 10, avgHr: 145, maxHr: 170, importedAt: 1 })
    }
    for (const m of ['2026-11-16', '2026-11-23', '2026-11-30']) { run(m, 6); run(day(m, 2), 6); run(day(m, 5), 8) }
    run('2026-12-07', 6)
    run('2026-12-13', 12)
    tx.objectStore('trainingPlans').put({ id: 'p-wk', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-11-30', races: [{ id: 'r1', name: '10K April', date: '2027-04-04', distanceKm: 10, targetSec: null }], settings: { runDays: [0, 2, 6], longRunDay: 6, strengthPerWeek: 2, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 8, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: ['2026-12-14'], holds: [{ week: '2026-12-14', reason: 'minggu lalu baru 69% volume tercapai', fromKm: 28, toKm: 27 }] })
    const w = (date, kind, title, km, extra = {}) => tx.objectStore('planWorkouts').put({ id: `wk-${date}-${kind}`, planId: 'p-wk', date, week: date < '2026-12-14' ? '2026-12-07' : '2026-12-14', phase: 'build', kind, title, distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '', key: kind === 'quality' || kind === 'long', strengthTemplateId: null, status: 'planned', ...extra })
    w('2026-12-07', 'easy', 'Easy run', 6)
    w('2026-12-09', 'quality', 'Tempo', 8, { adjustment: { decision: 'applied', to: 'rest', km: null, reason: 'Nyeri lutut kiri 5/10', at: 1 } })
    w('2026-12-13', 'long', 'Long run', 12)
    w('2026-12-14', 'easy', 'Easy run', 6)
    w('2026-12-16', 'quality', 'Tempo', 8)
    w('2026-12-20', 'long', 'Long run', 13)
    const ci = (date, o) => tx.objectStore('checkins').put({ id: `checkin-${date}`, date, sleepHours: 7, sleepQuality: 3, fatigue: 2, soreness: 2, pain: [], notes: '', createdAt: 1, updatedAt: 1, ...o })
    ci('2026-12-09', { pain: [{ area: 'knee', side: 'L', score: 5 }], sleepHours: 6, fatigue: 3 })
    ci('2026-12-11', { pain: [{ area: 'knee', side: 'L', score: 3 }] })
    ci('2026-12-13', { pain: [{ area: 'knee', side: 'L', score: 2 }], sleepHours: 7.5 })
    tx.objectStore('strengthSessions').put({ id: 'wk-str-0001', date: '2026-12-10', startedAt: 1, finishedAt: 2, templateId: 'core', name: 'Core', entries: [], rpe: 6, notes: '' })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()
const card = page.locator('[data-home-weekly]')
await card.waitFor()
const sec = card.locator('xpath=ancestor::section')
const t = await card.innerText()
console.log('  kartu:', t.replace(/\n/g, ' | '))
const ys = await page.evaluate(() => ['[data-home-week]', '[data-home-weekly]', '[data-home-monthly-km]'].map((q) => document.querySelector(q)?.getBoundingClientRect().top ?? -1))
check('Senin: kartu "Minggu lalu · 7 Des–13 Des" tepat setelah "Minggu ini", sebelum mileage bulanan', /Minggu lalu · 7 Des–13 Des/i.test(await sec.innerText()) && ys[0] >= 0 && ys[0] < ys[1] && (ys[2] < 0 || ys[1] < ys[2]), ys.map(Math.round).join(','))
check('lari: 18 km (rencana 18 — tempo 8 km yang diistirahatkan tidak dihitung, 0.11.37), sesi kunci 1/1 (yang diistirahatkan tidak dihitung, 0.11.53), −10% vs rata-rata 20 km', /18 km/.test(t) && /rencana 18/.test(t) && /1\/1/.test(t) && /-10%/.test(t) && /rata-rata 20 km/.test(t))
check('Beranda ringkas: tanpa baris narasi terjauh / beban / diistirahatkan / pemulihan', !/Terjauh/.test(t) && !/Beban lari/.test(t) && !/diistirahatkan karena/.test(t) && !/Pemulihan · check-in/.test(t) && (await card.locator('[data-weekly-recovery], [data-weekly-load]').count()) === 0)
check('catatan: nyeri lutut kiri berulang', (await page.locator('[data-weekly-note^="w-pain-"]').count()) === 1)
const focus = await page.locator('[data-home-weekly] [data-weekly-focus]').innerText()
check('fokus 14–20 Des: rencana 27 km, sesi kunci Tempo Rab & Long run Min, volume ditahan', /Fokus minggu 14 Des–20 Des/i.test(focus) && /Rencana 27 km/.test(focus) && /Tempo Rab 8 km/.test(focus) && /Long run Min 13 km/.test(focus) && /Volume ditahan/.test(focus))
check('saran fokus: mulai dengan easy, check-in sebelum sesi berat', /check-in dulu sebelum sesi berat/.test(focus))
await page.screenshot({ path: `${outDir}/beranda-mingguan.png`, fullPage: true })

// ---- Kamis: kartu tidak tampil
await page.clock.setFixedTime(new Date('2026-12-17T07:00:00+07:00'))
await page.reload()
await page.locator('[data-home-readiness]').waitFor()
check('Kamis: ringkasan tidak tampil di Beranda', (await card.count()) === 0)
await page.clock.setFixedTime(MONDAY)
await page.reload()
await card.waitFor()

// ---- Detail → Lari › Ringkasan, navigasi minggu
await sec.getByRole('link', { name: 'Detail' }).click()
await page.locator('[data-weekly-nav]').waitFor()
check('Detail → Lari › Progres › Ringkasan per minggu (minggu lalu)', /7 Des–13 Des · minggu lalu/.test(await page.locator('[data-weekly-label]').innerText()) && (await page.getByRole('button', { name: 'Minggu berikutnya' }).isDisabled()))
const det = await page.locator('[data-weekly-nav]').locator('xpath=..').innerText()
check('detail: terjauh 12 km · strength 1/2', /Terjauh 12 km/.test(det) && /strength 1\/2/.test(det))
check('detail: sesi diistirahatkan dicatat, bukan terlewat', /1 sesi diistirahatkan karena kondisi badan/.test(det))
check('detail: pemulihan check-in 3/7, tidur 6,8 j, nyeri lutut kiri maks 5/10', /check-in 3\/7 hari/.test(det) && /Tidur 6,8 j/.test(det) && /lutut kiri maks 5\/10 \(3 hari\)/.test(det))
await page.getByRole('button', { name: 'Minggu sebelumnya' }).click()
const prevTxt = await page.locator('[data-weekly-nav]').locator('xpath=..').innerText()
check('minggu sebelumnya: 30 Nov–6 Des, 20 km', /30 Nov–6 Des/.test(prevTxt) && /20 km/.test(prevTxt), prevTxt.split('\n').slice(0, 6).join(' | '))
await page.locator('[data-weekly-nav]').locator('xpath=ancestor::section').screenshot({ path: `${outDir}/lari-mingguan.png` })

// ---- Data belum lengkap: long run Minggu belum di-import
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction('activities', 'readwrite')
    tx.objectStore('activities').delete('wk-run-0011')
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.goto(`${BASE}/#dashboard`)
await page.reload()
await card.waitFor()
check('lari belum di-import → ajakan import, angka lari disembunyikan', (await page.locator('[data-home-weekly] [data-weekly-incomplete]').count()) === 1 && (await page.locator('[data-home-weekly] [data-weekly-run]').count()) === 0)

// ---- 360 px
await page.setViewportSize({ width: 360, height: 780 })
await page.reload()
await card.waitFor()
check('360px Beranda: tanpa overflow horizontal', (await page.evaluate(() => document.documentElement.scrollWidth)) <= 360)

// ---- Tutup → tidak muncul lagi minggu ini
await page.locator('[data-weekly-dismiss]').click()
await card.waitFor({ state: 'detached' })
await page.reload()
await page.locator('[data-home-readiness]').waitFor()
check('ditutup → tidak muncul lagi minggu ini', (await card.count()) === 0)

check('tanpa error konsol', errors.length === 0, errors.join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lolos`)
process.exit(pass === results.length ? 0 : 1)
