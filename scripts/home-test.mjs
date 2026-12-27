/**
 * Uji end-to-end Phase 8 tahap 6B (Beranda insight) — Pixel 7, jam dipatok 16 Des 2026.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`; fixture: python3 -I scripts/make-monthly-fixture.py
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/home-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

// 11D: Progres bulanan tersembunyi bawaan — tampilkan semua kartu untuk uji ini
const showAllCards = (p) => p.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction('settings', 'readwrite')
    tx.objectStore('settings').put({ id: 'homeLayout', key: 'homeLayout', value: { order: ['race', 'tiles', 'calendar', 'today', 'dash', 'family', 'volume', 'zones', 'weekly', 'fitness', 'month'], hidden: [] } })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/home'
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

// 1) Beranda kosong → langkah awal
await page.goto(`${BASE}/`)
await page.locator('[data-home-start]').waitFor()
check('data kosong: kartu "Mulai di sini" 2 langkah (tanpa video)', (await page.locator('[data-home-start] li').count()) === 2)
await tapMenu(page, '[data-insight-icon]')
await page.locator('[data-insight-sheet]').waitFor()
check('data kosong: tanpa insight karangan', (await page.locator('[data-home-insights-empty]').count()) === 1 && (await page.locator('[data-home-week]').count()) === 0)
await page.keyboard.press('Escape')
check('Beranda tanpa kartu teknik video & kesiapan offline', (await page.locator('[data-home-video-empty], [data-dashboard-latest]').count()) === 0 && (await page.locator('[data-offline-compact]').count()) === 0)
await page.locator('[data-home-start] a').first().click()
await page.getByRole('heading', { level: 1, name: 'Lari' }).waitFor()
await page.waitForFunction(() => document.querySelectorAll('[role="dialog"]').length === 1, null, { timeout: 3000 }).catch(() => {})
check('langkah 1 → halaman Lari + panduan import terbuka', page.url().endsWith('#runs/import') && (await page.getByRole('dialog').count()) === 1)

// 2) Import 6 bulan sintetis
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/strava/monthly-6m.csv')])
await page.locator('[data-import-report]').waitFor()
await showAllCards(page)
await page.goto(`${BASE}/#dashboard`)
await page.reload()
await page.locator('[data-home-week]').waitFor()
await tapMenu(page, '[data-insight-icon]')
await page.locator('[data-insight-sheet]').waitFor()
const ids = await page.locator('[data-insight]').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-insight')}:${e.getAttribute('data-tone')}`))
check('insight: volume November naik tajam (peringatan) paling atas', ids[0] === 'month-load:warn', ids.join(', '))
check('insight: aerobic base November meningkat', ids.includes('month-aerobic:ok'))
check('insight: data terakhir > 7 hari → ajakan import', ids.includes('stale:info'))
check('insight peringatan punya saran', (await page.locator('[data-insight="month-load"] [data-advice]').count()) === 1)
check('tidak ada insight keyakinan rendah', (await page.locator('[data-insight][data-confidence="low"]').count()) === 0)
await page.keyboard.press('Escape')
check('kartu minggu ini + baris kondisi lari di dalam Volume lari (14S)', (await page.locator('[data-home-week]').count()) === 1 && /km/.test(await page.locator('[data-home-card="volume"] [data-home-fitness]').innerText()) && (await page.locator('[data-home-card="volume"] [data-volume-bar]').count()) === 12)
check('kartu progres November: naik tajam', /November 2026/i.test(await page.locator('[data-home-month]').locator('xpath=ancestor::section').innerText()) && /Naik tajam/.test(await page.locator('[data-home-month]').innerText()))
const order = await page.evaluate(() => ['[data-calendar]', '[data-home-week]', '[data-home-fitness]', '[data-home-month]'].map((q) => { const el = document.querySelector(q); return el ? el.getBoundingClientRect().top + window.scrollY : -1 }))
// 10I: Volume lari — Bulanan & Tahunan dalam satu kartu
await page.locator('[data-volume-tab="month"]').click()
const mk = page.locator('[data-home-monthly-km]')
check('Volume › Bulanan: bulan berjalan + 12 bulan', (await mk.count()) === 1 && (await page.locator('[data-home-week]').count()) === 0 && /km/.test(await mk.locator('[data-month-km]').innerText()) && (await mk.locator('[data-volume-bar]').count()) === 12 && /km vs Nov/.test(await mk.innerText()) && /Nov s\.d\. tgl/.test(await mk.innerText()), (await mk.innerText()).replace(/\n/g, ' | '))
await page.locator('[data-volume-tab="week"]').click()
check('Beranda tanpa kartu kesiapan, prediksi lomba & strength', (await page.locator('section[data-home-readiness], [data-home-prediction], [data-home-strength]').count()) === 0)
check('urutan Beranda: kalender → volume → kondisi lari → progres', order.every((y, i) => y >= 0 && (i === 0 || y > order[i - 1])), order.map(Math.round).join(','))
check('tanpa program: tidak ada hitung mundur', (await page.locator('[data-home-race]').count()) === 0 && (await page.locator('[data-home-start]').count()) === 0)
await page.screenshot({ path: `${outDir}/beranda-data.png`, fullPage: true })

// 3) Program aktif (disuntik ke IndexedDB): lomba, sesi terlewat
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['trainingPlans', 'planWorkouts'], 'readwrite')
    tx.objectStore('trainingPlans').put({ id: 'p-home', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'r1', name: '10K April', date: '2027-04-04', distanceKm: 10, targetSec: null }], settings: { runDays: [0, 2, 5], longRunDay: 5, strengthPerWeek: 2, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 22, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
    const w = (id, date, kind, title, km) => tx.objectStore('planWorkouts').put({ id, planId: 'p-home', date, week: '2026-12-14', phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: null, effort: 'santai', description: '', key: kind !== 'easy', strengthTemplateId: null, status: 'planned' })
    w('h-1', '2026-12-14', 'easy', 'Easy run', 6)
    w('h-2', '2026-12-16', 'easy', 'Easy run', 6)
    w('h-3', '2026-12-19', 'long', 'Long run', 12)
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.reload()
await page.locator('[data-home-race]').waitFor()
check('hitung mundur lomba: 10K April 109 hari lagi', /10K April/.test(await page.locator('[data-home-race]').innerText()) && /109 hari lagi/.test(await page.locator('[data-home-race]').innerText()))
check('minggu ini: 0 km · 0% dari 24 km rencana', /0% dari 24 km rencana program/.test(await page.locator('[data-home-week]').innerText()))
await tapMenu(page, '[data-insight-icon]')
await page.locator('[data-insight-sheet]').waitFor()
check('insight: 1 sesi terlewat', /1 sesi terlewat/.test(await page.locator('[data-insight="plan-missed"]').innerText()))
await page.keyboard.press('Escape')
check('latihan hari ini dari program', /Easy run/.test(await page.locator('[data-today-card]').innerText()))
check('kartu strength tidak ada di Beranda', (await page.locator('[data-home-strength]').count()) === 0)
await page.screenshot({ path: `${outDir}/beranda-program.png`, fullPage: true })

// 4) Insight dapat diketuk → halaman detail
await tapMenu(page, '[data-insight-icon]')
await page.locator('[data-insight-sheet]').waitFor()
await page.locator('[data-insight="month-load"] a').click()
await page.locator('[data-monthly]').waitFor()
check('ketuk insight volume → Lari › Progres › Laporan bulanan', page.url().endsWith('#runs/progress/monthly'))

await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-week]').waitFor()
check('kesiapan offline pindah ke tab Video; status Online tidak memakan tempat', (await page.locator('[data-offline-compact]').count()) === 0 && (await page.getByText('Online', { exact: true }).count()) === 0)
await page.setViewportSize({ width: 360, height: 780 })
check('tanpa overflow horizontal di 360 px', await page.evaluate(() => document.documentElement.scrollWidth <= 360))
check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
