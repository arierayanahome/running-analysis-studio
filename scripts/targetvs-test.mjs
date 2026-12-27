/**
 * Uji end-to-end "Target vs real" (v0.10.47): grafik HR & pace per km vs pita target sesi di detail lari,
 * dan tren mingguan easy/long vs target di Lari › Progres. Pixel 7, jam dipatok Sabtu 19 Des 2026.
 * Data sintetis disuntik ke IndexedDB (lari GPX + rekaman 1 dtk, program aktif). Tanpa data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/targetvs-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/targetvs'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()

await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'activityStreams', 'settings', 'trainingPlans', 'planWorkouts'], 'readwrite')
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
    /** segs: [detik, pace dtk/km, hr] */
    const gpx = (id, date, segs) => {
      const t = [0], d = [0], hr = [segs[0][2]], moving = [true]
      for (const [sec, pace, h] of segs)
        for (let k = 0; k < sec; k++) {
          t.push(t.at(-1) + 1)
          d.push(d.at(-1) + 1000 / pace)
          hr.push(h)
          moving.push(true)
        }
      const sec = t.at(-1)
      const startTime = Date.parse(`${date}T06:00:00+07:00`)
      tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: `tv:${id}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime, date, distanceKm: Math.round(d.at(-1)) / 1000, movingSec: sec, elapsedSec: sec, elevationGainM: 0, avgHr: Math.round(hr.reduce((a, b) => a + b, 0) / hr.length), maxHr: Math.max(...hr), importedAt: 1 })
      tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: `${id}.gpx`, startTime, t, d, moving, ele: null, hr, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
    gpx('tv-easy-1', '2026-12-01', [[2400, 420, 138]])
    gpx('tv-easy-2', '2026-12-08', [[2400, 415, 136]])
    // 3 km 6:50 HR 132 lalu 3 km 6:45 HR 148 (target program 125–140, pace 6:40–7:00)
    gpx('tv-easy-3', '2026-12-15', [[1230, 410, 132], [1215, 405, 148]])
    gpx('tv-int', '2026-12-17', [[600, 420, 135], [240, 300, 172], [180, 480, 140], [240, 300, 174], [600, 420, 140]])
    gpx('tv-free', '2026-12-18', [[1800, 400, 140]])
    tx.objectStore('trainingPlans').put({ id: 'tv-plan', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-11-30', races: [], settings: { runDays: [1, 3, 5], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
    const w = (id, date, week, kind, title, km, pace, extra = {}) => tx.objectStore('planWorkouts').put({ id, planId: 'tv-plan', date, week, phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: pace, effort: 'Santai', description: '', key: false, strengthTemplateId: null, status: 'planned', ...extra })
    w('tv-w1', '2026-12-01', '2026-11-30', 'easy', 'Easy run', 6, [420, 400])
    w('tv-w2', '2026-12-08', '2026-12-07', 'easy', 'Easy run', 6, [420, 400])
    w('tv-w3', '2026-12-15', '2026-12-14', 'easy', 'Easy run', 6, [420, 400], { hrBpm: [125, 140] })
    w('tv-w4', '2026-12-17', '2026-12-14', 'quality', 'Interval', 6, [300, 290])
    tx.oncomplete = () => { db.close(); res() }
  }
}))

// 1) detail lari easy dengan target HR dari program
await page.reload()
await page.locator('[data-home-readiness]').waitFor()
await page.goto(`${BASE}/#runs/tv-easy-3`)
const card = page.locator('[data-target-chart]')
await card.waitFor()
check('detail lari: kartu Target vs real, grafik HR dulu', (await card.getAttribute('data-target-chart')) === 'hr')
check('pita HR = target program 125–140', (await card.getAttribute('data-target-band')) === '125-140', await card.getAttribute('data-target-band'))
const sess = await page.locator('[data-target-session]').innerText()
check('baris sesi: nama, pace & HR target', /Easy run/.test(sess) && /HR 125–140 bpm/.test(sess) && !/dari zona/.test(sess), sess)
const hrSum = page.locator('[data-target-hr]')
check('HR di target 3 dari 6 km, di atas mulai km 4', (await hrSum.getAttribute('data-target-hr')) === '3/6' && /mulai km 4/.test(await hrSum.innerText()), await hrSum.innerText())
check('grafik: pita target tergambar (recharts)', (await page.locator('[data-target-chart] .recharts-reference-area').count()) === 1)
await page.evaluate(() => document.querySelector('[data-target-chart]').closest('section, div.rounded-2xl, [class*="card"]')?.scrollIntoView({ block: 'center' }))
await page.waitForTimeout(300)
await page.locator('[data-target-chart]').locator('xpath=ancestor::*[.//*[@data-target-session]][1]').screenshot({ path: `${outDir}/target-hr.png` })

await page.locator('[data-target-tab="pace"]').click()
check('tab Pace: pita 6:40–7:00 (400–420)', (await card.getAttribute('data-target-chart')) === 'pace' && (await card.getAttribute('data-target-band')) === '400-420')
check('pace di target 6 dari 6 km', (await page.locator('[data-target-pace]').getAttribute('data-target-pace')) === '6/6', await page.locator('[data-target-summary]').innerText())
await page.locator('[data-target-chart]').locator('xpath=ancestor::*[.//*[@data-target-session]][1]').screenshot({ path: `${outDir}/target-pace.png` })

// 2) sesi easy tanpa panduan HR → HR dari zona HR
await page.goto(`${BASE}/#runs/tv-easy-1`)
await page.locator('[data-target-session]', { hasText: 'dari zona HR' }).waitFor({ timeout: 8000 }).catch(() => {})
const sess1 = await page.locator('[data-target-session]').innerText()
check('tanpa panduan HR: target HR dari zona HR', /\(dari zona HR\)/.test(sess1) && (await card.getAttribute('data-target-band')) !== 'none', sess1)

// 3) interval: catatan repetisi
await page.goto(`${BASE}/#runs/tv-int`)
await page.locator('[data-target-session]', { hasText: 'Interval' }).waitFor()
check('sesi interval: catatan rata-rata per km mencampur repetisi', (await page.getByText(/Sesi interval: rata-rata per km/).count()) === 1)

// 4) lari tanpa sesi di jadwal → tanpa kartu
await page.goto(`${BASE}/#runs/tv-free`)
await page.locator('[data-run-summary]').waitFor()
await page.waitForTimeout(400)
check('lari tanpa sesi di jadwal: kartu tidak muncul', (await page.locator('[data-target-chart]').count()) === 0)

// 5) Progres › Target vs real
await page.goto(`${BASE}/#runs/progress/target`)
const trend = page.locator('[data-target-trend]')
await trend.waitFor()
check('Progres: tren mingguan HR, 3 minggu', (await trend.getAttribute('data-target-trend')) === 'hr' && (await trend.getAttribute('data-target-trend-weeks')) === '3', await trend.getAttribute('data-target-trend-weeks'))
check('Progres: catatan HR vs batas atas target', /minggu\./.test(await page.locator('[data-target-trend-note]').innerText()), await page.locator('[data-target-trend-note]').innerText())
await page.locator('[data-target-trend-tab="pace"]').click()
check('Progres: tab Pace', (await trend.getAttribute('data-target-trend')) === 'pace')
await page.locator('[data-fold="target"]').screenshot({ path: `${outDir}/target-tren.png` })

check('tanpa error halaman', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
