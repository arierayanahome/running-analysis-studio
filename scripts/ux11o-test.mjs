/**
 * Uji end-to-end Phase 11O: ketuk baris kartu Progres → grafik Mingguan/Bulanan per angka.
 * Data sintetis (tests/fixtures: monthly-6m.csv + GPX).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ux11o-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { openProgress } from './lib/menu.mjs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/ux11o'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ').trim()
const errors = []
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/strava/monthly-6m.csv'), resolve('tests/fixtures/gpx/zepp-easy-run.gpx'), resolve('tests/fixtures/gpx/zepp-fartlek.gpx'), resolve('tests/fixtures/gpx/zepp-long-run.gpx')])
await page.locator('[data-import-report]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction('settings', 'readwrite')
    tx.objectStore('settings').put({ id: 'homeLayout', key: 'homeLayout', value: { order: ['dash'], hidden: [] } })
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.goto(`${BASE}/`)
await page.reload()
const dash = page.locator('[data-progress-dash]')
await openProgress(page)
check('keterangan: ketuk baris untuk grafik', /ketuk baris untuk grafik/.test(await txt(dash.locator('[data-dash-basis]'))))
const ids = await dash.locator('[data-dash-open]').evaluateAll((els) => els.map((e) => e.getAttribute('data-dash-open')))
check('semua baris bisa diketuk', ids.length >= 4, ids.join(','))

const sheet = page.locator('[data-trend]')
const open = async (id) => {
  await dash.locator(`[data-dash-open="${id}"]`).click()
  await sheet.waitFor()
  await sheet.locator('[data-trend-table]').or(sheet.locator('[data-trend-empty]')).first().waitFor()
}
const close = async () => {
  await page.keyboard.press('Escape')
  await sheet.waitFor({ state: 'detached' })
}

// VDOT bulanan: 12 baris, nilai terakhir = angka kartu
const vdotCard = (await txt(dash.locator('[data-dash-metric="vdot"]'))).match(/VDOT (\d+,\d)/)?.[1]
await open('vdot')
check('VDOT: bawaan Bulanan, 12 baris', (await sheet.getAttribute('data-trend-grain')) === 'month' && (await sheet.locator('[data-trend-row]').count()) === 12)
const last = await sheet.locator('[data-trend-row="2026-12"] [data-trend-value]').innerText()
check('VDOT: titik bulan berjalan = angka di kartu', last === vdotCard, `${last} vs ${vdotCard}`)
check('VDOT: grafik + ringkasan arah', (await sheet.locator('[data-trend-chart] [data-trend-dot]').count()) >= 2 && /dalam \d+ bulan|Tetap|Belum cukup/.test(await txt(sheet.locator('[data-trend-summary]'))), await txt(sheet.locator('[data-trend-summary]')))
await sheet.screenshot({ path: `${outDir}/vdot-month.png` })
await sheet.locator('[data-trend-grain-opt="week"]').click()
await page.waitForFunction(() => document.querySelector('[data-trend]')?.getAttribute('data-trend-grain') === 'week' && document.querySelector('[data-trend-row="2026-12-14"]'))
check('VDOT: Mingguan 12 minggu, minggu berjalan 14 Des', (await sheet.locator('[data-trend-row]').count()) === 12 && /Mg 14 Des ?\(berjalan\)/.test(await txt(sheet.locator('[data-trend-row="2026-12-14"]'))))
await sheet.screenshot({ path: `${outDir}/vdot-week.png` })
await close()

if (ids.includes('cad')) {
  await open('cad')
  check('Cadence: pita patokan 170–180', (await sheet.locator('[data-trend-ref="band"]').count()) === 1)
  check('Cadence: jumlah lari per bulan ditampilkan', /\d+ lari/.test(await txt(sheet.locator('[data-trend-row="2026-12"]'))), await txt(sheet.locator('[data-trend-row="2026-12"]')))
  await close()
}
if (ids.includes('hr')) {
  const hrCard = (await txt(dash.locator('[data-dash-metric="hr"]'))).match(/(\d+) bpm/)?.[1]
  await open('hr')
  const v = await sheet.locator('[data-trend-row="2026-12"] [data-trend-value]').getAttribute('data-trend-value')
  check('HR rata-rata: bulan berjalan = angka di kartu', v === hrCard, `${v} vs ${hrCard}`)
  await close()
}
if (ids.includes('p5')) {
  await open('p5')
  check('Prediksi 5K: format waktu', /\d+:\d{2}/.test(await sheet.locator('[data-trend-row="2026-12"] [data-trend-value]').innerText()))
  await sheet.screenshot({ path: `${outDir}/p5.png` })
  await close()
}

check('tanpa error halaman', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} ${ok === results.length ? 'lulus' : 'GAGAL'}`)
process.exit(ok === results.length ? 0 : 1)
