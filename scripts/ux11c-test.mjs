/**
 * Uji end-to-end Phase 11C (audit UX tahap C): halaman Video satu pintu (tombol "Analisa video baru", tawaran model
 * AI di tempat, tanpa filter saat kosong), tips perekaman terlipat berisi info kamera, Jurnal = rasa badan per lari
 * (#training/journal/run/<id>, kartu "Rasa badan" di detail lari, RPE dipakai beban), dan wizard 3 langkah program —
 * Pixel 7, jam dipatok Sabtu 19 Des 2026. Data sintetis dari tests/fixtures.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ux11c-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/ux11c'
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
const table = (name) =>
  page.evaluate(
    (name) =>
      new Promise((res) => {
        const req = indexedDB.open('running-analysis-studio')
        req.onsuccess = () => {
          const r = req.result.transaction(name).objectStore(name).getAll()
          r.onsuccess = () => {
            req.result.close()
            res(r.result)
          }
        }
      }),
    name,
  )
const sheet = () => page.getByRole('dialog')

// 1) Video: satu halaman, kosong → ajakan analisa pertama + tawaran model AI, tanpa filter & sub-menu
await page.goto(`${BASE}/#history`)
await page.locator('[data-empty-new-analysis]').waitFor()
check('Video kosong: tombol "Analisa video baru" + ajakan analisa pertama', (await page.locator('[data-new-analysis]').count()) === 1 && /Analisa video pertama/.test(await page.locator('[data-empty-new-analysis]').innerText()))
const offer = page.locator('[data-ai-offer]')
check('tawaran pasang model AI di tempat (±MB)', (await offer.count()) === 1 && /Pasang \(±\d+/.test(await offer.locator('[data-ai-install]').innerText()), await offer.innerText().catch(() => ''))
check('tanpa filter, sub-menu, & kartu kesiapan saat belum ada sesi', (await page.locator('[data-session-filters], [data-video-nav], [data-offline-compact]').count()) === 0)
await page.screenshot({ path: `${outDir}/video-kosong.png`, fullPage: true })

// 2) Analisa video baru: tips perekaman terlipat, info kamera di dalamnya
await page.locator('[data-new-analysis]').click()
await page.getByRole('heading', { level: 1, name: 'Analisa video baru' }).waitFor()
const tips = page.locator('[data-recording-tips]')
check('Persiapan perekaman terlipat bawaan', (await tips.count()) === 1 && (await tips.evaluate((e) => e.open)) === false && !(await page.locator('[data-camera-info]').isVisible()))
await tips.locator('summary').click()
await page.locator('[data-camera-info]').waitFor()
check('dibuka → info kamera (DJI) ada di dalam tips, bukan kartu terpisah', /DJI/.test(await page.locator('[data-camera-info]').innerText()) && (await tips.locator('[data-camera-info]').count()) === 1)
await page.locator('[data-analysis-back]').click()
await page.waitForURL(/#history$/)
check('← Riwayat kembali ke halaman Video', page.url().endsWith('#history'))

// 3) Jurnal = rasa badan per lari
await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').setInputFiles(['zepp-easy-run', 'zepp-fartlek', 'zepp-long-run'].map((n) => resolve(`tests/fixtures/gpx/${n}.gpx`)))
await page.locator('[data-import-report]').waitFor()
const acts = (await table('activities')).sort((a, b) => b.date.localeCompare(a.date))
const run = acts[0]
await page.goto(`${BASE}/#runs/${run.id}`)
await page.locator('[data-run-feel]').waitFor()
check('detail lari: kartu "Rasa badan" kosong + tombol catat', (await page.locator('[data-run-feel]').getAttribute('data-run-feel')) === 'empty' && (await page.locator('[data-run-feel-edit]').count()) === 1)
await page.locator('[data-run-feel-edit]').click()
await sheet().waitFor()
check('tautan → #training/journal/run/<id> & lembar catat terbuka', page.url().endsWith(`#training/journal/run/${run.id}`) && /Catat rasa badan/.test(await sheet().innerText()))
check('lari terpilih otomatis + ringkasan dari file', (await sheet().locator('[data-journal-run]').inputValue()) === run.id && (await sheet().locator('[data-journal-run-summary]').count()) === 1)
check('kolom manual (jarak/pace/HR) & tanggal disembunyikan', (await sheet().locator('[data-journal-manual]').count()) === 0 && (await sheet().getByLabel(/^Tanggal/).count()) === 0)
await sheet().getByLabel(/RPE/).fill('7')
await sheet().getByLabel(/^Kondisi tubuh/).fill('betis kencang')
await page.screenshot({ path: `${outDir}/jurnal-lembar.png` })
await sheet().getByRole('button', { name: 'Simpan' }).click()
await page.locator(`[data-entry-run="${run.id}"]`).waitFor()
await page.waitForURL(/#training\/journal$/, { timeout: 3000 }).catch(() => {})
await page.waitForTimeout(300)
check('simpan → lembar tertutup & kembali ke #training/journal', page.url().endsWith('#training/journal') && (await sheet().count()) === 0, page.url())
const rowText = await page.locator(`[data-entry-run="${run.id}"]`).innerText()
check('catatan menampilkan nama lari + data file + RPE', /km/.test(rowText) && /RPE 7/.test(rowText) && /Buka lari/.test(rowText), rowText.replace(/\n/g, ' | '))
const [entry] = await table('performanceJournal')
check('tersimpan terkait lari, tanpa angka manual dobel', entry.activityId === run.id && entry.rpe === 7 && entry.distance == null && entry.averagePace == null, JSON.stringify(entry))
await page.screenshot({ path: `${outDir}/jurnal.png`, fullPage: true })

// catatan baru: lari yang sudah dicatat tidak ditawarkan lagi; tanpa lari → kolom manual
await page.locator('[data-journal-new]').click()
await sheet().waitFor()
const opts = await sheet().locator('[data-journal-run] option').evaluateAll((els) => els.map((e) => e.value))
check('pilihan lari: tanpa lari yang sudah dicatat', !opts.includes(run.id) && opts.includes('') && opts.length === acts.length, opts.join(','))
await sheet().locator('[data-journal-run]').selectOption('')
check('tanpa lari → kolom manual tampil', (await sheet().locator('[data-journal-manual]').count()) === 1)
await sheet().getByRole("button", { name: "Tutup detail" }).click()

// kartu rasa badan terisi di detail lari
await page.goto(`${BASE}/#runs/${run.id}`)
await page.locator('[data-run-feel="filled"]').waitFor()
const feel = await page.locator('[data-run-feel]').innerText()
check('detail lari: rasa badan terisi (RPE + kondisi)', /7/.test(feel) && /betis kencang/.test(feel), feel.replace(/\n/g, ' | '))

// 4) Program: tombol dulu, lalu wizard 3 langkah
await page.goto(`${BASE}/#training/plan`)
await page.locator('[data-plan-start]').waitFor()
check('Jadwal kosong: tombol "Buat program", form belum tampil', (await page.locator('[data-plan-form]').count()) === 0)
await page.locator('[data-plan-start]').click()
const form = page.locator('[data-plan-form]')
await form.waitFor()
check('langkah 1 Lomba: hanya kartu lomba, Lanjut nonaktif sebelum tanggal diisi', (await form.getAttribute('data-plan-step')) === '0' && (await page.getByLabel('Tanggal lomba 1').count()) === 1 && (await page.getByRole('group', { name: 'Hari lari' }).count()) === 0 && (await page.locator('[data-plan-next]').isDisabled()))
await page.getByLabel('Tanggal lomba 1').fill('2027-04-04')
await page.locator('[data-plan-next]').click()
check('langkah 2 Hari latihan', (await form.getAttribute('data-plan-step')) === '1' && (await page.getByRole('group', { name: 'Hari lari' }).count()) === 1 && (await page.getByLabel('Tanggal lomba 1').count()) === 0)
await page.locator('[data-plan-next]').click()
check('langkah 3 Titik awal', (await form.getAttribute('data-plan-step')) === '2' && (await page.getByLabel('Volume per minggu').count()) === 1)
await page.locator('[data-plan-next]').click()
await page.locator('[data-plan-next]').click()
await page.locator('[data-plan-preview]').waitFor()
check('langkah 5 Cek coach + pratinjau + Simpan', (await form.getAttribute('data-plan-step')) === '4' && (await page.getByRole('button', { name: 'Simpan program' }).isEnabled()))
await page.screenshot({ path: `${outDir}/wizard-3.png`, fullPage: true })
await page.locator('[data-plan-step-tab="0"]').click()
check('penanda langkah bisa diketuk untuk kembali; isian tetap', (await page.getByLabel('Tanggal lomba 1').inputValue()) === '2027-04-04')
await page.locator('[data-plan-step-tab="4"]').click()
await page.getByRole('button', { name: 'Simpan program' }).click()
await page.locator('[data-plan-view]').waitFor()
check('simpan program dari wizard', (await table('trainingPlans')).length === 1)

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
