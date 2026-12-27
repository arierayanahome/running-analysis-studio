/**
 * Uji end-to-end 15K — analisa video: cek cepat sebelum analisa, sambung ke lari tercatat, rekam ulang setelah drill.
 * Data sesi & lari SINTETIS diisi langsung ke IndexedDB; cek cepat memakai fixture video sintetis (tanpa orang).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/video15k-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/video15k'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'] })
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND/i.test(m.text()) && errors.push(m.text()))
await page.clock.setFixedTime(new Date('2026-12-27T08:00:00+07:00'))

const put = (stores) =>
  page.evaluate(
    (stores) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('running-analysis-studio')
        req.onsuccess = () => {
          const db = req.result
          const tx = db.transaction(Object.keys(stores), 'readwrite')
          for (const [name, rows] of Object.entries(stores)) rows.forEach((r) => tx.objectStore(name).put(r))
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
    stores,
  )
const session = (id, date, cad, pace, extra = {}) => ({
  session: {
    id, date, videoName: `sintetis-${date}.mp4`, videoDuration: 10, videoWidth: 1920, videoHeight: 1080, sourceFps: 100, cameraAngle: 'side-right', analysisStatus: 'completed', createdAt: Date.parse(date), segmentStart: 0, segmentEnd: 8, dataVersion: 2,
    qualitySummary: { overall: 'ready', items: [], analysisFps: 100, advice: [] },
    bioSummary: { view: 'side', direction: 'right', effectiveFps: 100, uniqueFrames: 800, reliableFrames: 780, steps: 22, strides: 10, viewConsistent: true, shoulderRatio: 0.2, cameraMoving: false, notes: [] },
    run: pace === null ? null : { activityId: `r-${id}`, basis: 'minute', atSec: 600, paceSec: pace, hr: 140, cad: null, linkedAt: 1 },
    ...extra,
  },
  result: { id: `m-${id}`, sessionId: id, key: 'cadence', category: 'running-metrics', metricName: 'Cadence (perkiraan)', unit: 'spm', value: cad, variation: 2, confidence: 'high', samples: 20, timestamp: null, notes: 'sintetis', side: null, reason: null },
})

await page.goto(`${BASE}/#history`)
await page.locator('[data-start-steps]').waitFor()

// 1) Pengingat rekam ulang: sesi 21 Nov berfokus "cadence jauh di bawah kisaran" (36 hari lalu)
const OLD = session('s-old', '2026-10-03', 170, 340)
const A = session('s-a', '2026-11-21', 140, 410)
await put({ sessions: [OLD.session, A.session], analysisResults: [OLD.result, A.result] })
await page.reload()
const rr = page.locator('[data-rerecord]')
await rr.waitFor()
const rt = await rr.innerText()
check('pengingat rekam ulang untuk sesi 21 Nov (≥ 28 hari, fokus perbaikan)', (await rr.getAttribute('data-rerecord')) === 's-a' && /5 minggu sejak fokus/.test(rt) && /cadence jauh di bawah/i.test(rt), rt.replace(/\s+/g, ' '))
check('pengingat menyebut drill, sudut & pace yang sama', /Drill: /.test(rt) && /samping \(kanan\)/i.test(rt) && /pace ±6:50 \/km/.test(rt))
check('tombol Rekam ulang → Analisa video baru', (await rr.locator('[data-rerecord-go]').getAttribute('href')) === '#analysis')
await page.screenshot({ path: `${outDir}/1-pengingat.png` })
await rr.locator('[data-rerecord-dismiss]').click()
await page.waitForTimeout(400)
await page.reload()
await page.locator('[data-latest-compare]').waitFor()
check('pengingat bisa ditutup (tetap tertutup setelah dibuka ulang)', (await page.locator('[data-rerecord]').count()) === 0)

// 2) Sesi baru 19 Des + lari tercatat di jam yang sama; sesi 10 Des pace jauh beda
const start = Date.UTC(2026, 11, 18, 23, 2) // 06:02 WIB
const C = session('s-c', '2026-12-10', 168, 330)
const B = session('s-b', '2026-12-19', 166, null, { recordedAt: start + 19 * 60000 })
const t = [], d = [], hr = [], cad = []
for (let i = 0; i <= 2700; i++) {
  t.push(i)
  d.push(i * 2.5)
  hr.push(130 + Math.floor(i / 100))
  cad.push(164)
}
await put({
  sessions: [C.session, B.session],
  analysisResults: [C.result, B.result],
  activities: [
    { id: 'act-1', source: 'gpx', dedupeKey: 'gpx:sintetis:1', name: 'Easy run', sport: 'run', sportRaw: 'running', startTime: start, date: '2026-12-19', distanceKm: 6.75, movingSec: 2700, elapsedSec: 2700, elevationGainM: null, avgHr: 143, maxHr: 158, importedAt: 1 },
    { id: 'act-2', source: 'gpx', dedupeKey: 'gpx:sintetis:2', name: 'Lari sore', sport: 'run', sportRaw: 'running', startTime: start + 11 * 3600000, date: '2026-12-19', distanceKm: 3, movingSec: 1260, elapsedSec: 1260, elevationGainM: null, avgHr: 150, maxHr: 165, importedAt: 1 },
  ],
  activityStreams: [{ activityId: 'act-1', version: 1, source: 'gpx', fileName: 'sintetis.gpx', startTime: start, t, d, moving: t.map(() => true), ele: null, hr, cad, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 }],
})

// tulis langsung ke IndexedDB melewati cache Dexie → muat ulang halaman
await page.goto(`${BASE}/#history/s-b`)
await page.reload()
const lr = page.locator('[data-linked-run]')
await lr.waitFor()
const opts = lr.locator('[data-run-option]')
check('laporan: 2 lari di hari itu, yang jamnya cocok di atas', (await opts.count()) === 2 && (await opts.first().getAttribute('data-run-option')) === 'act-1' && /jam cocok/.test(await opts.first().innerText()))
await opts.first().click()
await page.locator('[data-linked-run="minute"]').waitFor()
const stats = (await lr.locator('[data-run-stats]').innerText()).replace(/\s+/g, ' ')
check('angka dari menit rekaman (±30 dtk): pace 6:40, HR, cadence jam 164', /6:40 pace/.test(stats) && /141 HR/.test(stats) && /164 cadence jam/.test(stats), stats)
check('menit rekaman 06.21 (menit ke-19:00)', /06\.21/.test(await lr.locator('[data-run-basis]').innerText()) && /19:00/.test(await lr.locator('[data-run-basis]').innerText()), await lr.locator('[data-run-basis]').innerText())
const cc = lr.locator('[data-cadence-check]')
check('cek silang: cadence video 166 ≈ jam 164 (selisih 1%)', (await cc.getAttribute('data-cadence-check')) === 'ok' && /166 ≈ jam 164/.test(await cc.innerText()) && /selisih 1%/.test(await cc.innerText()))
await page.screenshot({ path: `${outDir}/2-lari.png`, fullPage: true })
await lr.getByRole('button', { name: 'Maju 1 menit' }).click()
await page.waitForFunction(() => /06\.22/.test(document.querySelector('[data-run-basis]')?.textContent ?? ''))
check('menit bisa digeser ±1 menit', true)
await page.locator('[data-linked-run] [data-run-stats]').screenshot({ path: `${outDir}/2b-angka.png` })

// 3) Sesi terakhir: pembanding pace mirip + kemajuan fokus
await page.goto(`${BASE}/#history`)
const lc = page.locator('[data-latest-compare]')
await lc.waitFor()
await page.waitForTimeout(300)
check('pembanding = sesi 21 Nov (pace mirip), bukan 10 Des', /21 Nov/.test(await lc.locator('[data-latest-sub]').innerText()), await lc.locator('[data-latest-sub]').innerText())
check('pace ditampilkan: 6:40 vs 6:50 (selisih 10 dtk)', /6:40 vs 6:50/.test(await lc.locator('[data-latest-pace]').innerText()) && /10 dtk/.test(await lc.locator('[data-latest-pace]').innerText()))
check('1 sesi dilewati karena pace selisih > 20 dtk/km', /^1 sesi sudut sama tidak dibandingkan/.test(await lc.locator('[data-latest-skipped]').innerText()))
const fp = lc.locator('[data-focus-progress]')
check('fokus sebelumnya: "Tidak lagi di luar kisaran umum" (140 → 166 spm)', (await fp.getAttribute('data-focus-progress')) === 'resolved' && /140 spm → 166 spm|140 → 166/.test((await fp.innerText()).replace(/\s+/g, ' ')), (await fp.innerText()).replace(/\s+/g, ' '))
check('tanpa pengingat (sudah direkam ulang)', (await page.locator('[data-rerecord]').count()) === 0)
await lc.screenshot({ path: `${outDir}/3-banding.png` })

// 4) Lepas sambungan → pace tidak diketahui → dibandingkan dengan sesi terbaru bersudut sama
await page.goto(`${BASE}/#history/s-b`)
await page.locator('[data-run-unlink]').click()
await page.locator('[data-linked-run="none"]').waitFor()
await page.goto(`${BASE}/#history`)
await lc.waitFor()
await page.waitForTimeout(300)
check('tanpa sambungan: catatan "Pace tidak diketahui", pembanding 10 Des', /Pace tidak diketahui/.test(await lc.locator('[data-latest-pace]').innerText()) && /10 Des/.test(await lc.locator('[data-latest-sub]').innerText()))

// 5) Cek cepat: video sintetis tanpa orang → analisa ditahan dengan alasan; "Tetap analisa" lanjut
await page.goto(`${BASE}/#settings`)
await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 20000 }).catch(() => {})
await page.goto(`${BASE}/#analysis`)
await page.getByTestId('video-input').setInputFiles(fileURLToPath(new URL('../tests/fixtures/video/h264-50fps-rot90.mp4', import.meta.url)))
await page.getByText(/^(Ready|Warning|Insufficient Quality)$/).filter({ visible: true }).first().waitFor({ timeout: 60000 })
await page.getByRole('radio', { name: /Samping kanan/ }).click()
const poseCard = () => page.locator('section', { hasText: 'Analisa AI · pose' }).filter({ visible: true })
const install = page.getByRole('button', { name: 'Pasang model AI' }).filter({ visible: true })
if (await install.count()) await install.first().click()
await poseCard().getByRole('button', { name: 'Mulai analisa AI' }).waitFor({ timeout: 120000 })
check('sebelum mulai: keterangan cek cepat ±3 dtk', /cek cepat ±3 dtk/.test(await poseCard().innerText()))
const t0 = Date.now()
await poseCard().getByRole('button', { name: 'Mulai analisa AI' }).click()
const blocked = page.locator('[data-quick-blocked]')
await blocked.waitFor({ timeout: 90000 })
const qtxt = (await blocked.innerText()).replace(/\s+/g, ' ')
check('tanpa pelari → analisa ditahan, alasan jelas (0 dari 12 frame)', /Pelari hanya terdeteksi di 0 dari 12 frame/.test(qtxt) && (await blocked.locator('[data-quick-check="bad"]').count()) === 1, `${qtxt.slice(0, 160)} · ${((Date.now() - t0) / 1000).toFixed(1)} dtk (termasuk muat model)`)
check('pilihan: Pilih video lain / Tetap analisa', (await blocked.locator('[data-quick-other]').count()) === 1 && (await blocked.locator('[data-quick-continue]').count()) === 1)
check('tidak ada sesi tersimpan saat ditahan', (await page.evaluate(() => new Promise((r) => { const q = indexedDB.open('running-analysis-studio'); q.onsuccess = () => { const g = q.result.transaction('sessions').objectStore('sessions').count(); g.onsuccess = () => { q.result.close(); r(g.result) } } }))) === 4)
await blocked.screenshot({ path: `${outDir}/4-cek-cepat.png` })
await blocked.locator('[data-quick-continue]').click()
await poseCard().getByRole('button', { name: 'Batalkan analisa' }).waitFor({ timeout: 30000 })
check('"Tetap analisa" → analisa penuh berjalan (tanpa cek ulang)', !/Cek cepat video/.test(await poseCard().innerText()))
await poseCard().getByRole('button', { name: 'Batalkan analisa' }).click()

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
