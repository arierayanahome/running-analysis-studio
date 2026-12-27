/**
 * Uji end-to-end Phase 9 tahap 7C (penyesuaian latihan dari check-in + sepatu) — Pixel 7, jam dipatok 16 Des 2026.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`; fixture: python3 -I scripts/make-monthly-fixture.py
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/adjust-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { closeDay, openDay } from './lib/plan.mjs'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/adjust'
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
await page.clock.setFixedTime(new Date('2026-12-16T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const today = page.locator('[data-today-card]')

// 1) Program disuntik: hari ini tempo 8 km
await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['trainingPlans', 'planWorkouts'], 'readwrite')
    tx.objectStore('trainingPlans').put({ id: 'p-adj', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'r1', name: '10K April', date: '2027-04-04', distanceKm: 10, targetSec: null }], settings: { runDays: [2, 5, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 25, longestKm: 12, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: ['2026-12-14'], holds: [] })
    const w = (id, date, kind, title, km) => tx.objectStore('planWorkouts').put({ id, planId: 'p-adj', date, week: '2026-12-14', phase: 'build', kind, title, distanceKm: km, durationMin: null, paceSec: null, effort: 'agak berat', description: '', key: kind !== 'easy', strengthTemplateId: null, status: 'planned' })
    w('adj-1', '2026-12-16', 'quality', 'Tempo', 8)
    w('adj-2', '2026-12-19', 'long', 'Long run', 14)
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.reload()
await today.waitFor()
check('sesi berat tanpa check-in → ajakan check-in dulu', (await page.locator('[data-adjust-checkin-hint]').count()) === 1 && (await page.locator('[data-adjust-suggestion]').count()) === 0)

// 2) Check-in: lelah 4, tidur 5,5 jam → saran easy 5 km
await tapMenu(page, '[data-checkin-icon]')
await page.locator('[data-checkin-sleep]').fill('5,5')
await page.locator('[data-scale="fatigue"] [data-value="4"]').click()
await page.getByRole('button', { name: 'Simpan check-in' }).click()
await page.locator('[data-adjust-suggestion="easy"]').waitFor()
const sug = await page.locator('[data-adjust-suggestion]').innerText()
check('saran: Tempo → Easy run 5 km, alasan "Lelah 4/5 · tidur 5,5 jam"', /Easy run · 5 km/.test(sug) && /Lelah 4\/5 · tidur 5,5 jam/.test(sug), sug.replace(/\n/g, ' | '))
check('saran bukan keharusan: dua pilihan', (await page.locator('[data-adjust-apply]').count()) === 1 && (await page.locator('[data-adjust-keep]').count()) === 1)
await page.locator('[data-today-card]').locator('xpath=ancestor::section').screenshot({ path: `${outDir}/saran-penyesuaian.png` })

// 3) Tetap sesuai rencana → saran disembunyikan, bisa dibuka lagi
await page.locator('[data-adjust-keep]').click()
await page.locator('[data-adjust-decision="kept"]').waitFor()
check('tetap sesuai rencana: saran tersembunyi, tempo tetap', (await page.locator('[data-adjust-suggestion]').count()) === 0 && /Tempo · — km/.test(await today.innerText()) && /\/ 8 km/.test(await today.innerText()))
await page.locator('[data-adjust-undo]').click()
await page.locator('[data-adjust-suggestion="easy"]').waitFor()
check('"Lihat saran" memunculkan saran lagi', (await page.locator('[data-adjust-suggestion="easy"]').count()) === 1 && (await page.locator('[data-adjust-decision]').count()) === 0)

// 4) Pakai saran → sesi tampil sebagai Easy 5 km, rencana awal dicoret
await page.locator('[data-adjust-apply]').click()
await page.locator('[data-today-adjusted]').waitFor()
check('pakai saran: Easy run · 5 km, rencana awal tetap terlihat (dicoret)', /Easy run · 5 km/.test(await page.locator('[data-today-adjusted]').innerText()) && /Tempo · 8 km/.test(await today.innerText()))
await page.goto(`${BASE}/#training/plan`)
await openDay(page, '[data-workout="quality"]')
await page.locator('[data-adjusted]').waitFor()
check('jadwal: sesi ditandai disesuaikan + alasannya', /Disesuaikan: Easy run · 5 km · Lelah 4\/5/.test(await page.locator('[data-adjusted]').innerText()))

// 5) Nyeri 6/10 → kembali ke rencana → saran istirahat (prioritas nyeri) → status "Disesuaikan"
await page.goto(`${BASE}/#dashboard/checkin`)
await page.locator('[data-checkin-form]').waitFor()
await page.locator('[data-add-pain]').click()
await page.locator('[data-area="knee"]').click()
await page.locator('[data-pain-entry="knee:L"] [data-pain-score]').fill('6')
await page.getByRole('button', { name: 'Simpan check-in' }).click()
await page.locator('[data-checkin-form]').waitFor({ state: 'detached' })
await page.locator('[data-adjust-undo]').click()
await page.locator('[data-adjust-suggestion="rest"]').waitFor()
const rest = await page.locator('[data-adjust-suggestion]').innerText()
check('nyeri 6/10 → saran istirahat / tanpa benturan + kapan ke dokter', /Istirahat \/ latihan tanpa benturan/.test(rest) && /Nyeri lutut kiri 6\/10/.test(rest) && /dokter atau fisioterapis/.test(rest))
await page.locator('[data-adjust-apply]').click()
await page.goto(`${BASE}/#training/plan`)
await page.locator('[data-days] [data-compact-row][data-workout="quality"]').waitFor()
check('jadwal: status "Disesuaikan" (bukan terlewat)', (await page.locator('[data-days] [data-compact-row][data-workout="quality"]').getAttribute('data-status')) === 'adjusted')
await openDay(page, '[data-workout="quality"]')
check('popup: tanda disesuaikan', (await page.locator('[data-day-sheet] [data-adjusted]').count()) === 1)
await closeDay(page)

// 6) Sepatu
await page.goto(`${BASE}/#runs/import`)
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/strava/monthly-6m.csv')])
await page.locator('[data-import-report]').waitFor()
await page.goto(`${BASE}/#runs`)
await page.locator('[data-shoes]').waitFor()
check('kartu sepatu kosong: ajakan mencatat', /Catat sepatu lari/.test(await page.locator('[data-shoes]').innerText()))
await page.locator('[data-shoe-add]').click()
await page.locator('[data-shoe-field="name"]').fill('Daily A')
await page.locator('[data-shoe-field="startDate"]').fill('2026-09-01')
await page.locator('[data-shoe-field="startKm"]').fill('300')
check('sepatu pertama otomatis default', await page.locator('[data-shoe-default]').isChecked())
await page.getByRole('button', { name: 'Simpan sepatu' }).click()
await page.locator('[data-shoe="Daily A"]').waitFor()
const kmText = await page.locator('[data-shoe="Daily A"] [data-shoe-km]').innerText()
const total = Number(kmText.split('/')[0].replace(/\./g, '').trim())
const expected = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const g = r.result.transaction('activities').objectStore('activities').getAll()
    g.onsuccess = () => { r.result.close(); res(Math.round(300 + g.result.filter((a) => a.date >= '2026-09-01').reduce((s, a) => s + (a.distanceKm ?? 0), 0))) }
  }
}))
check('km = 300 awal + lari sejak 1 Sep', total === expected, `${kmText} vs ${expected}`)
await page.locator('[data-shoes]').locator('xpath=ancestor::section').screenshot({ path: `${outDir}/sepatu.png` })
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-readiness]').waitFor()
await tapMenu(page, '[data-insight-icon]')
await page.locator('[data-insight-sheet]').waitFor()
const shoeIns = page.locator('[data-insight^="shoe-"]')
check('insight sepatu (≥ 85% batas) di Beranda', total >= 595 ? (await shoeIns.count()) === 1 && /Daily A/.test(await shoeIns.innerText()) : (await shoeIns.count()) === 0, `${total} km`)

// 7) Detail lari: pilih "Tanpa sepatu" → km sepatu berkurang
const runId = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const g = r.result.transaction('activities').objectStore('activities').getAll()
    g.onsuccess = () => { r.result.close(); res(g.result.filter((a) => a.date >= '2026-09-01').sort((a, b) => b.date.localeCompare(a.date))[0].id) }
  }
}))
await page.goto(`${BASE}/#runs/${runId}`)
await page.locator('[data-shoe-picker]').waitFor()
check('detail lari: otomatis ke Daily A', /Daily A/.test(await page.locator('[data-shoe-effective]').innerText()))
await page.locator('[data-shoe-picker]').selectOption('__none')
await page.locator('[data-shoe-effective]', { hasText: 'tidak dihitung' }).waitFor()
await page.goto(`${BASE}/#runs`)
await page.locator('[data-shoe="Daily A"]').waitFor()
const after = Number((await page.locator('[data-shoe="Daily A"] [data-shoe-km]').innerText()).split('/')[0].replace(/\./g, '').trim())
check('"Tanpa sepatu" mengurangi km sepatu', after < total, `${total} → ${after}`)

// 8) Cadangan berisi sepatu & keputusan penyesuaian
await page.goto(`${BASE}/#settings`)
const dl = page.waitForEvent('download')
await page.getByRole('button', { name: 'Export JSON' }).click()
const json = JSON.parse(readFileSync(await (await dl).path(), 'utf8'))
check('cadangan: 1 sepatu, pilihan per lari, keputusan penyesuaian', json.counts.shoes === 1 && json.data.activities.some((a) => a.shoeId === null) && json.data.planWorkouts.some((w) => w.adjustment?.decision === 'applied' && w.adjustment.to === 'rest'))

// 9) 360 px
await page.setViewportSize({ width: 360, height: 780 })
for (const h of ['#dashboard', '#runs', '#training/plan']) {
  await page.goto(`${BASE}/${h}`)
  await page.waitForTimeout(400)
  check(`360px ${h}: tanpa overflow horizontal`, (await page.evaluate(() => document.documentElement.scrollWidth)) <= 360)
}

check('tanpa error konsol', errors.length === 0, errors.join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lolos`)
process.exit(pass === results.length ? 0 : 1)
