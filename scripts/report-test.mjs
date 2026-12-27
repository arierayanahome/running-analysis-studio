/**
 * Uji end-to-end Phase 5 tahap 1 (laporan sesi) di Chromium emulasi Pixel 7.
 * Prasyarat: `npm run build` lalu `npm run preview -- --port 4173`.
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/report-test.mjs [outDir] <klipPelari.mp4>
 * Klip pelari hanya dibaca lokal dan tidak pernah di-commit.
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/report'
const runner = process.argv[3]
if (!runner) {
  console.error('Butuh klip pelari: node scripts/report-test.mjs <outDir> <klip.mp4>')
  process.exit(2)
}
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'] })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

const sessions = () =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('running-analysis-studio')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const r = db.transaction('sessions').objectStore('sessions').getAll()
          r.onsuccess = () => {
            db.close()
            resolve({ version: db.version, rows: r.result })
          }
          r.onerror = () => reject(r.error)
        }
      }),
  )
const poseCard = () => page.locator('section', { hasText: 'Analisa AI · pose' }).filter({ visible: true })
/** v0.10.97: cek cepat (12 frame) bisa menahan analisa → lanjutkan, karena uji ini menguji analisa penuh. */
const passQuick = async () => {
  const go = page.locator('[data-quick-continue]')
  for (let i = 0; i < 150; i++) {
    if (await go.isVisible().catch(() => false)) return go.click()
    if (await page.getByText(/^Frame \d+ \/ \d+|Analisa AI selesai|Menyimpan hasil/).first().isVisible().catch(() => false)) return
    await page.waitForTimeout(200)
  }
}
const tab = (name) => page.getByRole('tab', { name: new RegExp(`^${name}`) }).click()
const section = (n) => page.locator(`[data-section="${n}"]`)
// 14X: Detail sesi, Kualitas & confidence, Catatan terlipat di tab Ringkasan
const openFolds = () => page.evaluate(() => document.querySelectorAll('[data-report-fold]').forEach((d) => (d.open = true)))

await page.goto(`${BASE}/#settings`)
await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 15000 })
await page.getByRole('button', { name: 'Pasang model AI' }).click()
await page.getByText('Terpasang', { exact: true }).waitFor({ timeout: 120000 })
await page.goto(`${BASE}/#analysis`)
await page.getByTestId('video-input').setInputFiles(runner)
await page.getByText(/^(Ready|Warning|Insufficient Quality)$/).filter({ visible: true }).first().waitFor({ timeout: 60000 })
await page.getByRole('radio', { name: /Samping kanan/ }).click()
await poseCard().getByRole('button', { name: 'Mulai analisa AI' }).click()
await passQuick()
const open = page.getByTestId('open-report')
await open.waitFor({ timeout: 240000 })
check('tombol "Lihat laporan" muncul setelah analisa', true)

// Ringkasan tersimpan di sesi (DB v2)
await page.waitForTimeout(500)
const db = await sessions()
const s = db.rows.at(-1)
check('database versi ≥ 2 (Dexie: ≥ 20)', db.version >= 20, `IDB version ${db.version}`)
check('sesi bertanda dataVersion 2', s?.dataVersion === 2)
check('ringkasan pose tersimpan', !!s?.poseSummary && s.poseSummary.analyzed > 0, `${s?.poseSummary?.analyzed} frame`)
check('ringkasan biomekanika tersimpan', !!s?.bioSummary && typeof s.bioSummary.steps === 'number', `${s?.bioSummary?.steps} langkah`)
check('ringkasan Quality Check tersimpan', !!s?.qualitySummary?.overall, s?.qualitySummary?.overall)
check('tidak ada video/Blob di sesi', !JSON.stringify(s).includes('blob:') && !Object.values(s).some((v) => v instanceof Object && v?.constructor?.name === 'Blob'))

await open.click()
await page.getByRole('heading', { name: 'Laporan sesi' }).waitFor()
check('laporan terbuka dari Studio', page.url().includes(`#history/${s.id}`))
await openFolds()
for (const n of [1, 2, 8]) check(`bagian ${n} tampil (tab Ringkasan)`, await section(n).isVisible())
await page.screenshot({ path: `${outDir}/report-ringkasan.png`, fullPage: true })

await tab('Metrik')
for (const n of [3, 4, 5, 6, 7]) check(`bagian ${n} tampil (tab Metrik)`, await section(n).isVisible())
const metricCount = await page.locator('[data-metric]').filter({ visible: true }).count()
check('metrik ditampilkan dari database', metricCount > 0, `${metricCount} nilai`)
await page.locator('[data-item]').filter({ visible: true }).first().click()
check('detail metrik terbuka', await page.getByRole('dialog').getByText(/Cara menghitung/i).isVisible())
check('tanpa tombol "Lihat frame" (video tidak disimpan)', (await page.getByRole('dialog').getByText(/Lihat frame/).count()) === 0)
await page.getByRole('button', { name: 'Tutup' }).first().click()
await page.screenshot({ path: `${outDir}/report-metrik.png`, fullPage: true })

await tab('Temuan')
for (const n of [9, 10, 11]) check(`bagian ${n} tampil (tab Temuan)`, await section(n).isVisible())
const findings = await page.$$eval('[data-finding]', (els) => els.map((e) => e.getAttribute('data-finding')))
const drills = await page.$$eval('[data-drill]', (els) => els.map((e) => e.getAttribute('data-drill')))
console.log('  temuan:', findings.join(', ') || '—', '| drill:', drills.join(', ') || '—')
const temuanText = await page.locator('#panel-temuan').innerText()
check('tidak ada skor/diagnosis', !/skor keseluruhan:|diagnosis:/i.test(temuanText) && !/\bskor \d/i.test(temuanText))
if (drills.length) {
  await page.locator('[data-drill] summary').first().click()
  const d = await page.locator('[data-drill]').first().innerText()
  check('drill berisi tujuan, alasan, cara, set, cues, hindari', ['Tujuan', 'Mengapa', 'Cara', 'Set & repetisi', 'Coaching cues', 'Hindari'].every((k) => d.includes(k)))
} else check('tanpa drill hanya bila data tidak memadai', /tidak memadai/i.test(temuanText))
await page.screenshot({ path: `${outDir}/report-temuan.png`, fullPage: true })

// Catatan pribadi
await tab('Ringkasan')
await openFolds()
await page.getByLabel('Catatan pribadi').fill('Uji catatan: sepatu harian')
await page.getByRole('button', { name: 'Simpan catatan' }).click()
await page.getByText('Tersimpan').waitFor()

// Riwayat → laporan, setelah reload dan offline
await page.goto(`${BASE}/#history`)
await page.locator(`[data-session="${s.id}"]`).click()
await page.getByRole('heading', { name: 'Laporan sesi' }).waitFor()
check('laporan terbuka dari Riwayat', true)
await context.setOffline(true)
await page.reload()
await page.getByRole('heading', { name: 'Laporan sesi' }).waitFor({ timeout: 15000 })
check('laporan terbuka kembali setelah reload offline', true)
await openFolds()
check('catatan pribadi tersimpan', (await page.getByLabel('Catatan pribadi').inputValue()) === 'Uji catatan: sepatu harian')
await context.setOffline(false)

// Sesi tak dikenal
await page.goto(`${BASE}/#history/tidak-ada`)
check('sesi tak dikenal → pesan jelas', await page.getByText(/Sesi tidak ditemukan/).waitFor({ timeout: 5000 }).then(() => true, () => false))

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
