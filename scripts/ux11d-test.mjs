/**
 * Uji end-to-end Phase 11D: dashboard "Progres lari" di Beranda (isi widget besar), label "mg" hilang dari Beranda,
 * zoom dikunci seperti aplikasi, dan Beranda ikut diperbarui setelah import GPX (tanpa muat ulang) serta lewat tombol ↻ —
 * Pixel 7, jam dipatok Sabtu 19 Des 2026. Data sintetis dari tests/fixtures.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ux11d-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { openProgress } from './lib/menu.mjs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/ux11d'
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
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const gpx = (n) => resolve(`tests/fixtures/gpx/${n}.gpx`)

// 0) zoom: cubit boleh, ketuk-dua-kali tidak
await page.goto(`${BASE}/#dashboard`)
const vp = await page.locator('meta[name="viewport"]').getAttribute('content')
check('viewport: cubit-zoom diizinkan (0.11.29, audit 31 Des nomor 15)', !/user-scalable=no/.test(vp) && !/maximum-scale/.test(vp), vp)
check('tanpa zoom ketuk-dua-kali (touch-action: manipulation)', (await page.evaluate(() => getComputedStyle(document.documentElement).touchAction)) === 'manipulation')
check('tanpa lari: dashboard belum tampil', (await page.locator('[data-progress-dash]').count()) === 0)

// 1) data: 6 bulan Strava + 2 GPX
await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/strava/monthly-6m.csv'), gpx('zepp-easy-run'), gpx('zepp-fartlek')])
await page.locator('[data-import-report]').waitFor()
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-card]').first().waitFor()
await page.waitForTimeout(500)
const firstCard = await page.evaluate(() => {
  const main = document.querySelector('main')
  const ids = [...main.querySelectorAll('[data-home-card]')].map((e) => e.getAttribute('data-home-card'))
  return { ids: ids.join(','), dash: ids.includes('dash') || !!main.querySelector('[data-progress-dash]'), month: !!main.querySelector('[data-home-month]') }
})
check('Paket H: Beranda tanpa kartu Progres lari; "Progres bulanan" tetap tersembunyi', !firstCard.dash && !firstCard.month, JSON.stringify(firstCard))
await openProgress(page)
const body = page.locator('[data-progress-sheet-body]')
const title = await body.innerText()
check('lembar Progres lari: judul "Progres Des vs Nov" + tautan Detail ke Progres', /Progres Des vs Nov/i.test(title) && (await body.locator('a[href="#runs/progress"]').count()) === 1, title.split('\n')[0])
const km1 = await page.locator('[data-dash-km]').innerText()
check('hero: km bulan ini + perubahan vs bulan lalu', /\d+ km/.test(km1) && /(▲|▼|=) \d+% vs (1–\d+ )?Nov/.test(await page.locator('[data-dash-km-delta]').innerText()), `${km1} · ${await page.locator('[data-dash-km-delta]').innerText()}`)
const bars = await page.locator('[data-dash-mileage] [role="img"]').getAttribute('aria-label')
check('batang km 6 bulan (Jul–Des)', /Jul .*Des /.test(bars), bars)
const metrics = await page.locator('[data-dash-metric]').evaluateAll((els) => els.map((e) => e.getAttribute('data-dash-metric')))
check('metrik widget tampil bila ada datanya', metrics.length >= 2 && metrics.every((m) => ['vo2', 'vdot', 'lt', 'hr', 'cad', 'easy', 'p5'].includes(m)), metrics.join(','))
const days = await page.locator('[data-dash-day]').count()
// 0.11.48: tanpa program target mengikuti kebiasaan 4 minggu terakhir (data ini: 2 lari/minggu)
check('minggu ini: 7 hari Sen–Min + target lari', days === 7 && /Minggu ini \d\/2 lari/.test(await page.locator('[data-dash-week]').innerText()))
const weekBefore = await page.locator('[data-dash-week]').innerText()
check('Beranda & lembar tanpa singkatan "mg"', !/\bmg\b/.test(await page.locator('main').innerText()) && !/\bmg\b/.test(title))
await page.screenshot({ path: `${outDir}/beranda-dashboard.png` })
await page.keyboard.press('Escape')
await page.locator('[data-progress-dash]').waitFor({ state: 'detached' })

// 2) import GPX baru tanpa muat ulang → Beranda (header + dashboard) ikut berubah
const totals1 = await page.locator('[data-home-totals]').innerText()
await page.evaluate(() => (location.hash = '#runs'))
await page.getByTestId('activity-input').setInputFiles([gpx('zepp-long-run')])
await page.locator('[data-import-report]').waitFor()
await page.evaluate(() => (location.hash = '#dashboard'))
await page.locator('[data-home-totals]').waitFor()
await page.waitForTimeout(800)
await openProgress(page)
const totals2 = await page.locator('[data-home-totals]').innerText()
check('import GPX → total di header Beranda langsung berubah (tanpa muat ulang)', totals1 !== totals2, `${totals1.replace(/\n/g, ' ')} → ${totals2.replace(/\n/g, ' ')}`)
const weekAfter = await page.locator('[data-dash-week]').innerText()
check('import GPX → minggu ini di dashboard ikut berubah', weekAfter !== weekBefore && (await page.locator('[data-dash-day="2026-12-14"]').innerText()).trim() !== '–', weekAfter.replace(/\n/g, ' '))


// 4) atur Beranda: dashboard bisa dipindah/disembunyikan, Progres bulanan bisa dinyalakan lagi
await page.goto(`${BASE}/#dashboard/layout`)
await page.getByText('Progres bulanan').first().waitFor()
const list = await page.locator('main').innerText()
check('Paket H: daftar Atur Beranda tanpa "Progres lari", "Progres bulanan" tetap ada', !/Progres lari/.test(list) && /Progres bulanan/.test(list))

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
