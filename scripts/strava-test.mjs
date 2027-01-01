/**
 * Uji end-to-end Phase 7 tahap 1 (Import Strava/GPX & Kondisi saat ini) — Pixel 7.
 * Memakai arsip Strava SINTETIS dari tests/fixtures/strava (scripts/make-strava-fixtures.py).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`.
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/strava-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/strava'
const fx = (n) => fileURLToPath(new URL(`../tests/fixtures/strava/${n}`, import.meta.url))
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
// 11B: kartu detail Progres terlipat bawaan — uji ini memeriksa isinya, jadi semua bagian dibuka
await context.addInitScript(() => localStorage.setItem('rt40-progress-open', JSON.stringify(['monthly', 'load', 'physio', 'prediction', 'intensity', 'trend', 'best', 'volume', 'habit', 'weekly', 'widget'])))
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const count = (store) =>
  page.evaluate(
    (name) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('running-analysis-studio')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const r = req.result.transaction(name).objectStore(name).count()
          r.onsuccess = () => {
            req.result.close()
            resolve(r.result)
          }
        }
      }),
    store,
  )
const report = () => page.locator('[data-import-report]').innerText()
const importFiles = async (files) => {
  await page.getByTestId('activity-input').setInputFiles(files)
  await page.locator('[data-import-report], [role="alert"]').first().waitFor({ timeout: 20000 })
}

// ---- Navigasi: menu Latihan, tab, tautan lama #journal ----
await page.goto(`${BASE}/`)
await page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name: 'Latihan' }).click()
await page.getByRole('heading', { level: 1, name: 'Latihan' }).waitFor()
check('menu bawah "Latihan" membuka tab Jadwal (tanpa tab Lari)', (await page.getByRole('tab', { name: 'Jadwal' }).getAttribute('aria-selected')) === 'true' && (await page.getByRole('tab', { name: 'Lari' }).count()) === 0)
await page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name: 'Lari' }).click()
await page.getByRole('heading', { level: 1, name: 'Lari' }).waitFor()
await page.getByText('Import riwayat lari').waitFor()
await page.goto(`${BASE}/#journal`)
await page.getByRole('tab', { name: 'Jurnal' }).waitFor()
check('tautan lama #journal → tab Jurnal', (await page.getByRole('tab', { name: 'Jurnal' }).getAttribute('aria-selected')) === 'true' && (await page.getByText('Belum ada catatan').count()) === 1)
await page.getByRole('tab', { name: 'Jadwal' }).click()
await page.getByText('Belum ada program').waitFor({ timeout: 3000 }).catch(() => {})
check('tab Jadwal: belum ada program + tombol Buat program', (await page.getByText('Belum ada program').count()) === 1 && (await page.locator('[data-plan-start]').count()) === 1)
await page.goto(`${BASE}/#runs`)
await page.getByText('Import riwayat lari').waitFor()

// ---- Import ZIP Strava + GPX Zepp + GPX duplikat ----
await importFiles([fx('strava-export.zip'), fx('zepp-run.gpx'), fx('dup-of-strava.gpx')])
const r1 = await report()
check('import ZIP + GPX: 42 lari, 1 duplikat lintas sumber, 2 non-lari', /42 lari baru/.test(r1) && /1 sudah ada/.test(r1) && /2 aktivitas non-lari/.test(r1), r1.replace(/\n/g, ' | '))
check('baris rusak dilaporkan, bukan diam-diam dibuang', /1 baris\/file tidak dapat dibaca/.test(r1))
check('42 aktivitas tersimpan di IndexedDB', (await count('activities')) === 42)

check('ringkasan: 5 lari terakhir + link lihat semua', (await page.locator('[data-recent] [data-activity]').count()) === 5 && (await page.getByRole('link', { name: /Lihat semua \(42\)/ }).count()) === 1)
// 11B: kartu kebiasaan (dulu "Kondisi saat ini") pindah ke Lari › Progres
await page.goto(`${BASE}/#runs/progress/habit`)
const fit = await page.locator('[data-fitness]').innerText()
check('Progres › Kebiasaan lari terisi', /Rata-rata \/ minggu/.test(fit) && /km/.test(fit) && /Pace tipikal/.test(fit) && /\d:\d{2} \/km/.test(fit), fit.replace(/\n/g, ' | '))
await page.goto(`${BASE}/#runs`)
await page.locator('[data-recent]').waitFor()
const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
await page.goto(`${BASE}/#runs/progress/volume`)
await page.locator('[data-weekly-chart] svg path').first().waitFor()
const bars = await page.locator('[data-weekly-chart] svg path').count()
check('grafik volume mingguan tergambar', bars >= 8, `${bars} bar`)
await page.locator('[data-weekly-chart] summary').click()
check('grafik punya tabel', (await page.locator('[data-weekly-chart] table tbody tr').count()) === 13)
await page.goto(`${BASE}/#runs/progress/best`)
const best = await page.locator('[data-best]').innerText()
check('lari tercepat per jarak (10K dari trail/long run)', /10K/.test(best), best.replace(/\n/g, ' | '))
await page.goto(`${BASE}/#runs/history`)
await page.locator('[data-month]').first().waitFor()
const bukaan = await page.locator('[data-month][open]').count()
const awal = await page.locator('[data-activity]').count()
// 0.11.40: isi bulan disiapkan saat dibuka
await page.evaluate(() => document.querySelectorAll('[data-month]:not([open]) > summary').forEach((e) => e.click()))
await page.waitForTimeout(300)
check('riwayat: 42 lari dikelompokkan per bulan', (await page.locator('[data-activity]').count()) === 42 && awal < 42 && (await page.locator('[data-month]').count()) >= 2 && bukaan === 1, `${awal} → 42`)
await page.setViewportSize({ width: 360, height: 780 })
const noOverflow360 = await page.evaluate(() => document.documentElement.scrollWidth <= 360)
check('tanpa overflow horizontal (412 & 360 px)', noOverflow && noOverflow360)
await page.screenshot({ path: `${outDir}/latihan-lari.png`, fullPage: true })
await page.setViewportSize(devices['Pixel 7'].viewport)

// ---- Import ulang (ZIP64 stored, subfolder) → tidak ada duplikat ----
await importFiles([fx('strava-stored-zip64.zip')])
const r2 = await report()
check('import ulang arsip: 0 baru, 41 sudah ada', /0 lari baru/.test(r2) && /41 sudah ada/.test(r2) && (await count('activities')) === 42, r2.split('\n')[0])

// ---- File salah ----
await importFiles([fx('../video/h264-25fps.mp4')])
check('file bukan arsip → pesan jelas, data tetap', /pilih file \.zip/.test(await report()) && (await count('activities')) === 42)

// ---- Hapus satu ----
await page.goto(`${BASE}/#runs/history`)
await page.locator('[data-activity] a').first().click()
await page.locator('[data-delete-run]').click()
await page.getByRole('dialog').getByRole('button', { name: 'Hapus lari' }).click()
await page.locator('[data-history-filters]').waitFor()
check('hapus satu lari', (await count('activities')) === 41)

// ---- Backup memuat riwayat lari ----
await page.goto(`${BASE}/#settings`)
const dl = page.waitForEvent('download')
await page.getByRole('button', { name: 'Export JSON' }).click()
const file = JSON.parse(readFileSync(await (await dl).path(), 'utf8'))
check('export JSON berisi riwayat lari (tanpa rute/media)', file.counts.activities === 41 && !JSON.stringify(file.data.activities[0]).includes('lat'), `${file.counts.activities} lari`)

// ---- Offline: import tetap jalan ----
await context.setOffline(true)
await page.goto(`${BASE}/#runs/history`)
await page.locator('[data-activity]').first().waitFor()
// 14U: hapus riwayat lari pindah ke Setelan › Cadangan (tautan di bawah Riwayat)
await page.locator('[data-history-clear-link]').click()
await page.locator('[data-clear-runs]').click()
await page.getByRole('dialog').getByRole('button', { name: /Hapus 41 lari/ }).click()
await page.goto(`${BASE}/#runs`)
await page.getByText('Import riwayat lari').waitFor()
check('hapus semua riwayat lari', (await count('activities')) === 0)
await importFiles([fx('strava-export.zip')])
check('import berjalan OFFLINE (tanpa server)', /41 lari baru/.test(await report()))
await context.setOffline(false)

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
