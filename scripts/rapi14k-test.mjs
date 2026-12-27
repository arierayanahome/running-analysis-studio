/**
 * Uji end-to-end Paket K (race predictor musim lomba) — Pixel 7, data sintetis (fixture repo, tanpa data pribadi).
 * Lomba berikutnya vs target (bar + kesimpulan), grafik arah 5K/10K/21K dengan garis target, semua lomba musim ini
 * (program + Jadwal lomba tanpa duplikat), "Yang dikejar" untuk lomba di bawah target, petunjuk data saat belum yakin.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/rapi14k-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/rapi14k'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 2, timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const URL = `${BASE}/#runs/progress/prediction`
const panel = page.locator('[data-prediction-panel]')

// 1) data sintetis + program & Jadwal lomba
await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').setInputFiles(['tests/fixtures/strava/monthly-6m.csv', 'tests/fixtures/gpx/zepp-easy-run.gpx', 'tests/fixtures/gpx/zepp-fartlek.gpx', 'tests/fixtures/gpx/zepp-long-run.gpx'].map((f) => resolve(f)))
await page.locator('[data-import-report]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['trainingPlans', 'settings'], 'readwrite')
    tx.objectStore('trainingPlans').put({ id: 'pk', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'r1', name: 'Lomba 5K Kota', date: '2027-01-17', distanceKm: 5, targetSec: 1800 }, { id: 'r2', name: 'Lomba 10K Juni', date: '2027-06-12', distanceKm: 10, targetSec: 3600 }], settings: { runDays: [1, 3, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
    tx.objectStore('settings').put({ id: 'raceCalendar', key: 'raceCalendar', value: [
      { id: 'c0', name: 'Lomba 5K Kota', date: '2027-01-17', distanceKm: 5, registered: true, targetSec: 1800, createdAt: 1 },
      { id: 'c1', name: 'Fun Run 5K', date: '2027-01-31', distanceKm: 5, registered: true, targetSec: 2700, createdAt: 1 },
      { id: 'c2', name: 'Lomba 10K Oktober', date: '2027-10-10', distanceKm: 10, registered: false, targetSec: 3000, createdAt: 1 },
      { id: 'c3', name: 'Half Desember', date: '2027-12-05', distanceKm: 21.1, registered: false, targetSec: null, createdAt: 1 },
      { id: 'c9', name: 'Sudah lewat', date: '2026-11-01', distanceKm: 5, registered: true, targetSec: 1700, createdAt: 1 },
    ] })
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.goto(URL)
await page.reload()
await panel.waitFor()
const sec = await panel.locator('xpath=ancestor::section').first().innerText()
check('hero: lomba berikutnya + hari lagi', /Prediksi Lomba 5K Kota/i.test(sec) && /17 Jan · 29 hari lagi · 5 km/.test(await page.locator('[data-prediction-race]').innerText()))
const conf = await page.locator('[data-prediction-panel] [data-prediction]').getAttribute('data-confidence')
const gapBox = page.locator('[data-prediction-gap]')
if (conf === 'low') check('keyakinan rendah → target tidak dibandingkan', (await gapBox.count()) === 0 && /Keyakinan rendah/.test(await panel.innerText()))
else check('bar target + kesimpulan "lebih cepat/lambat dari target 30:00"', (await gapBox.count()) === 1 && /(lebih cepat|lebih lambat) dari target 30:00/.test(await gapBox.innerText()) && (await gapBox.locator('[role="img"]').count()) === 1, `${conf} · ${(await gapBox.innerText().catch(() => '')).replace(/\n/g, ' ')}`)

// 2) grafik
const chart = page.locator('[data-prediction-series]')
check('grafik default jarak lomba berikutnya (5K)', (await chart.getAttribute('data-prediction-series')) === '5')
const months = await chart.locator('[data-series-month]').evaluateAll((els) => els.map((e) => e.getAttribute('data-series-month')))
check('grafik: 6 bulan Jul–Des', months.join(',') === '2026-07,2026-08,2026-09,2026-10,2026-11,2026-12', months.join(','))
const tg5 = await chart.locator('[data-chart-target]').evaluateAll((els) => els.map((e) => e.getAttribute('data-chart-target')))
check('garis target 5K 30:00; fun run 45:00 (jauh dari data) tidak digambar', tg5.includes('1800') && !tg5.includes('2700'), tg5.join(','))
await page.locator('[data-chart-distance="10"]').click()
const tg10 = await chart.locator('[data-chart-target]').evaluateAll((els) => els.map((e) => e.getAttribute('data-chart-target')))
check('pindah ke 10K: garis target 1:00:00 & 50:00', (await chart.getAttribute('data-prediction-series')) === '10' && tg10.includes('3600') && tg10.includes('3000'), tg10.join(','))
await chart.scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/grafik.png` })

// 3) semua lomba musim ini
const rows = await page.locator('[data-season-race]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-season-race'), e.getAttribute('data-season-gap')]))
check('musim: 5 lomba mendatang (program + kalender, tanpa duplikat & yang lewat)', rows.map((r) => r[0]).join(',') === 'r1,c1,r2,c2,c3', JSON.stringify(rows))
check('Half tanpa target → "tanpa target"', rows.find((r) => r[0] === 'c3')[1] === 'none' && /tanpa target/.test(await page.locator('[data-season-race="c3"]').innerText()))
if (conf !== 'low') {
  check('10K Oktober target 50:00 → di bawah target', rows.find((r) => r[0] === 'c2')[1] === 'behind')
  const chase = page.locator('[data-prediction-chase]')
  check('"Yang dikejar": pace target 5:00, setara sekarang & selisih', (await chase.getAttribute('data-prediction-chase')) === 'c2' && /Pace target\s*5:00/.test(await chase.innerText()) && /Selisih\s*\d+ dtk/.test(await chase.innerText()), (await chase.innerText()).replace(/\n/g, ' '))
}
await page.locator('[data-prediction-season]').scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/musim.png` })

// 4) 360 px tanpa scroll horizontal
await page.setViewportSize({ width: 360, height: 780 })
check('360px: tanpa overflow horizontal', (await page.evaluate(() => document.documentElement.scrollWidth)) <= 360)
check('tanpa error konsol', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
