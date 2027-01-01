/**
 * Uji end-to-end Phase 7 tahap 3 (Program & jadwal) — Pixel 7, jam dipatok 16 Des 2026.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`.
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/plan-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { closeDay, dayRows, openDay } from './lib/plan.mjs'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/plan'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const fx = (f) => resolve('tests/fixtures/strava', f)

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', acceptDownloads: true })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-16T07:00:00+07:00'))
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
const form = () => page.locator('[data-plan-form]')
const toStep = (n) => page.locator(`[data-plan-step-tab="${n}"]`).click()
const shot = (n) => page.screenshot({ path: `${outDir}/${n}.png`, fullPage: true })

// ---- Tanpa riwayat: form kosong, validasi ----
await page.goto(`${BASE}/#training/plan`)
await page.getByText('Belum ada program').waitFor()
check('tanpa program: empty state + tip import Strava', (await page.getByText('import riwayat Strava').count()) === 1)
check('form tersembunyi sampai "Buat program"', (await form().count()) === 0)
await page.locator('[data-plan-start]').click()
check('wizard mulai di langkah Lomba', (await form().getAttribute('data-plan-step')) === '0' && (await page.locator('[data-plan-step-tab="0"]').getAttribute('aria-current')) === 'step')
check('lomba kosong → pesan validasi & tombol Lanjut nonaktif', /tanggal belum diisi/.test(await page.locator('[data-plan-errors]').innerText()) && (await page.locator('[data-plan-next]').isDisabled()))

// ---- Import Strava sintetis, lalu titik awal terisi ----
await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').setInputFiles([fx('strava-export.zip')])
await page.locator('[data-import-report]').waitFor()
await page.goto(`${BASE}/#training/plan`)
await page.locator('[data-plan-start]').click()
await form().waitFor()
await toStep(2)
const weekly = Number((await page.getByLabel('Volume per minggu').inputValue()).replace(',', '.'))
check('titik awal terisi dari Strava', weekly > 0 && /riwayat Strava/.test(await form().innerText()), `${weekly} km/minggu`)
check('lari acuan terisi', (await page.getByLabel('Jarak acuan').count()) === 1 && (await page.getByLabel('Waktu acuan').inputValue()) !== '')

// ---- Lomba: 10K 4 Apr 2027 (target 45:00) + 21,1 km 12 Jun 2027 ----
await toStep(0)
await page.getByLabel('Tanggal lomba 1').fill('2027-04-04')
await page.getByLabel('Target lomba 1').fill('45:00')
await form().getByRole('button', { name: 'Tambah lomba' }).click()
await page.getByLabel('Tanggal lomba 2').fill('2027-06-12')
await form().getByRole('button', { name: 'Half (21,1)' }).nth(1).click()
check('langkah Lomba valid → Lanjut aktif', await page.locator('[data-plan-next]').isEnabled())
await toStep(4)
await page.locator('[data-plan-preview]').waitFor()
const verdicts = await page.locator('[data-race-assessment]').evaluateAll((els) => els.map((e) => e.getAttribute('data-race-assessment')))
check('pratinjau: 2 lomba dinilai', verdicts.length === 2, verdicts.join(', '))
check('target 45:00 → dinilai ambisius + saran kisaran', verdicts[0] === 'ambitious' && /lebih realistis/.test(await page.locator('[data-race-assessment]').first().innerText()))
check('lomba tanpa target → perkiraan saja', verdicts[1] === 'no-target' && /bukan target/.test(await page.locator('[data-race-assessment]').nth(1).innerText()))
check('pratinjau: jumlah minggu & puncak volume', /Minggu\s*\d+/.test(await page.locator('[data-plan-preview]').innerText()))
// hari lari: hilangkan Sabtu (long run tetap Minggu)
await toStep(1)
await form().getByRole('group', { name: 'Hari lari' }).getByRole('button', { name: 'Sab' }).click()
check('hari lari bisa diubah', (await form().getByRole('group', { name: 'Hari lari' }).getByRole('button', { name: 'Sab' }).getAttribute('aria-pressed')) === 'false')
await toStep(4)
await shot('01-form')
await page.getByRole('button', { name: 'Simpan program' }).click()
await page.locator('[data-plan-view]').waitFor()

// ---- Tampilan program ----
const plans = await table('trainingPlans')
const wos = await table('planWorkouts')
check('tersimpan: 1 program + jadwal', plans.length === 1 && wos.length > 40, `${wos.length} workout`)
check('tidak ada workout sebelum hari ini', wos.every((w) => w.date >= '2026-12-16'))
check('hari lomba ada di jadwal', wos.some((w) => w.kind === 'race' && w.date === '2027-04-04') && wos.some((w) => w.kind === 'race' && w.date === '2027-06-12'))
check('tidak ada lari hari Sabtu (kecuali lomba)', wos.filter((w) => w.kind !== 'strength' && w.kind !== 'race' && new Date(`${w.date}T00:00:00Z`).getUTCDay() === 6).length === 0)
await page.locator('[data-plan-manage]').click()
check('countdown lomba (Kelola program)', /109\s*hari lagi/i.test(await page.locator('[data-races]').innerText()))
await page.locator('[data-plan-manage-back]').click()
await page.locator('[data-plan-view]').waitFor()
check('minggu ini tampil', /Minggu 1 dari \d+ · minggu ini/.test(await page.locator('[data-week-label]').innerText()))
check('baris hari ini disorot', await page.locator('[data-days] [data-compact-row]').evaluateAll((els) => els.some((e) => e.className.includes('border-volt/60'))))
check('Paket G: daftar hari ringkas, tanpa kartu panjang di halaman', (await page.locator('[data-days] li[data-status] [data-status-label]').count()) === 0 && (await dayRows(page).count()) >= 3)
await shot('02-view')

// Tandai selesai / lewati / batalkan
let card = await openDay(page, '[data-status="planned"]')
check('ketuk baris → popup kartu lengkap', (await card.locator('[data-status-label]').count()) === 1)
await card.getByRole('button', { name: 'Selesai' }).click()
await page.locator('[data-day-sheet] > li[data-status="done"]').waitFor()
await closeDay(page)
check('tandai Selesai', (await dayRows(page, '[data-status="done"]').count()) === 1)
card = await openDay(page, '[data-status="done"]')
await card.getByRole('button', { name: 'Batalkan tanda' }).click()
await page.locator('[data-day-sheet] > li[data-status="planned"]').waitFor()
await card.getByRole('button', { name: 'Lewati' }).click()
const skipSheet = page.locator('[data-skip-sheet]')
await skipSheet.waitFor()
check('lewati: alasan wajib dulu (tombol mati sebelum memilih)', await skipSheet.locator('[data-skip-submit]').isDisabled() && (await skipSheet.locator('[data-skip-reason]').count()) === 8)
await skipSheet.locator('[data-skip-reason="other"]').click()
check('lewati: "Lainnya" wajib keterangan', await skipSheet.locator('[data-skip-submit]').isDisabled())
await skipSheet.locator('[data-skip-reason="family"]').click()
await skipSheet.locator('[data-skip-note]').fill('nikahan sepupu')
check('lewati: alasan dipilih → bisa disimpan', await skipSheet.locator('[data-skip-submit]').isEnabled())
await shot('02b-lewati-alasan')
await skipSheet.locator('[data-skip-submit]').click()
await page.locator('[data-day-sheet] > li[data-status="skipped"]').waitFor()
await closeDay(page)
check('batalkan & lewati', (await dayRows(page, '[data-status="skipped"]').count()) === 1 && (await dayRows(page, '[data-status="done"]').count()) === 0)
const skippedCard = await openDay(page, '[data-status="skipped"]')
check('lewati: badge "Dilewati · Acara keluarga" + keterangan', /Dilewati · Acara keluarga/.test(await skippedCard.locator('[data-status-label]').innerText()) && /nikahan sepupu/.test(await skippedCard.innerText()))
const savedSkip = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => { const q = r.result.transaction('planWorkouts').objectStore('planWorkouts').getAll(); q.onsuccess = () => res(q.result.find((w) => w.status === 'skipped')?.skip ?? null) }
}))
check('lewati: alasan tersimpan', savedSkip?.reason === 'family' && savedSkip?.note === 'nikahan sepupu', JSON.stringify(savedSkip))
await skippedCard.getByRole('button', { name: 'Batalkan tanda' }).click()
await page.locator('[data-day-sheet] > li[data-status="planned"]').waitFor()
await closeDay(page)
const cleared = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => { const q = r.result.transaction('planWorkouts').objectStore('planWorkouts').getAll(); q.onsuccess = () => res(q.result.filter((w) => w.skip).length) }
}))
check('batalkan tanda: alasan ikut dihapus', cleared === 0)
await (await openDay(page, '[data-status="planned"]')).getByRole('button', { name: 'Lewati' }).click()
await skipSheet.locator('[data-skip-reason="sick"]').click()
check('lewati karena sakit: info skor disiplin', (await skipSheet.locator('[data-skip-health]').count()) === 1)
await skipSheet.locator('[data-skip-submit]').click()
await page.locator('[data-day-sheet] > li[data-status="skipped"]').waitFor()
await closeDay(page)

// Navigasi minggu
await page.getByRole('button', { name: 'Minggu berikutnya' }).click()
check('navigasi minggu', /Minggu 2 dari/.test(await page.locator('[data-week-label]').innerText()) && (await page.getByRole('button', { name: 'Kembali ke minggu ini' }).count()) === 1)
await page.getByRole('button', { name: 'Kembali ke minggu ini' }).click()
await page.locator('[data-plan-manage]').click()
await page.getByText(/Rencana vs tercatat per minggu/).click()
check('tabel semua minggu', (await page.locator('[data-weeks-table] tbody tr').count()) > 20)

// Dashboard
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-today-card]').waitFor()
check('Beranda: kartu latihan + hitung mundur lomba', (await page.locator('[data-today-card]').count()) === 1 && /hari lagi/.test(await page.locator('[data-home-race]').innerText()))

await page.goto(`${BASE}/#training/plan`)
await page.locator('[data-plan-view]').waitFor()

// Susun ulang: strength 0 → strength hilang dari hari ini ke depan, status lama tetap
await page.locator('[data-plan-manage]').click()
await page.getByRole('button', { name: /Ubah \/ susun ulang/ }).click()
await form().waitFor()
check('form susun ulang terisi lomba lama', (await page.locator('[data-race-row]').count()) === 2)
await form().getByLabel('Strength / minggu').selectOption('0')
await page.getByRole('button', { name: 'Susun ulang mulai hari ini' }).click()
await page.locator('[data-plan-view]').waitFor()
const wos2 = await table('planWorkouts')
check('susun ulang: tanpa strength baru; yang sudah ditandai Lewati tetap (0.11.37)', wos2.every((w) => w.kind !== 'strength' || w.status === 'skipped'), JSON.stringify(wos2.filter((w) => w.kind === 'strength').map((w) => [w.date, w.status])))
check('susun ulang: sesi hari ini yang dilewati tetap, alasannya utuh', wos2.filter((w) => w.skip?.reason === 'sick').length === 1)
check('susun ulang: tetap satu program', (await table('trainingPlans')).length === 1)

// Backup memuat program
await page.goto(`${BASE}/#settings`)
const dl = page.waitForEvent('download')
await page.getByRole('button', { name: 'Export JSON' }).click()
const download = await dl
const bpath = `${outDir}/${download.suggestedFilename()}`
await download.saveAs(bpath)
const json = JSON.parse(readFileSync(bpath, 'utf8'))
check('cadangan memuat program & jadwal', json.counts.trainingPlans === 1 && json.counts.planWorkouts === wos2.length)

// Hapus program
await page.goto(`${BASE}/#training/plan/program`)
await page.getByRole('button', { name: 'Hapus program' }).click()
await page.getByRole('dialog').getByRole('button', { name: 'Hapus program' }).click()
await page.getByText('Belum ada program').waitFor()
check('hapus program', (await table('trainingPlans')).length === 0 && (await table('planWorkouts')).length === 0 && (await table('activities')).length > 0)

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
