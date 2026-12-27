/**
 * Uji end-to-end Phase 7 tahap 5E (perkembangan bulanan) — Pixel 7.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`; fixture: python3 -I scripts/make-monthly-fixture.py
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/monthly-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/monthly'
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

await page.goto(`${BASE}/#runs`)
await page.getByText('Import riwayat lari').waitFor()
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/strava/monthly-6m.csv')])
await page.locator('[data-import-report]').waitFor()
check('import 79 lari sintetis 6 bulan', /79 lari baru/.test(await page.locator('[data-import-report]').innerText()))

await page.goto(`${BASE}/#runs/progress/monthly`)
const card = page.locator('[data-monthly]')
await card.locator('[data-monthly-findings]').waitFor()
check('bulan awal = bulan lalu yang lengkap (November 2026)', (await card.getAttribute('data-monthly')) === '2026-11' && /November 2026/.test(await page.locator('[data-monthly-label]').innerText()))
const stats = await page.locator('[data-monthly-stats]').innerText()
check('statistik bulan: jarak & terjauh 16 km', /km/.test(stats) && /16 km/.test(stats), stats.replace(/\n/g, ' | '))

const f = (id) => page.locator(`[data-finding="${id}"]`)
check('volume naik tajam → peringatan + saran', (await f('load').getAttribute('data-tone')) === 'warn' && /naik tajam/i.test(await f('load').innerText()) && (await f('load').locator('[data-advice]').count()) === 1)
check('keyakinan volume tinggi (3 bulan riwayat)', (await f('load').getAttribute('data-confidence')) === 'high')
check('lonjakan long run 16 km vs 10 km terdeteksi', (await page.locator('[data-finding^="long-"]').count()) >= 1 && /10 km/.test(await page.locator('[data-finding^="long-"]').first().innerText()))
check('lonjakan mingguan terdeteksi', (await f('weeks').count()) === 1 && /2 Nov/.test(await f('weeks').innerText()))
check('aerobic base tampak meningkat', /meningkat/.test(await f('aerobic').innerText()) && (await f('aerobic').getAttribute('data-confidence')) !== 'low')
check('jarak ±10 km: lebih cepat, HR lebih rendah', /Lebih cepat, HR lebih rendah/.test(await f('dist-10k').innerText()))
check('porsi intensitas: jenis belum diketahui → tanpa saran', (await f('mix').getAttribute('data-confidence')) === 'low' && (await f('mix').locator('[data-advice]').count()) === 0)
check('temuan berkeyakinan rendah tidak memberi saran', (await page.locator('[data-confidence="low"] [data-advice]').count()) === 0)

await page.locator('[data-monthly-volume] summary').click()
check('volume 6 bulan + status naik tajam', (await page.locator('[data-monthly-volume] li').count()) === 6 && (await page.locator('[data-monthly-volume]').getAttribute('data-load-status')) === 'spike')
await page.locator('[data-monthly-aerobic] summary').click()
check('tabel aerobic 6 bulan', (await page.locator('[data-monthly-aerobic] tbody tr').count()) === 6)
check('indikator: HR di pace sama membaik', (await page.locator('[data-indicator="hrAtPace"]').getAttribute('data-dir')) === 'better')
await page.screenshot({ path: `${outDir}/monthly-nov.png`, fullPage: true })

// Bulan sebelumnya (Oktober): kenaikan kecil, tidak ada lonjakan long run
await page.getByRole('button', { name: 'Bulan sebelumnya' }).click()
await page.locator('[data-monthly="2026-10"] [data-monthly-findings]').waitFor()
check('Oktober: volume stabil, tanpa lonjakan', /stabil/i.test(await f('load').innerText()) && (await page.locator('[data-finding^="long-"]').count()) === 0)

// Bulan berjalan (Desember): belum ada lari
await page.getByRole('button', { name: 'Bulan berikutnya' }).click()
await page.getByRole('button', { name: 'Bulan berikutnya' }).click()
await page.locator('[data-monthly="2026-12"]').waitFor()
check('Desember (berjalan): tidak ada lari → pesan kosong, tombol berikutnya nonaktif', /berjalan/.test(await page.locator('[data-monthly-label]').innerText()) && /Belum ada lari/.test(await card.innerText()) && (await page.getByRole('button', { name: 'Bulan berikutnya' }).isDisabled()))

// Juni (bulan pertama): riwayat belum cukup
for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Bulan sebelumnya' }).click()
await page.locator('[data-monthly="2026-06"] [data-monthly-findings]').waitFor()
check('Juni: kenaikan belum bisa dinilai (keyakinan rendah)', /belum bisa dinilai/.test(await f('load').innerText()) && (await f('load').getAttribute('data-confidence')) === 'low')

const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
check('tanpa overflow horizontal', noOverflow)
check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
