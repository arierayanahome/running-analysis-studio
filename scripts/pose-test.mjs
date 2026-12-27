/**
 * Uji end-to-end Phase 3 (AI Pose) di Chromium emulasi Pixel 7.
 * Prasyarat: `npm run build` lalu `npm run preview -- --port 4173`.
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/pose-test.mjs [outDir] <klipPelari.mp4>
 *
 * Klip pelari (wajib untuk uji deteksi) hanya dibaca lokal dan tidak pernah di-commit.
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/pose'
const runner = process.argv[3]
if (!runner) {
  console.error('Butuh klip pelari: node scripts/pose-test.mjs <outDir> <klip.mp4>')
  process.exit(2)
}
const fx = (n) => fileURLToPath(new URL(`../tests/fixtures/video/${n}`, import.meta.url))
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
/** Tunggu analisa selesai (tab Hasil), lalu buka tab Kualitas tempat kartu AI pose lengkap. */
const waitDone = async (timeout) => {
  await page.getByText('Analisa AI selesai').waitFor({ timeout })
  await tab('Kualitas')
  await poseCard().getByText('Frame dianalisa').waitFor({ timeout: 5000 })
}
/** Baca seluruh isi satu object store IndexedDB aplikasi. */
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
            resolve(r.result.map((x) => ({ ...x, landmarkData: x.landmarkData ? { length: x.landmarkData.length } : undefined })))
          }
          r.onerror = () => reject(r.error)
        }
      }),
    store,
  )

const openVideo = async (file, angle = /Samping \(kanan\)|Samping kanan/) => {
  await page.goto(`${BASE}/#analysis`)
  const close = page.getByRole('button', { name: 'Tutup sesi ini' })
  if (await close.count()) await close.click()
  await page.getByTestId('video-input').setInputFiles(file)
  await page.getByText(/^(Ready|Warning|Insufficient Quality)$/).filter({ visible: true }).first().waitFor({ timeout: 60000 })
  await page.getByRole('radio', { name: angle }).click()
}
const startAndWait = async (timeout = 240000) => {
  await poseCard().getByRole('button', { name: /Mulai analisa AI|Analisa ulang/ }).click()
  await waitDone(timeout)
}

// 0. Sebelum model terpasang: Studio menawarkan pemasangan, tidak ada tombol analisa.
await page.goto(`${BASE}/#settings`)
await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 15000 })
await openVideo(runner)
const offersInstall = (await page.getByRole('button', { name: 'Pasang model AI' }).count()) === 1
const noStart = (await page.getByRole('button', { name: 'Mulai analisa AI' }).count()) === 0
check('model belum terpasang → Studio menawarkan "Pasang model AI"', offersInstall && noStart)

// 1. Pasang model dari Setelan; readiness jadi "Siap analisa offline".
await page.goto(`${BASE}/#settings`)
await page.getByRole('button', { name: 'Pasang model AI' }).click()
await page.getByText('Memasang…').waitFor({ timeout: 5000 }).catch(() => {})
await page.getByText('Terpasang', { exact: true }).waitFor({ timeout: 120000 })
await page.getByText('Siap analisa offline').waitFor({ timeout: 10000 })
const caches = await page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('rt40-ai-')))
check('pasang model AI → tersimpan di cache & "Siap analisa offline"', caches.length === 1, caches.join(','))
await page.screenshot({ path: `${outDir}/settings-ai.png`, fullPage: true })

// 2. Analisa klip pelari.
await openVideo(runner)
await page.evaluate(() => {
  window.__longTasks = []
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__longTasks.push(e.duration))).observe({ type: 'longtask', buffered: false })
})
const t0 = Date.now()
await poseCard().getByRole('button', { name: 'Mulai analisa AI' }).click()
await passQuick()
// UI tetap responsif: ganti tab & kembali saat analisa berjalan.
await page.waitForTimeout(1500)
const clickT = Date.now()
await page.getByRole('link', { name: /Setelan/ }).click()
await page.getByRole('heading', { name: 'Setelan' }).waitFor()
const navMs = Date.now() - clickT
await page.getByRole('link', { name: /Analisa/ }).click()
await waitDone(240000)
const elapsed = (Date.now() - t0) / 1000
const longTasks = await page.evaluate(() => window.__longTasks)
const maxLong = longTasks.length ? Math.max(...longTasks) : 0
check('UI responsif selama analisa', navMs < 1000 && maxLong < 400, `pindah tab ${navMs} ms · long task maks ${Math.round(maxLong)} ms (${longTasks.length}×)`)

const cardText = await poseCard().innerText()
console.log('\n--- Kartu hasil ---\n' + cardText + '\n---')
const pct = (label) => Number((cardText.match(new RegExp(`${label}\\n(\\d+)%`)) ?? [])[1])
check('pose terdeteksi pada klip pelari', pct('Pose terdeteksi') >= 80, `${pct('Pose terdeteksi')}% · ${elapsed.toFixed(1)} s`)
await poseCard().getByText('Detail teknis').click()
const tech = await poseCard().locator('details').innerText()
const maxQueue = Number((tech.match(/Antrean maks\.\s*(\d+)/) ?? [])[1])
check('antrean frame terbatas (≤ 2)', maxQueue >= 1 && maxQueue <= 2, `maks ${maxQueue}`)
console.log(tech)

// Landmark tersimpan dengan timestamp naik, satu baris per frame segmen.
const sessions = await all('sessions')
const lms = await all('landmarks')
const ts = lms.filter((l) => l.sessionId === sessions[0]?.id).sort((a, b) => a.frameIndex - b.frameIndex).map((l) => l.timestamp)
const increasing = ts.every((t, i) => i === 0 || t > ts[i - 1])
const posed = lms.filter((l) => l.kind === 'pose')
check(
  'sesi & landmark tersimpan (timestamp naik, 33×5 float)',
  sessions.length === 1 && ['pose-ready', 'completed'].includes(sessions[0].analysisStatus) && ts.length > 0 && increasing && posed[0]?.landmarkData.length === 165,
  `${sessions.length} sesi · ${ts.length} frame · ${posed.length} pose`,
)

// Quality Check terisi dari hasil pose.
const q = await page.locator('section', { hasText: 'Video Quality Check' }).innerText()
check('Quality Check: tubuh & landmark terisi dari AI', /Tubuh terlihat lengkap\n\d+% frame/.test(q) && /Landmark terbaca\n\d+% High\/Medium/.test(q))

// 3. Skeleton overlay mengikuti video.
const overlayPixels = () =>
  page.evaluate(() => {
    const c = document.querySelector('[data-testid="skeleton-overlay"]')
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let n = 0
    let sx = 0
    for (let i = 3; i < d.length; i += 4)
      if (d[i] > 0) {
        n++
        sx += ((i - 3) / 4) % c.width
      }
    return { n, cx: n ? sx / n : 0 }
  })
await page.getByLabel('Timeline video').fill('2')
await page.waitForTimeout(400)
const a = await overlayPixels()
for (let i = 0; i < 8; i++) await page.getByRole('button', { name: 'Frame berikutnya' }).click()
await page.waitForTimeout(400)
const b = await overlayPixels()
check('skeleton tergambar & bergerak mengikuti frame', a.n > 200 && b.n > 200 && Math.abs(a.cx - b.cx) > 0.5, `piksel ${a.n}→${b.n} · pusat-x ${a.cx.toFixed(1)}→${b.cx.toFixed(1)}`)
await page.screenshot({ path: `${outDir}/skeleton.png` })
await page.getByRole('button', { name: 'Skeleton' }).click()
await page.waitForTimeout(200)
check('skeleton dapat disembunyikan', (await overlayPixels()).n === 0)
await page.getByRole('button', { name: 'Skeleton' }).click()
await page.screenshot({ path: `${outDir}/pose-card.png`, fullPage: true })

// 4. Batal: analisa ulang dibatalkan → tidak ada sesi yatim.
await poseCard().getByRole('button', { name: 'Analisa ulang' }).click()
await poseCard().getByText(/^Frame \d+ \/ \d+/).waitFor({ timeout: 60000 })
await page.waitForTimeout(800)
await poseCard().getByRole('button', { name: 'Batalkan analisa' }).click()
await page.getByText('Analisa AI selesai').waitFor({ timeout: 5000 })
await page.waitForTimeout(500)
const afterCancel = await all('sessions')
check(
  'analisa dapat dibatalkan → hasil sebelumnya kembali, tanpa data setengah jadi',
  afterCancel.length === 1 && ['pose-ready', 'completed'].includes(afterCancel[0].analysisStatus),
  `${afterCancel.length} sesi · ${afterCancel.map((s) => s.analysisStatus).join(',')}`,
)

// 5. Offline: muat ulang tanpa internet, analisa tetap jalan (model dari cache lokal).
await context.setOffline(true)
await page.reload()
await openVideo(fx('h264-25fps.mp4'))
await startAndWait(60000)
const offlineText = await poseCard().innerText()
console.log('\n--- Klip tanpa manusia ---\n' + offlineText.slice(0, 300) + '\n---')
check('analisa AI berjalan offline (mode pesawat)', /Frame dianalisa/.test(offlineText))
// Model kadang "melihat" pose palsu pada pola sintetis; confidence wajib menolaknya.
check(
  'klip tanpa manusia → tidak ada landmark andal (High+Medium 0%, tubuh lengkap 0%)',
  /High \+ Medium\n0%/.test(offlineText) && /Tubuh lengkap\n0%/.test(offlineText),
)
await context.setOffline(false)

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
