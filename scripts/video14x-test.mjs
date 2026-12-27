/**
 * Uji end-to-end Phase 14X — halaman Video lebih rapi (Pixel 7). Data sesi SINTETIS diisi langsung ke IndexedDB (tanpa video):
 * pengguna baru (kartu 3 langkah, satu tombol), tab Sesi|Progres di atas, sesi terakhir vs sesi sebelumnya bersudut sama,
 * filter satu baris, baris sesi ringkas, Laporan (tanpa nomor bagian, Fokus berikutnya, tautan Teknik lari, detail terlipat),
 * teks codec ramah di Analisa baru.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/video14x-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/video14x'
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


const H = () => page.evaluate(() => document.documentElement.scrollHeight)
const y = async (sel) => (await page.locator(sel).first().boundingBox()).y

// 1) Pengguna baru
await page.goto(`${BASE}/#history`)
await page.locator('[data-start-steps]').waitFor()
await page.waitForTimeout(500)
const steps = await page.locator('[data-start-step]').count()
check('kosong: kartu 3 langkah (pasang model → rekam → pilih) + satu tombol', steps === 3 && (await page.locator('[data-new-analysis]').count()) === 1 && /Pasang model AI/.test(await page.locator('[data-start-step="1"]').innerText()) && /Pilih video lari/.test(await page.locator('[data-new-analysis]').innerText()))
check('tips rekam langsung terlihat (samping, seluruh badan, H.264)', await page.locator('[data-start-tips]').isVisible() && /samping/.test(await page.locator('[data-start-tips]').innerText()) && /H\.264/.test(await page.locator('[data-start-tips]').innerText()))
check('kosong: tanpa tab, filter, daftar, & tombol ganda', (await page.locator('nav[aria-label="Bagian riwayat"], [data-session-filters], [data-session], [data-empty-new-analysis], [data-ai-offer]').count()) === 0)
await page.screenshot({ path: `${outDir}/01-kosong.png`, fullPage: true })

// 2) Ada sesi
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
await page.reload()
await page.locator('[data-latest-compare]').waitFor()
await page.waitForTimeout(400)
check('tab Sesi | Progres di atas tombol Analisa', (await y('nav[aria-label="Bagian riwayat"]')) < (await y('[data-new-analysis]')))
check('sesi terakhir = depan, belum ada pembanding depan → tanpa angka selisih', (await page.locator('[data-latest-compare="none"]').count()) === 1 && (await page.locator('[data-delta]').count()) === 0 && /176/.test(await page.locator('[data-dashboard-latest]').innerText()))
const fh = await page.locator('[data-session-filters]').evaluate((e) => e.getBoundingClientRect().height)
check('filter satu baris + jumlah per sudut', fh <= 40 && /Samping · 5/.test(await page.locator('[data-session-filters]').innerText()) && /Depan\/belakang · 1/.test(await page.locator('[data-session-filters]').innerText()), `${Math.round(fh)} px`)
const rh = await page.locator('[data-session]').evaluateAll((els) => Math.max(...els.map((e) => e.getBoundingClientRect().height)))
const clipped = await page.locator('[data-session] [data-chip]').evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().right > e.parentElement.getBoundingClientRect().right + 1).length)
check('baris sesi satu baris chip (≤ 72 px), 3 chip per sesi tidak terpotong', rh <= 72 && (await page.locator('[data-session] [data-chip]').count()) === 18 && clipped === 0, `${Math.round(rh)} px · terpotong ${clipped}`)
const h1 = await H()
check('halaman Video lebih pendek (< 1300 px; sebelumnya ~1980)', h1 < 1300, `${h1} px`)
await page.screenshot({ path: `${outDir}/02-sesi.png`, fullPage: true })

// sesi depan dihapus langsung → pembanding samping kanan
await page.evaluate((id) => new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => { const tx = r.result.transaction('sessions', 'readwrite'); tx.objectStore('sessions').delete(id); tx.oncomplete = () => { r.result.close(); res() } } }), seed[5])
await page.reload()
await page.locator('[data-latest-compare="prev"]').waitFor()
check('samping 11 Des vs 9 Des: cadence ▲ +4 spm, condong dalam variasi, catatan netral', /vs sesi samping \(kanan\) sebelumnya \(9 Des/i.test(await page.locator('[data-latest-sub]').innerText()) && (await page.locator('[data-latest-metric="cadence"] [data-delta]').innerText()) === '▲ +4 spm' && (await page.locator('[data-latest-metric="trunk-lean"] [data-delta]').innerText()) === 'dalam variasi' && /belum tentu berarti membaik/.test(await page.locator('[data-latest-compare]').innerText()))
await page.locator('[data-latest-compare]').screenshot({ path: `${outDir}/03-banding.png` })

// 3) Laporan
await page.goto(`${BASE}/#history/${seed[4]}`)
await page.getByRole('heading', { name: 'Laporan sesi' }).waitFor()
await page.waitForTimeout(400)
const titles = await page.locator('#panel-ringkasan section h2, #panel-ringkasan section h3').evaluateAll((els) => els.map((e) => e.textContent.trim()))
check('tanpa nomor bagian (1., 2., 8.)', titles.length > 0 && titles.every((t) => !/^\d+\./.test(t)), titles.join(' | '))
check('Fokus berikutnya ada di Ringkasan', (await page.locator('[data-next-focus]').count()) === 1)
check('tautan ke Teknik lari (#training/form)', (await page.locator('[data-report-runform]').getAttribute('href')) === '#training/form')
const folds = await page.locator('[data-report-fold]').evaluateAll((els) => els.map((e) => ({ k: e.getAttribute('data-report-fold'), open: e.open, hint: e.querySelector('summary').innerText.replace(/\n/g, ' ') })))
check('Detail, Kualitas & confidence, Catatan terlipat dengan ringkasan', folds.length === 3 && folds.every((f) => !f.open) && /100 fps/.test(folds[0].hint) && /3 High/.test(folds[1].hint) && /pose 99%/.test(folds[1].hint), JSON.stringify(folds))
const h2 = await H()
check('Laporan lebih pendek (< 1150 px; sebelumnya ~1670)', h2 < 1150, `${h2} px`)
await page.screenshot({ path: `${outDir}/04-laporan.png`, fullPage: true })
if (await page.locator('[data-focus-all]').count()) {
  await page.locator('[data-focus-all]').click()
  check('"Semua temuan" → tab Temuan', (await page.getByRole('tab', { name: /^Temuan/ }).getAttribute('aria-selected')) === 'true')
}

// 4) Analisa baru
await page.goto(`${BASE}/#analysis`)
await page.locator('[data-picker-caps-summary]').waitFor()
await page.waitForFunction(() => /H\.264/.test(document.querySelector('[data-picker-caps-summary]')?.textContent ?? ''), null, { timeout: 10000 }).catch(() => {})
const cs = await page.locator('[data-picker-caps-summary]').innerText()
check('teks codec ramah, detail terlipat', /H\.264/.test(cs) && !/HEVC 10-bit/.test(cs) && (await page.locator('[data-picker-caps]').evaluate((e) => e.open)) === false, cs)
check('judul tanpa label "Video" ganda', !/Video$/.test((await page.locator('header').first().innerText()).trim().split('\n')[0]))

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
