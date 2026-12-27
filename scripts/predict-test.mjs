/**
 * Uji end-to-end Phase 8 tahap 7A (prediksi lomba) — Pixel 7, jam dipatok 16 Des 2026.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`; fixture: python3 -I scripts/make-monthly-fixture.py
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/predict-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/predict'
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
await page.clock.setFixedTime(new Date('2026-12-16T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

// 1) Tanpa data → tidak ada kartu prediksi
await page.goto(`${BASE}/`)
await page.locator('[data-home-start]').waitFor()
check('tanpa data: tidak ada kartu prediksi', (await page.locator('[data-home-prediction]').count()) === 0)

// 2) Import 6 bulan sintetis (data terakhir akhir Nov)
await page.goto(`${BASE}/#runs/import`)
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/strava/monthly-6m.csv')])
await page.locator('[data-import-report]').waitFor()
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-greeting]').waitFor()
await page.locator('[data-race-tiles]').waitFor()
check('Beranda: kartu prediksi lomba tidak lagi di Beranda (ubin 4 jarak tetap)', (await page.locator('[data-home-prediction]').count()) === 0)
// 11B: prediksi hanya di Lari › Progres — ubin di Ringkasan progres + bagian "Prediksi waktu lomba"
await page.goto(`${BASE}/#runs`)
await page.locator('[data-recap]').waitFor()
await page.waitForTimeout(500)
check('Lari › Ringkasan: tanpa kartu prediksi (pindah ke Progres)', !/Prediksi/.test(await page.locator('main').innerText()))
await page.goto(`${BASE}/#runs/progress`)
const tile = page.locator('[data-key-number="pred"]')
await page.waitForFunction(() => /\d:\d\d–/.test(document.querySelector('[data-key-number="pred"]')?.textContent ?? ''))
check('Progres: ubin prediksi 10K (tanpa lomba) dengan rentang', /Prediksi 10K/.test(await tile.innerText()) && /\d+:\d\d–\d+:\d\d/.test(await tile.innerText()), (await tile.innerText()).replace(/\n/g, ' | '))
const tileConf = await tile.getAttribute('data-confidence')
await page.goto(`${BASE}/#runs/progress/prediction`)
await page.locator('[data-prediction-panel]').waitFor()
const card = await page.locator('[data-prediction-panel]').innerText()
console.log('  kartu:', card.replace(/\n/g, ' | ').slice(0, 200))
check('kartu prediksi tampil dengan rentang waktu', /\d+:\d\d–\d+:\d\d/.test(card))
check('rentang + pace + dasar perhitungan', /pace .*\/km/.test(card) && /Dasar:/.test(card))
const conf = await page.locator('[data-prediction-panel] [data-prediction]').getAttribute('data-confidence')
check('keyakinan ubin = keyakinan kartu', tileConf === conf)
check('tanpa lomba: default 10K', /Prediksi 10K/i.test(await page.locator('[data-prediction-panel]').locator('xpath=ancestor::section').innerText()))

// 3) Program dengan target 10K April 50:00
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['trainingPlans'], 'readwrite')
    tx.objectStore('trainingPlans').put({ id: 'p-pred', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'r1', name: '10K April', date: '2027-04-04', distanceKm: 10, targetSec: 3000 }], settings: { runDays: [0, 2, 5], longRunDay: 5, strengthPerWeek: 2, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 22, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.reload()
await page.locator('[data-prediction-panel]').waitFor()
const sec = await page.locator('[data-prediction-panel]').locator('xpath=ancestor::section').innerText()
// Paket D: ubin angka utama ada di menu Progres
await page.goto(`${BASE}/#runs/progress`)
await page.waitForFunction(() => /10K April/.test(document.querySelector('[data-key-number="pred"]')?.textContent ?? ''))
const tileTarget = await tile.getAttribute('data-prediction-target')
check('judul kartu & ubin memakai nama lomba', /Prediksi 10K April/i.test(sec) && /Prediksi 10K April/.test(await tile.innerText()))
await page.goto(`${BASE}/#dashboard`)
await tapMenu(page, '[data-insight-icon]')
await page.locator('[data-insight-sheet]').waitFor()
const insPred = await page.locator('[data-insight="prediction"]').count()
await page.keyboard.press('Escape')
await page.goto(`${BASE}/#runs/progress/prediction`)
await page.locator('[data-prediction-panel]').waitFor()
if (conf === 'low') {
  check('keyakinan rendah → target tidak dibandingkan', /Keyakinan rendah/.test(sec) && (await page.locator('[data-prediction-target]').count()) === 0)
  check('keyakinan rendah → tidak ada insight prediksi', insPred === 0)
} else {
  check('target dibandingkan (kartu & ubin)', (await page.locator('[data-prediction-panel] [data-prediction-target]').count()) === 1 && tileTarget !== null)
  check('insight prediksi muncul', insPred === 1)
}
await page.screenshot({ path: `${outDir}/lari-prediksi.png`, fullPage: false })

// 4) Detail dari ubin prediksi Beranda → Lari › Progres › Prediksi
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-race-tiles]').locator('xpath=ancestor::section').getByRole('link', { name: 'Detail' }).click()
await page.locator('[data-prediction-panel]').waitFor()
check('Detail → Lari › Progres › Prediksi', page.url().endsWith('#runs/progress/prediction'))
await page.locator('[data-prediction-table] summary').click()
const rows = await page.locator('[data-prediction-table] tr').allInnerTexts()
check('tabel 5K/10K/21,1K', rows.length === 3 && /^5 km/.test(rows[0]) && /21,1 km/.test(rows[2]), rows.join(' / '))
const t = rows.map((r) => r.match(/(\d+):(\d\d)(?::(\d\d))?/)).map((m) => (m ? (m[3] ? +m[1] * 3600 + +m[2] * 60 + +m[3] : +m[1] * 60 + +m[2]) : null))
check('waktu naik sesuai jarak', t.every((x) => x !== null) && t[0] < t[1] && t[1] < t[2])
// Paket K: arah 6 bulan kini grafik yang selalu tampil (bukan lipatan)
const months = await page.locator('[data-prediction-series] [data-series-month]').evaluateAll((els) => els.map((e) => e.getAttribute('data-series-month')))
check('arah 6 bulan: Jul–Des 2026', months.join(',') === '2026-07,2026-08,2026-09,2026-10,2026-11,2026-12', months.join(','))
check('catatan: bukan janji hasil lomba', /bukan janji hasil lomba/.test(await page.locator('[data-prediction-panel]').innerText()))
await page.locator('[data-prediction-panel]').evaluate((el) => window.scrollTo(0, el.closest('section').getBoundingClientRect().top + window.scrollY - 12))
await page.screenshot({ path: `${outDir}/progres-prediksi.png` })

// 5) Lebar 360 px tanpa scroll horizontal
await page.setViewportSize({ width: 360, height: 780 })
check('360px: tanpa overflow horizontal', (await page.evaluate(() => document.documentElement.scrollWidth)) <= 360)
await page.goto(`${BASE}/#runs/progress/prediction`)
await page.locator('[data-prediction-panel]').waitFor()
check('360px Lari › Progres: tanpa overflow horizontal', (await page.evaluate(() => document.documentElement.scrollWidth)) <= 360)

check('tanpa error konsol', errors.length === 0, errors.join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lolos`)
process.exit(pass === results.length ? 0 : 1)
