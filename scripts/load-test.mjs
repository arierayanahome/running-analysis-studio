/**
 * Uji end-to-end Phase 9 tahap 8A (beban latihan) — Pixel 7, jam dipatok Senin 14 Des 2026.
 * Data sintetis: 4 minggu lari easy (HR 140) lalu minggu dengan km sama tapi HR 165 → beban naik tanpa lonjakan km.
 * HR maks 190, istirahat 50; LTHR terdeteksi otomatis 165 dari lari stabil itu → zona Friel: 140 = Z2 (×2), 165 = Z5 (×5).
 * Beban: 80/lari easy, 200/lari keras → 7 hari 600, 28 hari (9×80 + 600)/4 = 330 → rasio 1,8×.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/load-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/load'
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
await page.clock.setFixedTime(new Date('2026-12-14T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
check('tanpa data: kartu beban tidak tampil', (await page.locator('[data-load-panel]').count()) === 0)

await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'activityStreams', 'settings', 'strengthSessions', 'trainingPlans', 'planWorkouts'], 'readwrite')
    let i = 0
    const run = (date, hr, withStream = true) => {
      i++
      const id = `ld-run-${String(i).padStart(4, '0')}`
      const t = [0], d = [0], h = [hr], moving = [true]
      for (let k = 0; k < 40 * 60; k++) { t.push(k + 1); d.push(d.at(-1) + 1000 / 360); h.push(hr); moving.push(true) }
      const startTime = Date.parse(`${date}T06:00:00+07:00`)
      tx.objectStore('activities').put({ id, source: withStream ? 'gpx' : 'strava', dedupeKey: `ld:${i}`, name: `Easy ${date}`, sport: 'run', sportRaw: 'Run', startTime, date, distanceKm: 6.67, movingSec: 2400, elapsedSec: 2400, elevationGainM: 0, avgHr: hr, maxHr: hr + 5, importedAt: 1, runType: { type: 'easy', confirmedAt: 1 } })
      if (withStream) tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: `${id}.gpx`, startTime, t, d, moving, ele: null, hr: h, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
    run('2026-11-10', 140); run('2026-11-12', 140); run('2026-11-14', 140, false)
    for (const dt of ['2026-11-17', '2026-11-19', '2026-11-21', '2026-11-24', '2026-11-26', '2026-11-28', '2026-12-01', '2026-12-03', '2026-12-05']) run(dt, 140)
    for (const dt of ['2026-12-08', '2026-12-10', '2026-12-12']) run(dt, 165) // ld-run-0013..15
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: 50, lthr: null, lthrFrom: null, zeppVo2: null } })
    tx.objectStore('strengthSessions').put({ id: 'ld-str-1', date: '2026-12-09', startedAt: 0, finishedAt: 45 * 60000, templateId: 'core', name: 'Core', entries: [], rpe: 6, notes: '' })
    tx.objectStore('strengthSessions').put({ id: 'ld-str-2', date: '2026-12-02', startedAt: 0, finishedAt: 30 * 60000, templateId: 'core', name: 'Core', entries: [], rpe: null, notes: '' })
    tx.objectStore('trainingPlans').put({ id: 'p-ld', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-11-30', races: [{ id: 'r1', name: '10K April', date: '2027-04-04', distanceKm: 10, targetSec: null }], settings: { runDays: [1, 3, 5], longRunDay: 5, strengthPerWeek: 1, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 8, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
    const w = (date, week, km) => tx.objectStore('planWorkouts').put({ id: `ld-${date}`, planId: 'p-ld', date, week, phase: 'base', kind: 'easy', title: 'Easy run', distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned' })
    w('2026-12-01', '2026-11-30', 30); w('2026-12-08', '2026-12-07', 20); w('2026-12-15', '2026-12-14', 22)
    tx.oncomplete = () => { db.close(); res() }
  }
}))

await page.goto(`${BASE}/#runs/progress/load`)
await page.reload()
const p = page.locator('[data-load-panel]')
await p.waitFor()
console.log('  panel:', (await p.innerText()).replace(/\n/g, ' | ').slice(0, 300))
const ratio = page.locator('[data-load-ratio]')
check('rasio 1,8× dengan keyakinan Sedang', (await ratio.getAttribute('data-load-ratio')) === '1.8' && (await ratio.getAttribute('data-confidence')) === 'medium' && /1,8×/.test(await ratio.innerText()))
check('7 hari 600 · rata-rata mingguan 330', (await page.locator('[data-load-acute]').innerText()) === '600' && (await page.locator('[data-load-chronic]').innerText()) === '330')
check('peringatan lonjakan + saran di kartu', (await page.locator('[data-load-insight="load-spike"]').count()) === 1 && /lebih ringan/.test(await page.locator('[data-load-insight]').innerText()))
check('sumber beban ditampilkan (rekaman HR, % terukur)', /12 rekaman HR/.test(await page.locator('[data-load-methods]').innerText()) && /100% beban dari HR terukur/.test(await page.locator('[data-load-methods]').innerText()))
check('12 minggu; minggu 7 Des ringan (rencana turun)', (await p.locator('[data-week]').count()) === 12 && (await p.locator('[data-week="2026-12-07"]').getAttribute('data-light')) === 'true' && (await p.locator('[data-week="2026-11-30"]').getAttribute('data-light')) === 'false')
check('beban per minggu: 240 → 600; strength 270 & "?" tanpa RPE', /600/.test(await p.locator('[data-week="2026-12-07"]').innerText()) && /240/.test(await p.locator('[data-week="2026-11-30"]').innerText()) && (await p.locator('[data-week="2026-12-07"] [data-week-strength]').innerText()) === '270' && (await p.locator('[data-week="2026-11-30"] [data-week-strength]').innerText()) === '?')
check('tanpa skor kesiapan / prediksi cedera', !/skor|kesiapan \d/i.test(await p.innerText()) && /bukan prediksi/.test(await p.innerText()))
await p.scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/progres-beban.png` })

await page.goto(`${BASE}/#runs/ld-run-0015`)
await page.locator('[data-run-zones]').waitFor()
check('detail lari: beban 200 (40 mnt × Z5)', (await page.locator('[data-run-load]').getAttribute('data-run-load')) === '200')

await page.goto(`${BASE}/`)
await page.locator('[data-home-weekly]').waitFor()
await tapMenu(page, '[data-insight-icon]')
await page.locator('[data-insight-sheet]').waitFor()
const ins = page.locator('[data-insight="load-spike"]')
check('Beranda: insight lonjakan beban (warn, sedang, ada saran)', (await ins.count()) === 1 && (await ins.getAttribute('data-tone')) === 'warn' && (await ins.getAttribute('data-confidence')) === 'medium' && (await ins.locator('[data-advice]').count()) === 1)
check('Beranda: tidak ada lonjakan km (km sama)', (await page.locator('[data-insight="recent-week"]').count()) === 0)
await page.keyboard.press('Escape')
check('Beranda minggu lalu: tanpa baris beban (ringkas)', (await page.locator('[data-home-weekly] [data-weekly-load]').count()) === 0)
await page.screenshot({ path: `${outDir}/beranda.png`, fullPage: true })
await page.goto(`${BASE}/#runs/progress/weekly`)
const wl = page.locator('[data-weekly-load]')
await wl.waitFor()
check('ringkasan mingguan (detail): beban 600 vs rata-rata 240', (await wl.getAttribute('data-weekly-load')) === '600' && /rata-rata 4 minggu sebelumnya 240/.test(await wl.innerText()))

await page.setViewportSize({ width: 360, height: 780 })
await page.goto(`${BASE}/#runs/progress/load`)
await page.locator('[data-load-panel]').waitFor()
const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
check('360 px: tanpa scroll horizontal', over <= 0, `${over}px`)
await page.locator('[data-load-panel]').scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/progres-360.png` })

check('tanpa error konsol', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lolos`)
process.exit(ok === results.length ? 0 : 1)
