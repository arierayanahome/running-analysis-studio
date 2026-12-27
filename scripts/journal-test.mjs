/**
 * Uji end-to-end Phase 5 tahap 3 (Jurnal, Export/Import JSON, Hapus semua) — Pixel 7.
 * Data sesi SINTETIS diisi langsung ke IndexedDB (tanpa video).
 * Prasyarat: `npm run build` lalu `npm run preview -- --port 4173`.
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/journal-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/journal'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND/i.test(m.text()) && errors.push(m.text()))

const count = (store) =>
  page.evaluate(
    (name) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('running-analysis-studio')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const r = db.transaction(name).objectStore(name).count()
          r.onsuccess = () => {
            db.close()
            resolve(r.result)
          }
        }
      }),
    store,
  )

await page.goto(`${BASE}/#journal`)
await page.getByText('Belum ada catatan').waitFor()
await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 15000 })

// Seed satu sesi + metrik + landmark (untuk tautan jurnal & export)
const sid = await page.evaluate(
  () =>
    new Promise((resolve, reject) => {
      const id = crypto.randomUUID()
      const req = indexedDB.open('running-analysis-studio')
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction(['sessions', 'analysisResults', 'landmarks'], 'readwrite')
        tx.objectStore('sessions').put({
          id, date: '2026-12-14', videoName: 'sintetis.mp4', videoDuration: 10, videoWidth: 1920, videoHeight: 1080, sourceFps: 100,
          cameraAngle: 'side-right', analysisStatus: 'completed', createdAt: 1, dataVersion: 2,
        })
        tx.objectStore('analysisResults').put({ id: crypto.randomUUID(), sessionId: id, key: 'cadence', category: 'running-metrics', metricName: 'Cadence (perkiraan)', unit: 'spm', value: 174, variation: 2, confidence: 'high', samples: 20, timestamp: null, notes: '', side: null, reason: null })
        const lm = new Float32Array(165).fill(0.5)
        tx.objectStore('landmarks').put({ id: crypto.randomUUID(), sessionId: id, timestamp: 1, frameIndex: 100, landmarkData: lm, detectionConfidence: 0.9, kind: 'pose', confidence: 'high', bodyComplete: true, duplicateOf: null })
        tx.oncomplete = () => {
          db.close()
          resolve(id)
        }
      }
    }),
)

// ---- Jurnal: validasi & simpan ----
const sheet = () => page.getByRole('dialog')
await page.locator('[data-journal-new]').click() // 14W: tombol "Catatan lari lain / tanpa file"
await sheet().getByLabel(/^Tanggal/).fill('2026-12-14')
await sheet().getByLabel(/^Jarak/).fill('10,5')
await sheet().getByLabel(/^Pace rata-rata/).fill('5:75')
await sheet().getByLabel(/^HR rata-rata/).fill('160')
await sheet().getByLabel(/^HR maksimum/).fill('150')
await sheet().getByRole('button', { name: 'Simpan' }).click()
check('validasi: pace salah format', await sheet().getByText(/Format menit:detik/).isVisible())
check('validasi: HR maks < rata-rata', await sheet().getByText(/tidak boleh lebih kecil/).isVisible())
await page.screenshot({ path: `${outDir}/journal-validation.png` })
await sheet().getByLabel(/^Pace rata-rata/).fill('5:30')
await sheet().getByLabel(/^HR maksimum/).fill('176')
await sheet().getByLabel(/RPE/).fill('6')
await sheet().getByLabel(/^Kondisi tubuh/).fill('segar')
await sheet().getByLabel(/^Kaitkan/).selectOption(sid)
await sheet().getByRole('button', { name: 'Simpan' }).click()
await page.locator('[data-entry]').first().waitFor()
const row = await page.locator('[data-entry]').first().innerText()
check('catatan tersimpan & tampil (pace mm:ss)', /10,5 km/.test(row) && /5:30 \/km/.test(row) && /HR 160\/176/.test(row) && /RPE 6/.test(row), row.replace(/\n/g, ' | '))
check('tautan ke analisa video', /Lihat analisa video terkait/.test(row))

// Catatan kedua (hanya tanggal + pace) → tren muncul
await page.locator('[data-journal-new]').click() // 14W: tombol "Catatan lari lain / tanpa file"
await sheet().getByLabel(/^Tanggal/).fill('2026-12-15')
await sheet().getByLabel(/^Pace rata-rata/).fill('5:20')
await sheet().getByRole('button', { name: 'Simpan' }).click()
await page.locator('[data-journal-trend]').waitFor()
check('tren pace muncul dari 2 catatan', (await page.locator('[data-journal-trend]').innerText()).includes('5:20'))
check('kolom kosong tidak dikarang', (await page.locator('[data-entry]').first().innerText()).includes('5:20 /km') && !(await page.locator('[data-entry]').first().innerText()).includes('km ·'))

// Ubah catatan
await page.locator('[data-entry]').first().getByRole('button', { name: 'Ubah catatan' }).click()
await sheet().getByLabel(/RPE/).fill('4')
await sheet().getByRole('button', { name: 'Simpan' }).click()
await page.waitForTimeout(300)
check('ubah catatan', (await page.locator('[data-entry]').first().innerText()).includes('RPE 4'))
await page.screenshot({ path: `${outDir}/journal.png`, fullPage: true })

// Laporan menampilkan jurnal terkait
await page.goto(`${BASE}/#history/${sid}`)
await page.locator('[data-report-fold="notes"]').waitFor()
await page.evaluate(() => (document.querySelector('[data-report-fold="notes"]').open = true)) // 14X: terlipat
await page.locator('[data-linked-journal]').waitFor()
check('laporan menampilkan jurnal terkait', (await page.locator('[data-linked-journal]').innerText()).includes('5:30 /km'))

// ---- Export ----
await page.goto(`${BASE}/#settings`)
const dl = page.waitForEvent('download')
await page.getByRole('button', { name: 'Export JSON' }).click()
const download = await dl
const file = `${outDir}/${download.suggestedFilename()}`
await download.saveAs(file)
const json = JSON.parse(readFileSync(file, 'utf8'))
check('nama file cadangan', /^road-to-40-backup-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename()))
check('isi: 1 sesi, 1 metrik, 2 jurnal, tanpa landmark', json.counts.sessions === 1 && json.counts.analysisResults === 1 && json.counts.performanceJournal === 2 && !json.data.landmarks, JSON.stringify(json.counts))
check('tanpa video / blob / setelan', !/blob:|"video"|pose\.view/.test(JSON.stringify(json)))
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.getByLabel(/Sertakan landmark/).check()
const dl2 = page.waitForEvent('download')
await page.getByRole('button', { name: 'Export JSON' }).click()
const json2 = JSON.parse(readFileSync(await (await dl2).path(), 'utf8'))
check('export dengan landmark', json2.counts.landmarks === 1 && json2.data.landmarks[0].landmarkData.length === 165)

// ---- Hapus semua ----
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.getByRole('button', { name: 'Hapus semua data lokal' }).click()
const hapus = sheet().getByRole('button', { name: 'Hapus semua' })
check('tombol hapus terkunci sebelum mengetik HAPUS', await hapus.isDisabled())
await sheet().getByLabel(/Ketik/).fill('HAPUS')
await hapus.click()
await page.getByText(/Semua data lokal dihapus. Model AI tetap terpasang/).waitFor()
check('semua tabel kosong', (await count('sessions')) === 0 && (await count('performanceJournal')) === 0 && (await count('landmarks')) === 0)

// ---- Import ----
await page.getByTestId('import-input').setInputFiles(file)
await page.locator('[data-import-report]').waitFor()
const added = async (t) => (await page.locator(`[data-import-report] [data-row="${t}"] td`).nth(1).innerText()).trim()
check('import: sesi, metrik, jurnal ditambahkan', (await added('sessions')) === '1' && (await added('analysisResults')) === '1' && (await added('performanceJournal')) === '2')
await page.screenshot({ path: `${outDir}/import.png`, fullPage: true })
await page.getByTestId('import-input').setInputFiles(file)
await page.waitForTimeout(500)
const skipped = (await page.locator('[data-import-report] [data-row="sessions"] td').nth(2).innerText()).trim()
check('import ulang: data yang ada tidak ditimpa', (await added('sessions')) === '0' && skipped === '1')
await page.getByTestId('import-input').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"lain"}') })
check('file asing ditolak dengan pesan jelas', await page.getByText(/Bukan file cadangan/).waitFor({ timeout: 3000 }).then(() => true, () => false))

await page.goto(`${BASE}/#history/${sid}`)
await page.getByRole('heading', { name: 'Laporan sesi' }).waitFor()
check('laporan kembali setelah import', ((await page.locator('[data-linked-journal]').textContent()) ?? '').includes('5:30'))

// ---- Offline ----
await context.setOffline(true)
await page.goto(`${BASE}/#journal`).catch(() => {})
await page.reload()
check('jurnal terbuka offline', await page.locator('[data-entry]').first().waitFor({ timeout: 10000 }).then(() => true, () => false))
await context.setOffline(false)

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
