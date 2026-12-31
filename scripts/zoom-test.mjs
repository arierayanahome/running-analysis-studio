/**
 * Uji end-to-end 0.11.29 — audit 31 Des nomor 15: zoom (cubit) dibuka lagi.
 * Begitu zoom diizinkan, Chrome Android mengecilkan halaman yang lebih lebar dari layar. Uji ini memastikan
 * halaman utama tidak lebih lebar dari layar (412 dan 360 dp), skala awal tetap 1, dan ketuk-dua-kali tetap tanpa zoom.
 * Data tiruan (GPX di tests/fixtures).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/zoom-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/zoom')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const errors = []
const browser = await chromium.launch()
const ROUTES = ['#dashboard', '#runs', '#training', '#training/plan', '#training/strength', '#training/journal', '#history', '#analysis', '#settings', '#coach', '#health']

for (const [label, dev] of [['Pixel 7 (412 dp)', devices['Pixel 7']], ['HP sempit (360 dp)', { ...devices['Galaxy S9+'], viewport: { width: 360, height: 740 } }]]) {
  const context = await browser.newContext({ ...dev, timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
  await page.goto(`${BASE}/#runs`)
  if (label.startsWith('Pixel')) {
    const vp = await page.locator('meta[name="viewport"]').getAttribute('content')
    check('viewport: zoom diizinkan (tanpa user-scalable=no / maximum-scale)', !/user-scalable\s*=\s*no/.test(vp) && !/maximum-scale/.test(vp), vp)
    check('ketuk-dua-kali tetap tanpa zoom (touch-action: manipulation)', (await page.evaluate(() => getComputedStyle(document.documentElement).touchAction)) === 'manipulation')
  }
  await page.getByTestId('activity-input').setInputFiles(['zepp-easy-run', 'zepp-fartlek', 'zepp-long-run'].map((n) => resolve(`tests/fixtures/gpx/${n}.gpx`)))
  await page.locator('[data-import-report]').waitFor({ timeout: 20000 })
  const wide = []
  for (const r of ROUTES) {
    await page.goto(`${BASE}/${r}`)
    await page.waitForTimeout(700)
    // halaman yang terlalu lebar membuat Chrome melebarkan layout viewport (innerWidth > lebar layar)
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth, scale: window.visualViewport?.scale ?? 1 }))
    const W = dev.viewport.width
    if (m.w !== W || m.sw > W + 1 || Math.abs(m.scale - 1) > 0.01) wide.push(`${r} lebar ${m.sw}, layout ${m.w}/${W}, skala ${m.scale}`)
  }
  check(`${label}: ${ROUTES.length} halaman tidak lebih lebar dari layar, skala awal 1`, wide.length === 0, wide.join(' | '))
  await page.goto(`${BASE}/#dashboard`)
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${outDir}/${label.startsWith('Pixel') ? 'pixel7' : 'sempit'}.png` })
  await context.close()
}

check('tanpa error halaman', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
