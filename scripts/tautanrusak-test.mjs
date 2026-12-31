/**
 * Uji end-to-end 0.11.27 (audit 31 Des, nomor 6): tautan rusak tidak membuat aplikasi gagal tampil.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/tautanrusak-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/tautanrusak')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

// dibuka langsung dari tautan rusak
await page.goto(`${BASE}/#runs/100%`)
const home = page.locator('[data-home-view]').first()
const shown = await home.waitFor({ timeout: 20000 }).then(() => true, () => false)
check('buka "#runs/100%" → Beranda tampil', shown)
await page.screenshot({ path: `${outDir}/a-tautan-rusak.png` })
check('tanpa URIError', !errors.some((e) => /URIError|URI malformed/.test(e)), errors.slice(0, 2).join(' | '))

// tautan rusak saat aplikasi sudah terbuka, lalu tautan normal tetap jalan
await page.goto(`${BASE}/#runs`)
await page.waitForTimeout(800)
await page.evaluate(() => (window.location.hash = '#history/%E2%82'))
await page.waitForTimeout(800)
check('hash rusak saat aplikasi terbuka → Beranda', (await page.locator('[data-home-view]').count()) > 0)
await page.evaluate(() => (window.location.hash = '#runs'))
await page.getByTestId('activity-input').waitFor({ state: 'attached', timeout: 10000 }).then(() => check('tautan normal sesudahnya tetap jalan', true), () => check('tautan normal sesudahnya tetap jalan', false))
check('tanpa error halaman', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
