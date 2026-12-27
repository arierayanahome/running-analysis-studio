/**
 * QA Phase 6 — stabilitas, memori, video berat, pembatalan, CPU, responsif, persistensi, offline, bundle.
 * Chromium HEADLESS emulasi Pixel 7 di mesin pengembang: angka waktu/memori BUKAN angka HP Android nyata.
 *
 * Prasyarat: `npm run build`, `npx vite preview --port 4173`, `scripts/make-qa-fixtures.sh` (video sintetis berat).
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/qa-test.mjs [outDir] <klipPelari.mp4>
 * Klip pelari hanya dibaca lokal dan tidak pernah di-commit.
 */
import { createRequire } from 'node:module'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/qa'
const runner = process.argv[3]
if (!runner) {
  console.error('Butuh klip pelari: node scripts/qa-test.mjs <outDir> <klip.mp4>')
  process.exit(2)
}
const root = fileURLToPath(new URL('..', import.meta.url))
const fx = (n) => join(root, 'tests/fixtures/video', n)
const heavy = (n) => join(root, 'test-results/qa-fixtures', n)
mkdirSync(outDir, { recursive: true })

const results = []
const metrics = {}
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const step = (t) => console.log(`\n## ${t}`)

// ---------- 0. Bundle budget (statis, tanpa browser) ----------
step('Bundle')
const dist = join(root, 'dist')
const assets = readdirSync(join(dist, 'assets'))
const gz = (f) => gzipSync(readFileSync(join(dist, 'assets', f))).length
const entry = readFileSync(join(dist, 'index.html'), 'utf8').match(/src="\/assets\/(index-[^"]+\.js)"/)[1]
const jsGz = Object.fromEntries(assets.filter((f) => f.endsWith('.js')).map((f) => [f, gz(f)]))
const lazy = Object.entries(jsGz).filter(([f]) => f !== entry && !f.startsWith('pose.worker'))
const biggestLazy = lazy.sort((a, b) => b[1] - a[1])[0]
const appBytes = assets.reduce((s, f) => s + statSync(join(dist, 'assets', f)).size, 0)
const stray = readdirSync(dist).filter((f) => /\.(mp4|mov|webm)$/i.test(f))
metrics.bundle = { entryGzKb: jsGz[entry] / 1024, biggestLazy: [biggestLazy[0], biggestLazy[1] / 1024], appAssetsMb: appBytes / 1048576 }
check('entry JS ≤ 140 kB gzip', jsGz[entry] <= 140 * 1024, `${(jsGz[entry] / 1024).toFixed(0)} kB`)
check('chunk lazy terbesar ≤ 140 kB gzip', biggestLazy[1] <= 140 * 1024, `${biggestLazy[0]} ${(biggestLazy[1] / 1024).toFixed(0)} kB`)
check('aset aplikasi (tanpa model AI) ≤ 2 MB', appBytes <= 2 * 1048576, `${(appBytes / 1048576).toFixed(2)} MB`)
check('tidak ada file video di dist', stray.length === 0, stray.join(','))

// ---------- Browser ----------
const profile = mkdtempSync(join(tmpdir(), 'rt40-qa-'))
const { defaultBrowserType: _d, ...pixel } = devices['Pixel 7']
let context
let page
let cdp
const errors = []
const INSTRUMENT = () => {
  const live = new Set()
  const bitmaps = []
  const c = URL.createObjectURL.bind(URL)
  const r = URL.revokeObjectURL.bind(URL)
  URL.createObjectURL = (o) => {
    const u = c(o)
    live.add(u)
    return u
  }
  URL.revokeObjectURL = (u) => {
    live.delete(u)
    r(u)
  }
  const cib = window.createImageBitmap.bind(window)
  window.createImageBitmap = async (...a) => {
    const b = await cib(...a)
    bitmaps.push(new WeakRef(b))
    return b
  }
  window.__res = () => ({
    urls: live.size,
    // ImageBitmap yang masih hidup dan belum di-close/ditransfer (lebar > 0).
    bitmaps: bitmaps.filter((w) => (w.deref()?.width ?? 0) > 0).length,
    created: bitmaps.length,
  })
}
async function open() {
  context = await chromium.launchPersistentContext(profile, { ...pixel, permissions: ['clipboard-read', 'clipboard-write'] })
  await context.addInitScript(INSTRUMENT)
  page = context.pages()[0] ?? (await context.newPage())
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED|Failed to load resource|XNNPACK delegate/i.test(m.text()) && errors.push(m.text()))
  cdp = await context.newCDPSession(page)
}
const heapMb = async () => {
  await cdp.send('HeapProfiler.collectGarbage')
  await page.waitForTimeout(300)
  await cdp.send('HeapProfiler.collectGarbage')
  const { usedSize } = await cdp.send('Runtime.getHeapUsage')
  return Math.round((usedSize / 1048576) * 10) / 10
}
const res = () => page.evaluate(() => window.__res())
const all = (store) =>
  page.evaluate(
    (name) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('running-analysis-studio')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const r = db.transaction(name).objectStore(name).getAll()
          r.onsuccess = () => {
            db.close()
            resolve(r.result.map((x) => ({ ...x, landmarkData: undefined })))
          }
          r.onerror = () => reject(r.error)
        }
      }),
    store,
  )
const diag = async () => (await all('settings')).find((s) => s.key === 'diag.log')?.value ?? []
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
const closeSession = async () => {
  const close = page.getByRole('button', { name: 'Tutup sesi ini' })
  if (await close.count()) await close.first().click()
}
const openVideo = async (file, timeout = 60000) => {
  await page.goto(`${BASE}/#analysis`)
  await closeSession()
  await page.getByTestId('video-input').setInputFiles(file)
  await page.getByText(/^(Ready|Warning|Insufficient Quality)$/).filter({ visible: true }).first().waitFor({ timeout })
  await page.getByRole('radio', { name: /Samping \(kanan\)|Samping kanan/ }).click()
}
const startBtn = () => poseCard().getByRole('button', { name: /Mulai analisa AI|Analisa ulang/ })
/** Setelah selesai, Studio pindah ke tab Hasil; tombol analisa ada di tab Kualitas. */
const toQuality = async () => {
  if (!(await startBtn().count())) await page.getByRole('tab', { name: /^Kualitas/ }).click()
}
const analyze = async (timeout = 240000) => {
  await toQuality()
  await startBtn().click()
  await passQuick()
  await page.getByText('Analisa AI selesai').waitFor({ timeout })
  await page.waitForTimeout(500)
}
const integrity = async () => {
  const sessions = await all('sessions')
  const ids = new Set(sessions.map((s) => s.id))
  const lms = await all('landmarks')
  const results_ = await all('analysisResults')
  return {
    sessions: sessions.length,
    processing: sessions.filter((s) => s.analysisStatus === 'processing').length,
    orphanLandmarks: lms.filter((l) => !ids.has(l.sessionId)).length,
    orphanResults: results_.filter((r) => !ids.has(r.sessionId)).length,
  }
}

try {
  await open()
  await page.goto(`${BASE}/#settings`)
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 15000 })
  await page.getByRole('button', { name: 'Pasang model AI' }).click()
  await page.getByText('Terpasang', { exact: true }).waitFor({ timeout: 120000 })

  // ---------- 1. Memori: analisa berulang ----------
  step('Memori')
  await openVideo(runner)
  await analyze()
  const heap0 = await heapMb()
  const res0 = await res()
  const times = []
  for (let i = 0; i < 3; i++) {
    const t = Date.now()
    await analyze()
    times.push((Date.now() - t) / 1000)
  }
  const heap3 = await heapMb()
  metrics.analysisSec = times
  check('3× analisa ulang: heap tidak terus naik (Δ < 15 MB)', heap3 - heap0 < 15, `${heap0} → ${heap3} MB · waktu ${times.map((t) => t.toFixed(1)).join(' / ')} s`)
  const res3 = await res()
  check('ImageBitmap selalu di-close/ditransfer', res3.bitmaps === 0, `${res3.created} dibuat · ${res3.bitmaps} masih hidup`)

  // Buka/tutup video 10×.
  for (let i = 0; i < 10; i++) {
    await openVideo(i % 2 ? fx('h264-25fps.mp4') : runner)
    await closeSession()
  }
  await page.waitForTimeout(500)
  const heap10 = await heapMb()
  const res10 = await res()
  metrics.heapMb = { afterWarmup: heap0, after3Analyses: heap3, after10OpenClose: heap10 }
  check('10× buka/tutup video: heap stabil (Δ < 15 MB)', heap10 - heap0 < 15, `${heap0} → ${heap10} MB`)
  check('object URL video dilepas saat sesi ditutup', res10.urls <= res0.urls - 1 || res10.urls === 0, `aktif ${res0.urls} (sesi terbuka) → ${res10.urls} (ditutup)`)
  const videoEls = await page.evaluate(() => [...document.querySelectorAll('video')].filter((v) => v.src).length)
  check('tidak ada elemen video yatim dengan src', videoEls === 0, `${videoEls}`)

  // ---------- 2. Video berat ----------
  step('Video berat')
  for (const [file, label, analyzeIt] of [
    ['4k-25fps-12s.mp4', '4K 25 fps', true],
    ['1080p-120fps-10s.mp4', '1080p 120 fps', true],
    ['720p-30fps-5min.mp4', '720p 5 menit', false],
  ]) {
    const t = Date.now()
    await openVideo(heavy(file), 180000)
    const loadSec = (Date.now() - t) / 1000
    if (analyzeIt) {
      const t1 = Date.now()
      await analyze(600000)
      const d = (await diag())[0]
      metrics[label] = { loadSec, analyzeSec: (Date.now() - t1) / 1000, procFps: d?.stats?.processingFps, p95: d?.stats?.p95InferenceMs, peakHeap: d?.memory?.peakMb, longTaskMax: d?.longTasks?.maxMs }
      check(`${label}: dimuat & dianalisa tanpa crash`, d?.outcome === 'done', `muat ${loadSec.toFixed(1)} s · analisa ${metrics[label].analyzeSec.toFixed(1)} s · ${d?.stats?.processingFps?.toFixed?.(1)} frame/s · input ${d?.stats?.inferenceWidth}×${d?.stats?.inferenceHeight}`)
    } else {
      // Video panjang: segmen analisa wajib dibatasi (≤ 60 s); batalkan setelah mulai.
      await toQuality()
      await startBtn().click()
      await passQuick()
      await poseCard().getByText(/^Frame \d+ \/ \d+/).waitFor({ timeout: 60000 })
      await page.waitForTimeout(1500)
      await poseCard().getByRole('button', { name: 'Batalkan analisa' }).click()
      await page.waitForTimeout(800)
      const d = (await diag())[0]
      metrics[label] = { loadSec, segmentSec: d?.video?.segmentSec }
      check(`${label}: dimuat, segmen analisa dibatasi ≤ 60 s`, d?.outcome === 'cancelled' && d.video.segmentSec <= 60, `muat ${loadSec.toFixed(1)} s · segmen ${d?.video?.segmentSec} s`)
    }
    await closeSession()
  }
  check('file video berat dilepas (heap stabil setelah ditutup, Δ < 25 MB)', (await heapMb()) - heap0 < 25, `${await heapMb()} MB`)

  // ---------- 3. Pembatalan berulang ----------
  step('Pembatalan')
  await openVideo(runner)
  for (const ms of [200, 700, 1500, 3000, 50]) {
    await toQuality()
    await startBtn().click()
    await page.waitForTimeout(ms)
    const cancel = poseCard().getByRole('button', { name: 'Batalkan analisa' })
    if (await cancel.count()) await cancel.click()
    await page.waitForTimeout(600)
  }
  await page.waitForTimeout(1000)
  const integ = await integrity()
  check('5× batal di waktu acak: tanpa sesi "processing" atau data yatim', integ.processing === 0 && integ.orphanLandmarks === 0 && integ.orphanResults === 0, JSON.stringify(integ))
  await analyze()
  check('setelah pembatalan berulang, analisa normal tetap berhasil', (await diag())[0]?.outcome === 'done')

  // ---------- 4. Paksa CPU ----------
  step('Paksa CPU')
  await page.goto(`${BASE}/#settings`)
  await page.getByText('Pengaturan lanjutan').click()
  await page.getByLabel(/Paksa CPU/).check()
  await page.waitForTimeout(300)
  await openVideo(runner)
  await analyze()
  const cpu = (await diag())[0]
  check('Paksa CPU: analisa berjalan di CPU & tercatat', cpu?.outcome === 'done' && cpu.forceCpu === true && cpu.stats?.delegate === 'CPU', `${cpu?.stats?.delegate} · ${cpu?.stats?.processingFps?.toFixed?.(1)} frame/s`)
  await page.goto(`${BASE}/#settings`)
  await page.getByText('Pengaturan lanjutan').click()
  await page.getByLabel(/Paksa CPU/).uncheck()

  // ---------- 5. Responsif saat playback ----------
  step('Responsif')
  await openVideo(runner)
  await page.evaluate(() => {
    window.__lt = []
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(e.duration))).observe({ type: 'longtask', buffered: false })
  })
  await page.getByRole('button', { name: 'Putar' }).filter({ visible: true }).first().click()
  await page.waitForTimeout(4000)
  const lt = await page.evaluate(() => window.__lt)
  const ltMax = lt.length ? Math.max(...lt) : 0
  metrics.playbackLongTasks = { count: lt.length, maxMs: Math.round(ltMax) }
  check('playback + skeleton: tanpa long task > 200 ms', ltMax < 200, `${lt.length}× · maks ${Math.round(ltMax)} ms`)
  const t0 = Date.now()
  await page.getByRole('link', { name: /Riwayat/ }).first().click()
  await page.getByRole('heading', { name: /Riwayat/ }).first().waitFor()
  check('pindah halaman saat video diputar < 1 s', Date.now() - t0 < 1000, `${Date.now() - t0} ms`)

  // ---------- 6. Diagnostik di Setelan ----------
  step('Diagnostik')
  await page.goto(`${BASE}/#settings`)
  await page.getByTestId('diag-list').getByText(/Selesai|Dibatalkan/).first().waitFor()
  await page.getByRole('button', { name: 'Salin laporan diagnostik' }).click()
  await page.getByText(/Laporan disalin/).waitFor()
  const clip = await page.evaluate(() => navigator.clipboard.readText())
  writeFileSync(join(outDir, 'diagnostik.txt'), clip)
  check('laporan diagnostik tersalin, tanpa nama file', /diagnostik \(\d+ analisa\)/.test(clip) && !/\.mp4/i.test(clip), `${clip.split('\n').length} baris`)
  await page.screenshot({ path: join(outDir, 'settings-diag.png'), fullPage: true })

  // ---------- 7. Persistensi setelah aplikasi ditutup ----------
  step('Persistensi')
  const before = await integrity()
  const diagBefore = (await diag()).length
  await context.close()
  await open()
  await page.goto(`${BASE}/#history`)
  const after = await integrity()
  const cachesAfter = await page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('rt40-ai-')).length)
  check('tutup & buka ulang: sesi, log & model AI tetap ada', after.sessions === before.sessions && (await diag()).length === diagBefore && cachesAfter === 1, `${after.sessions} sesi · ${diagBefore} log · cache AI ${cachesAfter}`)

  // ---------- 8. Perjalanan penuh offline ----------
  step('Offline')
  await context.setOffline(true)
  await page.goto(`${BASE}/`)
  await page.getByRole('heading').first().waitFor()
  const sid = (await all('sessions')).find((s) => s.analysisStatus === 'completed' || s.analysisStatus === 'pose-ready')?.id
  await page.goto(`${BASE}/#history/${sid}`)
  await page.locator('[data-section]').first().waitFor({ timeout: 10000 })
  await page.goto(`${BASE}/#journal`)
  await page.getByRole('button', { name: 'Catat', exact: true }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByLabel(/^Jarak/).fill('8')
  await sheet.getByLabel(/^Pace rata-rata/).fill('6:00')
  await sheet.getByRole('button', { name: 'Simpan' }).click()
  await page.locator('[data-entry]').first().waitFor()
  await page.goto(`${BASE}/#history/progress`)
  await page.waitForTimeout(1500)
  await openVideo(fx('h264-25fps.mp4'))
  await analyze(60000)
  check('offline: dashboard → laporan → jurnal → grafik → analisa baru', (await diag())[0]?.outcome === 'done')
  await context.setOffline(false)

  check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
} catch (e) {
  check('skenario QA selesai tanpa exception', false, String(e).slice(0, 400))
  await page?.screenshot({ path: join(outDir, 'failure.png'), fullPage: true }).catch(() => {})
} finally {
  await context?.close().catch(() => {})
  rmSync(profile, { recursive: true, force: true })
}

writeFileSync(join(outDir, 'qa-results.json'), JSON.stringify({ at: new Date().toISOString(), environment: 'Chromium headless, emulasi Pixel 7 (bukan perangkat nyata)', results, metrics }, null, 2))
console.log('\nMetrik:', JSON.stringify(metrics, null, 2))
const fails = results.filter((r) => !r.ok).length
console.log(`\n${results.length - fails}/${results.length} lulus`)
process.exit(fails ? 1 : 0)
