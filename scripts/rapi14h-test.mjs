/**
 * Uji end-to-end Paket H (kartu Progres lari pindah ke menu header → lembar; versi aplikasi di bawah menu) — Pixel 7.
 * Data sintetis (fixture Strava/GPX repo). Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/rapi14h-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/rapi14h'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 2, timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const menu = page.locator('[data-header-menu]')
const row = page.locator('[data-header-menu-progress]')
const sheet = page.locator('[data-progress-sheet]')

// 1) tanpa data: baris menu tetap ada, lembar memberi petunjuk import
await page.goto(`${BASE}/#dashboard`)
await menu.click()
check('menu: "Progres lari" di kelompok Progres, setelah Peta latihan', await page.locator('[data-header-menu-panel] > button').evaluateAll((els) => { const t = els.map((e) => e.textContent ?? ''); const i = t.findIndex((x) => /Progres lari/.test(x)); return i > 0 && /Peta latihan/.test(t[i - 1]) }))
const ver = await page.locator('[data-header-menu-version]').innerText()
check('menu: versi aplikasi di paling bawah', new RegExp(`^Versi ${version.replace(/\./g, '\\.')} · build \\S+$`).test(ver) && (await page.locator('[data-header-menu-panel] > *').last().getAttribute('data-header-menu-version')) !== null, ver)
check('versi bukan tombol / tautan', (await page.locator('[data-header-menu-version]').evaluate((e) => e.tagName)) === 'P')
await page.screenshot({ path: `${outDir}/menu.png` })
await row.click()
await sheet.waitFor()
check('tanpa data: lembar berisi petunjuk import', (await page.locator('[data-progress-sheet-empty]').count()) === 1 && (await page.locator('[data-progress-dash]').count()) === 0)
await page.keyboard.press('Escape')
await sheet.waitFor({ state: 'detached' })

// 2) data sintetis → Beranda tanpa kartu, lembar berisi kartu lengkap
await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/strava/monthly-6m.csv'), resolve('tests/fixtures/gpx/zepp-easy-run.gpx'), resolve('tests/fixtures/gpx/zepp-fartlek.gpx')])
await page.locator('[data-import-report]').waitFor()
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-card]').first().waitFor()
await page.waitForTimeout(500)
check('Beranda Lengkap: tanpa kartu Progres lari', (await page.locator('main [data-progress-dash], main [data-home-card="dash"]').count()) === 0)
await menu.click()
await row.click()
await page.locator('[data-progress-dash]').waitFor()
const body = page.locator('[data-progress-sheet-body]')
check('lembar: judul Progres Des vs Nov + Detail', /Progres Des vs Nov/i.test(await body.innerText()) && (await body.locator('a[href="#runs/progress"]').count()) === 1)
check('lembar: km + batang 6 bulan', /\d+ km/.test(await page.locator('[data-dash-km]').innerText()) && (await page.locator('[data-dash-mileage] [role="img"]').count()) === 1)
const metrics = await page.locator('[data-dash-metric]').count()
check('lembar: metrik + minggu ini 7 hari', metrics >= 2 && (await page.locator('[data-dash-day]').count()) === 7, `${metrics} metrik`)
check('menu tertutup saat lembar terbuka', !(await page.locator('[data-header-menu-panel]').isVisible()))
await page.screenshot({ path: `${outDir}/lembar-progres.png` })

// 3) ketuk metrik → grafik tren di atas lembar; Escape menutup tren saja, lalu lembar
await page.locator('[data-dash-open]').first().click()
await page.locator('[data-trend]').waitFor()
check('ketuk metrik → grafik tren terbuka', true)
await page.screenshot({ path: `${outDir}/tren.png` })
await page.keyboard.press('Escape')
await page.locator('[data-trend]').waitFor({ state: 'detached' })
check('Escape: grafik tren tertutup, lembar Progres tetap', await page.locator('[data-progress-dash]').isVisible())
await page.keyboard.press('Escape')
await sheet.waitFor({ state: 'detached' })
check('Escape kedua: lembar Progres tertutup', (await page.locator('[data-progress-dash]').count()) === 0)

// 4) Atur Beranda tanpa Progres lari; tata letak lama dengan 'dash' tetap terbaca
await page.goto(`${BASE}/#dashboard/layout`)
await page.getByText('Progres bulanan').first().waitFor()
check('Atur Beranda: tanpa "Progres lari"', !/Progres lari/.test(await page.locator('main').innerText()))
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction('settings', 'readwrite')
    tx.objectStore('settings').put({ id: 'homeLayout', key: 'homeLayout', value: { order: ['dash', 'family', 'race', 'tiles', 'calendar', 'today', 'challenge', 'volume', 'zones', 'weekly', 'fitness', 'month'], hidden: ['zones'] } })
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.goto(`${BASE}/#dashboard`)
await page.reload()
await page.locator('[data-home-card]').first().waitFor()
await page.waitForTimeout(400)
const ids = await page.locator('[data-home-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-home-card')))
check('tata letak lama berisi Progres lari: kartu lain tampil, urutan tetap', ids[0] === 'family' && !ids.includes('dash') && !ids.includes('zones'), ids.join(','))

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
