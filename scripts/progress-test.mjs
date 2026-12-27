/**
 * Uji end-to-end Phase 5 tahap 2 (Riwayat, Bandingkan, Progres, Dashboard) — Pixel 7.
 * Data sesi SINTETIS diisi langsung ke IndexedDB (tanpa video).
 * Prasyarat: `npm run build` lalu `npm run preview -- --port 4173`.
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/progress-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/progress'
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
const requests = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND/i.test(m.text()) && errors.push(m.text()))
page.on('request', (r) => requests.push(r.url()))

await page.goto(`${BASE}/#history`)
await page.locator('[data-start-steps]').waitFor()
check('tab Video kosong (14X): kartu 3 langkah + satu tombol, tanpa filter/kartu kosong/tren karangan', (await page.locator('[data-new-analysis]').count()) === 1 && (await page.locator('[data-start-step]').count()) === 3 && (await page.locator('[data-session-filters], [data-home-video-empty], [data-offline-compact], [data-latest-compare], [data-session]').count()) === 0)
check('Recharts tidak dimuat di tab Video (daftar)', !requests.some((u) => /ProgressPage/i.test(u)))

// ---- Seed: 4 sesi samping kanan (100 fps), 1 sesi samping kanan 25 fps + Low, 1 sesi depan ----
const seed = await page.evaluate(async () => {
  const day = (d) => `2026-12-${String(d).padStart(2, '0')}`
  const quality = (fps) => ({ overall: fps >= 50 ? 'ready' : 'warning', items: [], analysisFps: fps, advice: [] })
  const bio = (fps, view = 'side') => ({ view, direction: 'right', effectiveFps: fps, uniqueFrames: 900, reliableFrames: 880, steps: 30, strides: 14, viewConsistent: true, shoulderRatio: 0.2, cameraMoving: false, notes: [] })
  const specs = [
    { d: 1, angle: 'side-right', fps: 100, cad: 166, lean: 5, sym: 2, conf: 'high' },
    { d: 4, angle: 'side-right', fps: 100, cad: 170, lean: 6, sym: 3, conf: 'high' },
    { d: 7, angle: 'side-right', fps: 25, cad: 150, lean: 3, sym: 9, conf: 'low' },
    { d: 9, angle: 'side-right', fps: 100, cad: 174, lean: 6, sym: 2, conf: 'medium' },
    { d: 11, angle: 'side-right', fps: 100, cad: 178, lean: 7, sym: 1.5, conf: 'high' },
    { d: 12, angle: 'front', fps: 100, cad: 176, lean: 1, sym: 2, conf: 'high' },
  ]
  const sessions = []
  const rows = []
  specs.forEach((s, i) => {
    const id = crypto.randomUUID()
    const view = s.angle === 'front' ? 'frontal' : 'side'
    sessions.push({
      id, date: day(s.d), videoName: `sintetis-${s.d}.mp4`, videoDuration: 10, videoWidth: 1920, videoHeight: 1080, sourceFps: s.fps,
      cameraAngle: s.angle, analysisStatus: 'completed', createdAt: 1000 + i, segmentStart: 0, segmentEnd: 10, dataVersion: 2,
      qualitySummary: quality(s.fps), bioSummary: bio(s.fps, view),
      poseSummary: { analyzed: 900, duplicates: 0, unread: 0, poseDetectedPct: 99, bodyCompletePct: 98, readablePct: 95, levels: { high: 800, medium: 60, low: 20, insufficient: 20 }, delegate: 'GPU', elapsedMs: 30000, stride: 1 },
    })
    const m = (key, category, label, unit, value, variation, confidence) => ({ id: crypto.randomUUID(), sessionId: id, key, category, metricName: label, unit, value, variation, confidence, samples: 20, timestamp: null, notes: 'sintetis', side: null, reason: null })
    rows.push(m('cadence', 'running-metrics', 'Cadence (perkiraan)', 'spm', s.cad, 2, s.conf))
    rows.push(m('step-time-symmetry', 'symmetry', 'Simetri waktu langkah', '%', s.sym, null, s.conf))
    if (view === 'side') rows.push(m('trunk-lean', 'posture', 'Condong batang tubuh', '°', s.lean, 1.5, s.conf))
    else rows.push(m('lateral-lean', 'posture', 'Condong ke samping', '°', s.lean, 1, s.conf))
  })
  await new Promise((resolve, reject) => {
    const req = indexedDB.open('running-analysis-studio')
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      const tx = db.transaction(['sessions', 'analysisResults'], 'readwrite')
      sessions.forEach((s) => tx.objectStore('sessions').put(s))
      rows.forEach((r) => tx.objectStore('analysisResults').put(r))
      tx.oncomplete = () => {
        db.close()
        resolve()
      }
      tx.onerror = () => reject(tx.error)
    }
  })
  return sessions.map((s) => s.id)
})
check('6 sesi sintetis diisi', seed.length === 6)

// ---- Tab Video dengan data ----
await page.reload()
await page.locator('[data-dashboard-latest]').waitFor()
check('tab Video: biomekanika sesi terakhir (depan)', (await page.locator('[data-dashboard-latest]').innerText()).includes('176'))
// Sesi terakhir = depan: tren hanya punya 1 sesi depan → belum cukup
check('14X: sesi terakhir depan tanpa pembanding depan → tanpa angka selisih', (await page.locator('[data-latest-compare="none"]').count()) === 1 && (await page.locator('[data-delta]').count()) === 0 && /belum ada sesi depan\/belakang sebelumnya/.test(await page.locator('[data-latest-sub]').innerText()))
await page.screenshot({ path: `${outDir}/dashboard.png`, fullPage: true })

// ---- Riwayat: kartu, filter ----
await page.goto(`${BASE}/#history`)
await page.locator('[data-session]').first().waitFor()
check('riwayat: 6 kartu sesi', (await page.locator('[data-session]').count()) === 6)
check('kartu menampilkan metrik kunci', (await page.locator('[data-chip="cadence"]').count()) === 6)
await page.getByRole('button', { name: /^Depan\/belakang/ }).click()
await page.waitForTimeout(300)
check('filter depan/belakang', (await page.locator('[data-session]').count()) === 1)
await page.getByRole('button', { name: /^Samping/ }).click()
await page.waitForTimeout(300)
check('filter samping', (await page.locator('[data-session]').count()) === 5)
await page.screenshot({ path: `${outDir}/history.png`, fullPage: true })

// ---- Bandingkan: sebanding ----
await page.getByRole('button', { name: 'Bandingkan' }).click()
await page.locator(`[data-session="${seed[1]}"]`).click()
await page.locator(`[data-session="${seed[4]}"]`).click()
await page.getByRole('button', { name: 'Bandingkan 2 sesi' }).click()
await page.getByRole('heading', { name: 'Bandingkan sesi' }).waitFor()
check('URL perbandingan: sesi lama dulu', page.url().endsWith(`#history/compare/${seed[1]}/${seed[4]}`))
check('label Sebanding', (await page.locator('[data-comparability]').getAttribute('data-comparability')) === 'comparable')
check('cadence 170→178 berubah (> variasi gabungan)', (await page.locator('[data-compare="cadence"]').getAttribute('data-status')) === 'changed')
check('condong 6→7 tidak berubah bermakna', (await page.locator('[data-compare="trunk-lean"]').getAttribute('data-status')) === 'no-change')
check('catatan "bukan berarti membaik"', await page.getByText(/bukan berarti teknik membaik/).isVisible())
await page.screenshot({ path: `${outDir}/compare.png`, fullPage: true })

// ---- Bandingkan: sebagian (25 fps, Low) ----
await page.goto(`${BASE}/#history/compare/${seed[1]}/${seed[2]}`)
// Hanya hash yang berubah: tunggu halaman merender pasangan baru (bukan elemen lama).
await page.locator('[data-comparability]:not([data-comparability="comparable"])').waitFor({ timeout: 5000 }).catch(() => {})
await page.waitForTimeout(300)
check('25 fps vs 100 fps → Sebagian + alasan FPS', (await page.locator('[data-comparability]').getAttribute('data-comparability')) === 'partial' && (await page.getByText(/FPS berbeda/).isVisible()))
check('metrik Low tidak dibandingkan', (await page.locator('[data-compare="cadence"]').getAttribute('data-status')) === 'not-compared')

// ---- Bandingkan: tidak sebanding ----
await page.goto(`${BASE}/#history/compare/${seed[4]}/${seed[5]}`)
// Hanya hash yang berubah: tunggu pasangan baru dirender (elemen pasangan sebelumnya masih "partial").
await page.locator('[data-comparability="not-comparable"]').waitFor({ timeout: 5000 }).catch(() => {})
await page.waitForTimeout(300)
check('samping vs depan → Tidak sebanding, tanpa angka dibandingkan', (await page.locator('[data-comparability]').getAttribute('data-comparability')) === 'not-comparable' && (await page.locator('[data-compare]').count()) === 0)

// ---- Progres (Recharts lazy) ----
const before = requests.length
await page.goto(`${BASE}/#history/progress`)
await page.locator('[data-chart]').waitFor({ timeout: 10000 })
check('grafik progres tampil', true)
check('chunk grafik dimuat saat halaman Progres', requests.slice(before).some((u) => /ProgressPage/.test(u)))
const lineDots = await page.locator('[data-chart] svg circle').count()
check('titik: 4 High/Medium + 1 Low (cincin)', lineDots >= 5, `${lineDots} circle`)
check('tabel data per sesi (5 sesi samping kanan)', (await page.locator('[data-table] tbody tr').count()) === 5)
const tableText = await page.locator('[data-table]').innerText()
check('tabel memuat label Low', /Low/.test(tableText))
await page.screenshot({ path: `${outDir}/progress.png`, fullPage: true })
// tooltip
const box = await page.locator('[data-chart]').boundingBox()
await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2)
check('tooltip saat hover', await page.getByText(/11 Des 2026/).first().isVisible().catch(() => false))
await page.getByRole('button', { name: /Depan/ }).click()
check('kelompok depan: 1 sesi → butuh 2', await page.locator('[data-chart-empty]').isVisible())

// ---- Dashboard tren setelah sesi depan dihapus ----
await page.goto(`${BASE}/#history/${seed[5]}`)
await page.getByRole('button', { name: 'Hapus sesi ini' }).click()
await page.getByRole('dialog').getByRole('button', { name: 'Hapus' }).click()
await page.waitForURL(/#history$/)
await page.locator('[data-session]').first().waitFor()
await page.getByRole('button', { name: 'Semua', exact: true }).click()
await page.waitForTimeout(300)
const left = await page.locator('[data-session]').count()
check('hapus sesi → kembali ke Riwayat, sesi hilang', left === 5 && (await page.locator(`[data-session="${seed[5]}"]`).count()) === 0, `${left} sesi`)
await page.goto(`${BASE}/#history`)
await page.locator('[data-latest-compare="prev"]').waitFor({ timeout: 5000 }).catch(() => {})
// 14X: 11 Des (178) vs 9 Des (174, Medium): selisih 4 > ambang 3 spm → naik; condong 7 vs 6 → dalam variasi
check('tab Video: sesi samping terakhir vs sebelumnya (cadence ▲ +4, condong dalam variasi)', /9 Des/.test(await page.locator('[data-latest-sub]').innerText()) && (await page.locator('[data-latest-metric="cadence"] [data-delta]').innerText()) === '▲ +4 spm' && (await page.locator('[data-latest-metric="trunk-lean"] [data-delta]').innerText()) === 'dalam variasi')
await page.screenshot({ path: `${outDir}/dashboard-trend.png`, fullPage: true })

// ---- Offline ----
await context.setOffline(true)
await page.goto(`${BASE}/#history/progress`).catch(() => {})
await page.reload()
check('grafik progres tetap terbuka offline', await page.locator('[data-chart]').waitFor({ timeout: 10000 }).then(() => true, () => false))
await context.setOffline(false)

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
