/**
 * Uji end-to-end Phase 7 tahap 4–5 (rekaman detail GPX per lari, jenis lari) — Pixel 7.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`; fixture: node scripts/make-gpx-fixtures.mjs
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/streams-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/streams'
mkdirSync(outDir, { recursive: true })
const results = []
const openFolds = () => page.evaluate(() => document.querySelectorAll('[data-run-detail] details').forEach((d) => (d.open = true))) // 14U: Pola usaha, Kualitas data & alasan jenis terlipat
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const fx = (f) => resolve(f)

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', acceptDownloads: true })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
// 11B: kartu detail Progres terlipat bawaan — uji ini memeriksa isinya, jadi semua bagian dibuka
await context.addInitScript(() => localStorage.setItem('rt40-progress-open', JSON.stringify(['monthly', 'load', 'physio', 'prediction', 'intensity', 'trend', 'best', 'volume', 'habit', 'weekly', 'widget'])))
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
/** popup "Cek lari baru" (14N) muncul untuk GPX baru — lewati agar tidak menutupi langkah tes ini */
const skipRunChecks = async () => {
  for (let i = 0; i < 10; i++) {
    const skip = page.locator('[data-check-skip]')
    if (!(await skip.waitFor({ timeout: 1500 }).then(() => true, () => false))) return
    const id = await page.locator('[data-run-check]').getAttribute('data-run-check')
    await skip.click()
    await page.locator(`[data-run-check="${id}"]`).waitFor({ state: 'detached' })
  }
}
const importFiles = async (files) => {
  await page.getByTestId('activity-input').setInputFiles(files)
  await page.locator('[data-import-report]').waitFor()
  await skipRunChecks()
}

await page.goto(`${BASE}/#runs`)
await page.getByText('Import riwayat lari').waitFor()
check('teks import menyebut rekaman detail GPX', /rekaman detail/.test(await page.locator('main').innerText()))

// 1) Arsip Strava (ringkasan) + GPX duplikat lari Strava → rekaman ditautkan ke lari yang ada
await importFiles([fx('tests/fixtures/strava/strava-export.zip'), fx('tests/fixtures/strava/dup-of-strava.gpx')])
const rep1 = await page.locator('[data-import-report]').innerText()
check('GPX lari yang sudah ada → ditautkan (bukan lari baru)', /1 rekaman detail/.test(rep1), rep1.split('\n')[0])
const acts1 = (await table('activities')).length

// 2) GPX baru dari Zepp
await importFiles([fx('tests/fixtures/gpx/zepp-long-run.gpx'), fx('tests/fixtures/gpx/zepp-easy-run.gpx'), fx('tests/fixtures/gpx/zepp-fartlek.gpx')])
const streams = await table('activityStreams')
check('3 lari baru + rekaman detail', (await table('activities')).length === acts1 + 3 && streams.length === 4)
check('koordinat tidak disimpan', !JSON.stringify(streams).match(/-6\.2|106\.75|"lat"|"lon"/))
check('ringkasan: ajakan konfirmasi 4 lari', /4 lari/.test(await page.locator('[data-pending-confirm]').innerText()))
await page.locator('[data-pending-confirm]').click()
await page.locator('[data-history-filters]').waitFor()
check('riwayat filter "perlu konfirmasi": 4 lari ber-rekaman', (await page.locator('[data-activity][data-has-stream]').count()) === 4 && (await page.locator('[data-run-type-pending]').count()) === 4 && (await page.locator('[data-activity]:not([data-has-stream])').count()) === 0)

// 3) Detail lari panjang
await page.locator('[data-activity][data-has-stream]').filter({ hasText: 'Long run Zepp' }).getByRole('link').click()
await page.locator('[data-run-detail]').waitFor()
const sum = await page.locator('[data-run-summary]').innerText()
check('ringkasan: jarak ±10 km, HR, cadence ×2, elevasi', /(10|10[,.]0\d?|9[,.]9\d) km/.test(sum) && /172 spm/.test(sum) && /HR rata-rata/.test(sum), sum.replace(/\n/g, ' | ').slice(0, 160))
check('berhenti terdeteksi', /berhenti 1:0\d/.test(sum))
check('split per km: 10 baris', (await page.locator('[data-splits] tbody tr').count()) === 10)
check('negative split', (await page.locator('[data-halves]').getAttribute('data-halves')) === 'negative')
await openFolds()
const best = await page.locator('[data-best-efforts]').innerText()
check('usaha terbaik 1/5/10 km', /1 km/.test(best) && /5 km/.test(best) && /10 km/.test(best))
check('saran jenis: progresif (6:00 → 5:30)', (await page.locator('[data-run-type]').getAttribute('data-run-type')) === 'progression')
const why = await page.locator('[data-run-type-reasons]').innerText()
check('alasan progresif: pace per km tanpa detik "60" (bug 5:60, 14U)', /6:00 → 6:00/.test(why) && !/:60\b/.test(why), why.replace(/\n/g, ' '))
check('decoupling disembunyikan untuk lari progresif', (await page.locator('[data-decoupling-skipped]').count()) === 1)
await page.locator('[data-change-run-type]').click()
await page.locator('[data-pick="long"]').click()
await page.locator('[data-run-type-confirmed="true"][data-run-type="long"]').waitFor()
check('ganti jenis → Long run dikonfirmasi', ((await table('activities')).find((a) => a.name === 'Long run Zepp')?.runType?.type) === 'long')
await openFolds()
check('decoupling dihitung setelah dikonfirmasi lari rata (HR naik)', /Decoupling[\s\S]*%/.test(await page.locator('[data-decoupling]').innerText()) && (await page.locator('[data-decoupling-skipped]').count()) === 0)
await page.locator('[data-run-chart]').waitFor()
check('grafik pace tampil', (await page.locator('[data-run-chart="pace"] .recharts-line').count()) === 1)
await page.getByRole('group', { name: 'Pilih grafik' }).getByRole('button', { name: 'HR' }).click()
check('grafik HR', (await page.locator('[data-run-chart="hr"]').count()) === 1)
await openFolds()
check('kualitas data & catatan cadence', /per kaki/.test(await page.locator('[data-quality-notes]').innerText()))
await page.screenshot({ path: `${outDir}/01-detail.png`, fullPage: true })

// 3b) Fartlek: saran + daftar dorongan + konfirmasi
await page.getByRole('link', { name: /Riwayat lari/ }).click()
await page.locator('[data-activity][data-has-stream]').filter({ hasText: 'Fartlek Zepp' }).getByRole('link').click()
await page.locator('[data-run-type]').waitFor()
check('saran jenis: fartlek', (await page.locator('[data-run-type]').getAttribute('data-run-type')) === 'fartlek')
check('6 dorongan terdeteksi', (await page.locator('[data-surges] tbody tr').count()) === 6)
await openFolds()
check('alasan saran ditampilkan', /dorongan cepat/.test(await page.locator('[data-run-type-reasons]').innerText()))
await page.locator('[data-confirm-run-type]').click()
await page.locator('[data-run-type-confirmed="true"]').waitFor()
check('konfirmasi tersimpan', ((await table('activities')).find((a) => a.name === 'Fartlek Zepp')?.runType?.type) === 'fartlek')
await page.screenshot({ path: `${outDir}/02-fartlek.png`, fullPage: true })
await page.getByRole('link', { name: /Riwayat lari/ }).click()
await page.locator('[data-run-type-badge]').first().waitFor()
check('riwayat: badge jenis untuk yang dikonfirmasi', (await page.locator('[data-run-type-badge]').count()) === 2 && (await page.locator('[data-run-type-pending]').count()) === 2)
check('riwayat: chip filter jenis terkonfirmasi', /Fartlek/.test(await page.locator('[data-history-filters]').innerText()))

// 3c) Rekap mingguan/bulanan (tanpa program) di Ringkasan, detail dibuka manual
await page.goto(`${BASE}/#runs`)
await page.locator('[data-recap-headline]').waitFor()
check('rekap ringkas: detail tersembunyi', (await page.locator('[data-recap-runs]').count()) === 0)
await page.locator('[data-recap-more]').click()
check('rekap minggu ini: long run (dikonfirmasi) + lari Strava tanpa jenis — porsi santai disembunyikan (km berjenis < 50%, 10M)', /Minggu ini/.test(await page.locator('[data-recap-label]').innerText()) && /^2 lari$/.test(await page.locator('[data-recap-headline]').innerText().then((t) => t.trim())) && /1 lari tanpa jenis/.test(await page.locator('[data-recap-pending]').innerText()))
await page.getByRole('button', { name: 'Periode sebelumnya' }).click()
await page.locator('[data-recap-label]').filter({ hasText: 'Minggu lalu' }).waitFor()
await page.locator('[data-recap-runs]').filter({ hasText: 'Fartlek' }).waitFor()
const prevRuns = await page.locator('[data-recap-runs]').innerText()
check('rekap minggu lalu: fartlek (dikonfirmasi) + easy (saran)', /Fartlek/.test(prevRuns) && /\(saran\)/.test(prevRuns) && (await page.locator('[data-recap-pending]').count()) === 1, prevRuns.replace(/\n/g, ' | '))
await page.getByRole('group', { name: 'Periode rekap' }).getByRole('button', { name: 'Bulan' }).click()
await page.locator('[data-recap-label]').filter({ hasText: 'Desember 2026' }).waitFor()
check('rekap bulanan Desember', /\d+ lari/.test(await page.locator('[data-recap-headline]').innerText()))

// 3d) Tren progres (tab Progres, kartu dimuat terpisah)
await page.goto(`${BASE}/#runs/progress/trend`)
await page.locator('[data-progress]').waitFor()
check('tren progres: pace @ HR punya titik & rentang HR', (await page.locator('[data-progress-points] li').count()) >= 1 && /HR \d+–\d+/.test(await page.locator('[data-progress-bands]').innerText()))
check('tren progres: < 6 lari → tanpa arah', (await page.locator('[data-progress-trend]').getAttribute('data-progress-trend')) === 'none' && /Butuh ≥ 6 lari/.test(await page.locator('[data-progress-trend]').innerText()))
await page.getByRole('tab', { name: 'Decoupling' }).click()
check('tren progres: decoupling long run', /Long run Zepp/.test(await page.locator('[data-progress-points]').innerText()))
await page.getByRole('tab', { name: 'Segmen' }).click()
check('tren progres: rekor segmen 1 km', /Rekor 1 km/.test(await page.locator('[data-progress-trend]').innerText()))
await page.getByRole('tab', { name: 'Cadence' }).click()
check('tren progres: cadence di rentang pace', /spm/.test(await page.locator('[data-progress]').innerText()))

// 3e) Bandingkan 2 lari
await page.goto(`${BASE}/#runs/history`)
await page.locator('[data-activity][data-has-stream]').filter({ hasText: 'Fartlek Zepp' }).getByRole('link').click()
await page.locator('[data-compare-open]').click()
await page.locator('[data-compare-candidate]').first().waitFor()
check('pilihan pembanding: 3 lari ber-rekaman lain', (await page.locator('[data-compare-candidate]').count()) === 3)
await page.locator('[data-compare-candidate]').filter({ hasText: 'Easy run Zepp' }).click()
await page.locator('[data-compare]').waitFor()
const who = await page.locator('[data-compare] > div.grid').innerText()
check('A = lebih lama (Easy 11 Des), B = lebih baru (Fartlek 12 Des)', /A · lebih lama[\s\S]*Easy run Zepp[\s\S]*B · lebih baru[\s\S]*Fartlek Zepp/.test(who))
check('ringkasan banding 9 baris + selisih', (await page.locator('[data-compare-summary] tbody tr').count()) === 9 && /[−+]/.test(await page.locator('[data-compare-summary]').innerText()))
check('catatan jenis berbeda', /Jenis lari berbeda/.test(await page.locator('[data-compare-caveats]').innerText()))
await page.screenshot({ path: `${outDir}/04-compare.png`, fullPage: true })
await page.locator('[data-compare-chart] .recharts-line').first().waitFor({ state: 'attached' })
check('grafik tumpuk A & B', (await page.locator('[data-compare-chart] .recharts-line').count()) === 2)
check('split per km berdampingan', (await page.locator('[data-compare-splits] tbody tr').count()) >= 5)
await page.screenshot({ path: `${outDir}/04-compare.png`, fullPage: true })
await page.goto(`${BASE}/#runs/history`)
await page.locator('[data-activity]').first().waitFor()

// 4) Lari tanpa rekaman
await page.locator('[data-activity]:not([data-has-stream])').first().getByRole('link').click()
await page.getByText('Belum ada rekaman detail', { exact: true }).waitFor()
check('lari tanpa rekaman → penjelasan cara menambah', true)
check('lari tanpa rekaman → jenis bisa dipilih manual', (await page.locator('[data-change-run-type]').innerText()) === 'Pilih jenis')

// 5) Backup memuat rekaman
await page.goto(`${BASE}/#settings`)
const dl = page.waitForEvent('download')
await page.getByRole('button', { name: 'Export JSON' }).click()
const download = await dl
const bpath = `${outDir}/${download.suggestedFilename()}`
await download.saveAs(bpath)
const json = JSON.parse(readFileSync(bpath, 'utf8'))
check('cadangan memuat rekaman detail', json.counts.activityStreams === 4 && json.data.activities.filter((a) => a.runType).length === 2)

// 6) Hapus lari → rekaman ikut terhapus
await page.goto(`${BASE}/#runs/history`)
await page.locator('[data-activity]').first().waitFor()
const before = (await table('activityStreams')).length
await page.locator('[data-activity][data-has-stream]').filter({ hasText: 'Easy run Zepp' }).getByRole('link').click()
await page.locator('[data-delete-run]').click()
await page.getByRole('dialog').getByRole('button', { name: 'Hapus lari' }).click()
await page.locator('[data-history-filters]').waitFor()
check('hapus lari ikut menghapus rekaman', (await table('activityStreams')).length === before - 1)

// 7) Rekap dengan program aktif (program disuntik langsung ke IndexedDB)
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['trainingPlans', 'planWorkouts'], 'readwrite')
    tx.objectStore('trainingPlans').put({ id: 'p-e2e', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [], settings: { runDays: [0, 2], longRunDay: 0, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 15, longestKm: 10, runsPerWeek: 2, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
    const w = (id, date, kind, title, km) => tx.objectStore('planWorkouts').put({ id, planId: 'p-e2e', date, week: '2026-12-14', phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '', key: kind !== 'easy', strengthTemplateId: null, status: 'planned' })
    w('e2e-1', '2026-12-14', 'long', 'Long run', 10)
    w('e2e-2', '2026-12-16', 'quality', 'Tempo', 6)
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.goto(`${BASE}/#runs`)
await page.reload()
await page.locator('[data-recap-more]').click()
await page.locator('[data-recap-sessions]').waitFor()
const statuses = await page.locator('[data-recap-sessions] li').evaluateAll((els) => els.map((e) => e.getAttribute('data-status')))
check('rekap + program: long run sesuai, tempo hari ini dipenuhi lari kemarin (0.11.37, sama dengan Jadwal)', statuses.join() === 'match,done-unknown', statuses.join())
check('rekap + program: headline & rencana km', /^2 dari 2 sesi terencana dijalani/.test(await page.locator('[data-recap-headline]').innerText()) && /rencana 16 km/.test(await page.locator('[data-recap-km]').locator('..').innerText()))
await page.locator('[data-recap]').locator('..').screenshot({ path: `${outDir}/03-recap.png` })
const sesi = await page.locator('[data-recap-sessions]').innerText()
await page.goto(`${BASE}/#training/plan`)
await page.locator('[data-compact-row="e2e-2"]').waitFor()
const jadwal = await page.locator('[data-compact-row="e2e-2"]').innerText()
check('rekap sama dengan Jadwal: tempo dipenuhi lari kemarin', /dijalani Sel/.test(sesi) && /dijalani Selasa/i.test(jadwal) && /Selesai/.test(jadwal), `${sesi.replace(/\s+/g, ' ')} || ${jadwal.replace(/\s+/g, ' ')}`)

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
