/**
 * Smoke test PWA di Chromium dengan emulasi Android (Pixel 7).
 * Prasyarat: `npm run build`, lalu `npm run preview -- --port 4173` berjalan.
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/smoke-test.mjs [outDir]
 *
 * Memeriksa: setiap halaman tampil tanpa error konsol, manifest valid,
 * service worker aktif, dan aplikasi dapat dibuka ulang dalam mode OFFLINE.
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/smoke'
mkdirSync(outDir, { recursive: true })

const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'] })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))

// 1. Halaman & screenshot
const routes = [
  ['dashboard', '#/', /^Hi, /],
  ['runs', '#/runs', 'Lari'],
  ['analysis', '#/analysis', 'Analisa video baru'],
  ['history', '#/history', 'Analisa video'],
  ['training', '#/training', 'Latihan'],
  ['settings', '#/settings', 'Setelan'],
]
await page.goto(BASE + '/#/settings')
// Kunjungan pertama: tanpa reload, SW harus mengambil alih & readiness app shell menjadi siap (Setelan › Lanjutan).
await page.locator('[data-settings-advanced] > summary').click()
await page.getByText('Aplikasi offline · AI belum').waitFor({ timeout: 10000 })
check('kunjungan pertama: app shell siap offline tanpa reload', true)
for (const [name, hash, heading] of routes) {
  await page.goto(`${BASE}/${hash}`)
  await page.getByRole('heading', { level: 1, name: heading }).waitFor({ timeout: 5000 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: true })
  check(`halaman ${name} tampil`, true)
}

// 2. Navigasi bawah: Beranda · Lari · ＋ · Latihan · Video
await page.goto(`${BASE}/#/`)
const nav = page.getByRole('navigation', { name: 'Navigasi utama' })
check('navigasi bawah: 4 tab + tombol aksi cepat', (await nav.getByRole('link').allInnerTexts()).join() === 'Beranda,Lari,Latihan,Video' && (await nav.getByRole('button', { name: 'Aksi cepat' }).count()) === 1)
await nav.getByRole('link', { name: 'Video' }).click()
await page.getByRole('heading', { level: 1, name: 'Analisa video' }).waitFor()
check('tab Video → satu halaman riwayat + tombol Analisa video baru (11C)', page.url().endsWith('#history') && (await page.locator('[data-new-analysis]').count()) === 1 && (await page.locator('[data-video-nav]').count()) === 0)
await page.locator('[data-new-analysis]').click()
await page.getByRole('heading', { level: 1, name: 'Analisa video baru' }).waitFor()
check('Analisa video baru: tab Video tetap aktif + tombol kembali', (await nav.getByRole('link', { name: 'Video' }).getAttribute('aria-current')) === 'page' && (await page.locator('[data-analysis-back]').count()) === 1)
await nav.getByRole('link', { name: 'Lari' }).click()
await page.getByRole('heading', { level: 1, name: 'Lari' }).waitFor()
check('tab Lari → halaman Lari', page.url().endsWith('#runs'))
await nav.getByRole('button', { name: 'Aksi cepat' }).click()
check('aksi cepat: 5 pilihan utama (badminton & video keluar dari ＋)', (await page.locator('[data-quick-action]').count()) === 5 && (await page.locator('[data-quick-action="Kesehatan"]').count()) === 0 && (await page.locator('[data-quick-action="Metronom"]').count()) === 0)
await page.locator('[data-quick-action="Catat strength"]').click()
await page.getByRole('tab', { name: 'Strength' }).waitFor()
check('aksi cepat → Catat strength', page.url().endsWith('#training/strength') && (await page.getByRole('tab', { name: 'Strength' }).getAttribute('aria-selected')) === 'true')
await page.goto(`${BASE}/#/`)
await tapMenu(page, '[data-settings-link]')
await page.getByRole('heading', { level: 1, name: 'Setelan' }).waitFor()
check('Setelan dari ikon di Beranda', page.url().endsWith('#settings'))

// 3. Manifest
const manifest = await page.evaluate(async () => {
  const href = document.querySelector('link[rel="manifest"]')?.getAttribute('href')
  if (!href) return null
  return (await fetch(href)).json()
})
const sizes = (manifest?.icons ?? []).map((i) => `${i.sizes}/${i.purpose}`)
check(
  'manifest installable (name, start_url, standalone, ikon 192 & 512, maskable)',
  !!manifest && manifest.display === 'standalone' && !!manifest.start_url &&
    sizes.includes('192x192/any') && sizes.includes('512x512/any') && sizes.includes('512x512/maskable'),
  sizes.join(', '),
)

// 4. Service worker aktif & mengontrol halaman
await page.evaluate(() => navigator.serviceWorker.ready)
await page.reload()
const controlled = await page.evaluate(() => navigator.serviceWorker.controller !== null)
check('service worker mengontrol halaman', controlled)

// 5. Offline Readiness jujur
await page.goto(`${BASE}/#/settings`)
// 11B: status offline ada di Setelan › Lanjutan (terlipat)
await page.locator('[data-settings-advanced] > summary').click()
await page.getByText('Aplikasi offline · AI belum').waitFor({ timeout: 5000 })
check('readiness: app shell siap, AI ditandai belum terpasang', true)

// 6. Offline reload
await context.setOffline(true)
await page.goto(`${BASE}/#/`)
await page.getByRole('heading', { level: 1, name: /^Hi, / }).waitFor({ timeout: 5000 })
await page.locator('[data-offline]').waitFor()
await page.screenshot({ path: `${outDir}/dashboard-offline.png`, fullPage: true })
check('aplikasi terbuka saat OFFLINE', true)
await page.goto(`${BASE}/#/training/journal`)
await page.getByRole('heading', { level: 1, name: 'Latihan' }).waitFor({ timeout: 5000 })
check('halaman lazy-load terbuka saat OFFLINE', true)
await context.setOffline(false)

// 7. Tidak ada overflow horizontal di layar sempit (360px)
const narrow = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })
await narrow.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const np = await narrow.newPage()
let overflow = []
for (const [, hash] of routes) {
  await np.goto(`${BASE}/${hash}`)
  await np.waitForTimeout(300)
  const w = await np.evaluate(() => document.documentElement.scrollWidth)
  if (w > 360) overflow.push(`${hash}:${w}px`)
}
check('tanpa overflow horizontal pada 360px', overflow.length === 0, overflow.join(' '))

check('tanpa error konsol', errors.length === 0, errors.join(' | '))

await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} lulus`)
process.exit(failed.length ? 1 : 0)
