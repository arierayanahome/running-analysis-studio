/**
 * Uji end-to-end Phase 10P: "hari ini" ikut berganti tanpa menutup app (PWA tidur di background),
 * lari yang diimpor setelah lewat tengah malam langsung terhitung, dan tombol ↻ di header.
 * Data sintetis (fixture GPX). Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/today-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/today'
mkdirSync(outDir, { recursive: true })
const fx = (n) => fileURLToPath(new URL(`../tests/fixtures/gpx/${n}`, import.meta.url))
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

// App dibuka Kamis malam 10 Des 2026
await page.clock.install({ time: new Date('2026-12-10T21:00:00+07:00') })
await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
const date = () => page.locator('[data-header-date]').first().innerText()
const header = async () => (await page.locator('[data-app-header]').innerText()).replace(/\s+/g, ' ')
check('awal: header Kamis, 10 Des', /Kamis, 10 Des 2026/.test(await date()))

// 1. Lewat tengah malam saat app terbuka → timer tengah malam
await page.clock.runFor(3 * 3600 * 1000 + 5000)
await page.waitForFunction(() => /11 Des/.test(document.querySelector('[data-header-date]')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {})
check('app terbuka melewati tengah malam → header ganti ke Jumat, 11 Des', /Jumat, 11 Des 2026/.test(await date()), await date())

// 2. App "tidur" lalu dibuka lagi besok paginya → visibilitychange
await page.clock.setSystemTime(new Date('2026-12-12T06:30:00+07:00'))
await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
await page.waitForFunction(() => /12 Des/.test(document.querySelector('[data-header-date]')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {})
check('app kembali dari background di hari berikutnya → header Sabtu, 12 Des', /Sabtu, 12 Des 2026/.test(await date()), await date())

// Lari Sabtu pagi diimpor tanpa menutup app → langsung terhitung
const gpx = (await import('node:fs')).readFileSync(fx('zepp-easy-run.gpx'), 'utf8').replaceAll('2026-12-10T', '2026-12-11T') // 11 Des 22:00Z = 12 Des 05:00 WIB
const tmp = `${outDir}/sabtu-pagi.gpx`
;(await import('node:fs')).writeFileSync(tmp, gpx)
await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').setInputFiles(tmp)
await page.getByText(/1 lari baru ditambahkan/).waitFor({ timeout: 15000 })
await page.goto(`${BASE}/#dashboard`)
await page.waitForFunction(() => /1 hari lari/.test(document.querySelector('[data-app-header]')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {})
check('lari hari ini (12 Des) langsung masuk total header', /1 hari lari · 5 km/.test(await header()), (await header()).slice(0, 90))
const vol = (await page.locator('main').innerText()).replace(/\s+/g, ' ')
check('Volume minggu ini menghitung lari hari ini', /Minggu ini · 7 Des–13 Des 5 km 1 lari/.test(vol), (vol.match(/Minggu ini[^·]*·[^L]*/) ?? [''])[0])

// 3. Jam berganti hari tanpa event apa pun → aplikasi dibuka lagi (focus) — Paket F: tombol ↻ dihapus
await page.clock.setSystemTime(new Date('2026-12-13T07:15:00+07:00'))
check('tanpa event, header belum berganti (pembanding)', /12 Des/.test(await date()))
await page.evaluate(() => window.dispatchEvent(new Event('focus')))
await page.waitForFunction(() => /13 Des/.test(document.querySelector('[data-header-date]')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {})
check('dibuka lagi → tanggal Minggu, 13 Des (dibacakan TalkBack)', /Minggu, 13 Des 2026/.test(await date()), await date())
check('tombol ↻ sudah tidak ada (Paket F)', (await page.locator('[data-refresh]').count()) === 0)
await page.locator('[data-app-header]').screenshot({ path: `${outDir}/today-header.png` })

// Halaman lain ikut tanggal baru (Lari › Ringkasan memakai useToday)
await page.goto(`${BASE}/#runs`)
await page.waitForTimeout(600)
const runs = (await page.locator('main').innerText()).replace(/\s+/g, ' ')
check('halaman Lari ikut tanggal baru (tanpa error)', runs.length > 50 && errors.length === 0)

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
