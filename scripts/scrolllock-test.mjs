/**
 * Uji end-to-end 0.11.17 — halaman tidak boleh tertinggal terkunci (tidak bisa digulir) setelah lembar ditutup.
 * Data sintetis. Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/scrolllock-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/scrolllock'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } })
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-24T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const ov = () => page.evaluate(() => document.body.style.overflow)
/** gulir sungguhan dengan roda di tengah layar; true bila halaman bergerak */
const scrolls = async () => {
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.mouse.move(200, 500)
  await page.mouse.wheel(0, 600)
  await page.waitForTimeout(400)
  return page.evaluate(() => window.scrollY > 0)
}

await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-readiness]').waitFor()
await page.waitForTimeout(800)
check('Beranda bisa digulir', await scrolls())

// lembar biasa: terkunci saat terbuka, terbuka lagi saat ditutup
await page.evaluate(() => window.scrollTo(0, 0))
await page.locator('[data-header-menu]').click()
await page.locator('[data-header-menu-progress]').click()
await page.getByRole('dialog').first().waitFor()
check('lembar terbuka → halaman terkunci', (await ov()) === 'hidden')
await page.keyboard.press('Escape')
await page.getByRole('dialog').waitFor({ state: 'detached' })
check('lembar ditutup → terbuka lagi & bisa digulir', (await ov()) === '' && (await scrolls()))

// lembar ditutup dengan Back
await page.evaluate(() => window.scrollTo(0, 0))
await page.locator('[data-header-menu]').click()
await page.locator('[data-header-menu-progress]').click()
await page.getByRole('dialog').first().waitFor()
await page.goto(`${BASE}/#runs`)
await page.waitForTimeout(800)
await page.keyboard.press('Escape')
await page.waitForTimeout(400)
check('pindah halaman lalu tutup lembar → bisa digulir', (await ov()) === '', await ov())

// jaring pengaman: kunci tertinggal tanpa lembar terbuka → dibuka saat pindah halaman
for (const route of ['#runs/history', '#training/plan', '#dashboard']) {
  await page.evaluate(() => (document.body.style.overflow = 'hidden'))
  await page.goto(`${BASE}/${route}`)
  await page.waitForTimeout(700)
  check(`kunci tertinggal dibuka setelah pindah ke ${route}`, (await ov()) === '' && (route !== '#dashboard' || (await scrolls())), await ov())
}
// jaring pengaman tidak membuka kunci lembar yang masih terbuka
await page.locator('[data-header-menu]').click()
await page.locator('[data-header-menu-progress]').click()
await page.getByRole('dialog').first().waitFor()
await page.evaluate(() => (location.hash = '#dashboard?x'))
await page.waitForTimeout(700)
const stillOpen = await page.getByRole('dialog').count()
check('lembar masih terbuka → tetap terkunci', stillOpen === 0 || (await ov()) === 'hidden', `dialog ${stillOpen}, overflow "${await ov()}"`)
await page.keyboard.press('Escape')

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
