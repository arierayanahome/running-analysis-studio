/**
 * Uji end-to-end Phase 11B (audit UX tahap B): Ringkasan Lari tanpa kartu dobel, Progres = 4 angka + kartu terlipat
 * (diingat, tautan #runs/progress/<bagian>), kartu jenis lari ringkas setelah dikonfirmasi, urutan Setelan + banner,
 * pintasan Kesehatan di Latihan — Pixel 7, jam dipatok Sabtu 19 Des 2026. Data sintetis dari tests/fixtures.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ux11b-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/ux11b'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

// data: 6 bulan ringkasan Strava + 3 GPX dengan rekaman detail
await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/strava/monthly-6m.csv'), ...['zepp-easy-run', 'zepp-fartlek', 'zepp-long-run'].map((n) => resolve(`tests/fixtures/gpx/${n}.gpx`))])
await page.locator('[data-import-report]').waitFor()

// 1) Ringkasan: satu kartu periode, tanpa prediksi / kondisi / ringkasan mingguan dobel
await page.goto(`${BASE}/#runs`)
await page.reload()
await page.locator('[data-recap]').waitFor()
await page.waitForTimeout(600)
const main = page.locator('main')
check('Ringkasan: kartu Rekap latihan ada', (await page.locator('[data-recap]').count()) === 1)
check('Ringkasan: tanpa prediksi lomba, "Kondisi saat ini", & "Ringkasan mingguan" (pindah ke Progres)', !/Prediksi/.test(await main.innerText()) && (await page.locator('[data-fitness]').count()) === 0 && (await page.locator('[data-weekly-nav]').count()) === 0, (await main.innerText()).slice(0, 200).replace(/\n/g, ' | '))
check('Ringkasan: banner "menunggu konfirmasi jenis" tetap ada', (await page.locator('[data-pending-confirm]').count()) === 1)
await page.screenshot({ path: `${outDir}/ringkasan.png`, fullPage: true })

// 2) Progres: 4 angka utama + kartu terlipat
await page.goto(`${BASE}/#runs/progress`)
await page.locator('[data-key-numbers]').waitFor()
await page.waitForTimeout(800)
const tiles = await page.locator('[data-key-number]').evaluateAll((els) => els.map((e) => e.getAttribute('data-key-number')))
check('Progres: 4 angka utama (VO2max, ambang, prediksi, volume)', JSON.stringify(tiles) === JSON.stringify(['vo2', 'lt', 'pred', 'volume']), JSON.stringify(tiles))
check('angka volume terisi', /km/.test(await page.locator('[data-key-number="volume"]').innerText()), await page.locator('[data-key-number="volume"]').innerText())
const folds = await page.locator('[data-fold]').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-fold')}:${e.getAttribute('data-open')}`))
check('semua kartu detail terlipat bawaan; Widget di paling bawah', folds.length >= 10 && folds.every((f) => f.endsWith(':false')) && folds.at(-1) === 'widget:false', folds.join(' '))
check('kartu detail tidak dirender saat terlipat', (await page.locator('[data-physio-panel]').count()) === 0 && (await page.locator('[data-widget-card]').count()) === 0)
const short = await page.evaluate(() => document.documentElement.scrollHeight)
check('halaman Progres jauh lebih pendek (≤ 2,5 layar)', short <= 915 * 2.5, `${short} px`)
await page.screenshot({ path: `${outDir}/progres.png`, fullPage: true })
await page.locator('[data-fold-toggle="physio"]').click()
await page.locator('[data-physio-panel]').waitFor()
check('buka "Profil fisiologis" → kartunya tampil', (await page.locator('[data-fold="physio"]').getAttribute('data-open')) === 'true')
await page.reload()
await page.locator('[data-physio-panel]').waitFor({ timeout: 5000 }).catch(() => {})
check('kartu yang dibuka diingat setelah muat ulang', (await page.locator('[data-physio-panel]').count()) === 1)
await page.locator('[data-fold-toggle="physio"]').click()
check('tutup lagi', (await page.locator('[data-physio-panel]').count()) === 0)

// tautan langsung ke bagian
await page.goto(`${BASE}/#runs/progress/load`)
await page.locator('[data-load-panel]').waitFor()
await page.waitForTimeout(500)
const top = await page.locator('[data-fold="load"]').evaluate((e) => e.getBoundingClientRect().top)
check('#runs/progress/load → Beban latihan terbuka & digulir ke atas layar', top >= 0 && top < 200, `top ${Math.round(top)}`)
await page.screenshot({ path: `${outDir}/progres-load.png` })

// 3) Detail lari: jenis lari ringkas setelah konfirmasi
await page.goto(`${BASE}/#runs/history/pending`)
await page.locator('[data-activity] a').first().click()
await page.locator('[data-confirm-run-type]').waitFor()
const before = await page.locator('[data-run-type]').evaluate((e) => e.closest('section').getBoundingClientRect().height)
await page.locator('[data-confirm-run-type]').click()
await page.locator('[data-run-type-compact]').waitFor()
const after = await page.locator('[data-run-type-compact]').evaluate((e) => e.getBoundingClientRect().height)
check('setelah konfirmasi: kartu jenis lari jadi satu baris ringkas', after < 90 && after < before, `${Math.round(before)} → ${Math.round(after)} px`)
await page.locator('[data-run-type-compact]').screenshot({ path: `${outDir}/jenis-ringkas.png` })
await page.locator('[data-run-type-compact] [data-change-run-type]').click()
check('"Ganti" membuka pilihan jenis', (await page.locator('[data-run-type-picker]').count()) === 1)

// 4) Setelan: banner perhatian di atas, urutan baru, Lanjutan terlipat
await page.goto(`${BASE}/#settings`)
await page.locator('[data-settings-attention]').waitFor()
check('banner: data belum pernah dicadangkan', /belum pernah dicadangkan/.test(await page.locator('[data-attention="backup"]').innerText()))
const order = await page.evaluate(() => {
  const y = (sel) => document.querySelector(sel)?.getBoundingClientRect().top ?? -1
  return [y('[data-settings-attention]'), y('[data-profile-form]'), y('[data-settings-health]'), y('#settings-backup'), y('[data-settings-advanced]')]
})
check('urutan: banner → Profil → Kesehatan → Cadangan → Lanjutan', order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])), JSON.stringify(order.map(Math.round)))
check('Lanjutan terlipat (diagnostik tersembunyi)', (await page.locator('[data-settings-advanced]').getAttribute('open')) === null && !(await page.getByText('Batasan analisa', { exact: true }).isVisible()))
await page.locator('[data-settings-advanced] > summary').click()
check('buka Lanjutan → batasan analisa tampil', await page.getByText('Batasan analisa', { exact: true }).isVisible())
await page.locator('[data-attention="backup"] button').click()
await page.waitForTimeout(700)
const bt = await page.locator('#settings-backup').evaluate((e) => e.getBoundingClientRect().top)
check('"Cadangkan sekarang" menggulir ke kartu cadangan', bt >= 0 && bt < 250, `top ${Math.round(bt)}`)
await page.screenshot({ path: `${outDir}/setelan.png`, fullPage: true })

// 5) Latihan: pintasan Kesehatan
await page.goto(`${BASE}/#training`)
const hs = page.locator('[data-health-shortcut]')
await hs.waitFor()
check('Latihan › Jadwal: pintasan Kesehatan (checkup belum ada)', /Checkup: belum ada/.test(await hs.innerText()) && /tanpa cedera aktif/.test(await hs.innerText()), await hs.innerText())
await hs.click()
await page.locator('[data-checkup-due]').waitFor()
const nav = page.getByRole('navigation', { name: 'Navigasi utama' })
check('Kesehatan: tab Latihan yang aktif di navigasi bawah', (await nav.getByRole('link', { name: 'Latihan' }).getAttribute('aria-current')) === 'page')
check('Kesehatan: tombol kembali ke Latihan', /Latihan/.test(await page.locator('main a', { hasText: '←' }).first().innerText()))

check('tanpa galat konsol / halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
