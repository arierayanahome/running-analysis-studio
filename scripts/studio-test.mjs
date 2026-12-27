/**
 * Uji end-to-end Video Studio (Phase 2) di Chromium emulasi Pixel 7.
 * Prasyarat: `npm run build` lalu `npm run preview -- --port 4173`.
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/studio-test.mjs [outDir] [videoTambahan.mp4]
 *
 * Video tambahan (opsional, mis. klip nyata) hanya dibaca lokal dan tidak pernah di-commit.
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/studio'
const extraVideo = process.argv[3]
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
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND/i.test(m.text()) && errors.push(m.text()))

const open = async (file) => {
  await page.goto(`${BASE}/#analysis`)
  await page.getByTestId('video-input').setInputFiles(file)
}
const frameText = () => page.getByText(/^Frame \d+/).innerText()
const QSTATUS = /^(Ready|Warning|Insufficient Quality)$/
// Status kualitas tampil di langkah persiapan (tab Hasil) dan di kartu Quality Check (tab Kualitas).
const waitQuality = () => page.getByText(QSTATUS).filter({ visible: true }).first().waitFor({ timeout: 30000 })
const tab = (name) => page.getByRole('tab', { name: new RegExp(`^${name}`) }).click()
const qualityText = async () => {
  await tab('Kualitas')
  const t = await page.locator('section', { hasText: 'Video Quality Check' }).innerText()
  await tab('Hasil')
  return t
}

// 0. Layar pilih video menampilkan kemampuan codec HP (10N)
await page.goto(`${BASE}/#analysis`)
await page.evaluate(() => document.querySelector('[data-picker-caps]')?.setAttribute('open', '')) // 14X: detail codec terlipat
await page.waitForFunction(() => /Kemampuan HP ini: H\.264/.test(document.querySelector('[data-picker-caps]')?.textContent ?? ''), null, { timeout: 10000 }).catch(() => {})
const pickerCaps = (await page.locator('[data-picker-caps]').textContent().catch(() => '')).replace(/\s+/g, ' ')
check('10N: layar pilih video menampilkan kemampuan codec HP', /Kemampuan HP ini: H\.264 [✓?✗] · HEVC 8-bit [✓?✗] · HEVC 10-bit [✓?✗]/.test(pickerCaps) && /H\.264, Video HDR/.test(pickerCaps), pickerCaps)
await page.screenshot({ path: `${outDir}/studio-picker-caps.png` })

// 1. H.264 25 FPS
await open(fx('h264-25fps.mp4'))
await page.getByRole('slider', { name: 'Timeline video' }).waitFor()
await waitQuality()
await tab('Sesi')
const meta = await page.locator('section', { hasText: 'Metadata video' }).innerText()
check('metadata: 320×180, 25 FPS konstan, 75 frame, H.264', /320×180/.test(meta) && /25 FPS · konstan/.test(meta) && /75/.test(meta) && /avc1/.test(meta))
check('tanggal rekam dari metadata', /1 Des 2026/.test(meta) && (await page.getByText('(dari metadata kamera)').count()) === 1)
await tab('Hasil')
check('tab Studio: Hasil / Kualitas / Sesi & langkah persiapan', (await page.getByRole('tab').count()) === 3 && (await page.getByRole('list', { name: 'Langkah analisa' }).count()) === 1)

const f0 = await frameText()
await page.getByRole('button', { name: 'Frame berikutnya' }).click()
await page.getByRole('button', { name: 'Frame berikutnya' }).click()
await page.waitForTimeout(300)
const f2 = await frameText()
await page.getByRole('button', { name: 'Frame sebelumnya' }).click()
await page.waitForTimeout(300)
const f1 = await frameText()
check('frame-by-frame maju/mundur', f0.startsWith('Frame 1 ') && f2.startsWith('Frame 3 ') && f1.startsWith('Frame 2 '), `${f0} → ${f2} → ${f1}`)

await page.getByRole('button', { name: '0.5×' }).click()
const rate = await page.evaluate(() => document.querySelector('video')?.playbackRate)
check('slow motion 0.5×', rate === 0.5, String(rate))

await page.getByRole('button', { name: 'Putar', exact: true }).last().click()
await page.waitForTimeout(1200)
const t1 = await page.evaluate(() => document.querySelector('video')?.currentTime ?? 0)
check('playback berjalan', t1 > 0.2, `t=${t1.toFixed(2)}s`)
await page.getByRole('button', { name: 'Jeda' }).click()

// segmen: set mulai ke ~0.5 s, selesai ke ~2.0 s
await page.evaluate(() => { const v = document.querySelector('video'); v.currentTime = 0.5 })
await page.waitForTimeout(300)
await page.getByText('Segmen analisa').click()
await page.getByRole('button', { name: /Mulai · set/ }).click()
await page.evaluate(() => { const v = document.querySelector('video'); v.currentTime = 2.0 })
await page.waitForTimeout(300)
await page.getByRole('button', { name: /Selesai · set/ }).click()
const segText = await page.getByText(/^Durasi \d/).innerText()
check('pemilihan segmen', /Durasi 1\.5\d s/.test(segText), segText)
check('laporan ditandai usang saat segmen berubah', (await page.getByRole('button', { name: 'Periksa ulang untuk segmen ini' }).count()) === 1)

await page.getByRole('radio', { name: /Samping kiri/ }).click()
await page.getByRole('button', { name: 'Periksa ulang untuk segmen ini' }).click()
await waitQuality()
const q = await qualityText()
check('quality check selesai untuk segmen', /Durasi segmen/.test(q) && /1,5 detik/.test(q))
await page.screenshot({ path: `${outDir}/studio-h264.png`, fullPage: true })

// geser di atas video/timeline tidak memindah tab
const box = await page.getByRole('slider', { name: 'Timeline video' }).boundingBox()
const cdp = await context.newCDPSession(page)
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
await touch('touchStart', box.x + box.width * 0.8, box.y + box.height / 2)
for (let i = 1; i <= 6; i++) { await page.waitForTimeout(25); await touch('touchMove', box.x + box.width * (0.8 - i * 0.1), box.y + box.height / 2) }
await touch('touchEnd')
await page.waitForTimeout(400)
check('geser di timeline tidak pindah tab', page.url().endsWith('#analysis'))

// sesi tetap ada saat pindah tab
await page.goto(`${BASE}/#dashboard`)
await page.goto(`${BASE}/#analysis`)
check('sesi bertahan saat pindah tab', (await page.getByRole('slider', { name: 'Timeline video' }).count()) === 1)

// tutup sesi: object URL dicabut (fetch ke URL yang sudah dicabut sengaja gagal -> ERR_FILE_NOT_FOUND diabaikan)
const blobUrl = await page.evaluate(() => document.querySelector('video')?.src)
await page.getByRole('button', { name: 'Tutup sesi ini' }).click()
await page.getByText('Pilih video lari').waitFor()
const revoked = await page.evaluate(async (u) => { try { await fetch(u); return false } catch { return true } }, blobUrl)
check('Tutup sesi: video dilepas & object URL dicabut', revoked && (await page.locator('video').count()) === 0)

// 2. 30 FPS dengan frame duplikat (konversi 25 -> 30)
await open(fx('h264-30fps-dup-moov-end.mp4'))
await waitQuality()
const q2 = await qualityText()
check('deteksi frame duplikat: efektif ±25 FPS', /efektif ±25 FPS/.test(q2), q2.match(/File[^\n]*/)?.[0])
await page.getByRole('button', { name: 'Tutup sesi ini' }).click()

// 3. HEVC 10-bit: pesan jelas bila tidak dapat diputar
await open(fx('hevc-10bit-25fps.mp4'))
// 10N: peringatan sebelum diputar bila HP menjawab tidak bisa mendekode HEVC 10-bit
const caps10 = await page.evaluate(async () => {
  const c = 'hvc1.2.4.L120.90'
  const VD = globalThis.VideoDecoder
  const wc = VD ? (await VD.isConfigSupported({ codec: c, codedWidth: 1920, codedHeight: 1080 })).supported : null
  return wc
})
if (caps10 === false) {
  const warned = await page.locator('[data-codec-warning]').waitFor({ timeout: 8000 }).then(() => true, () => false)
  check('10N: peringatan HEVC 10-bit muncul (atau langsung pesan error)', warned || (await page.getByText('Video tidak dapat diputar').count()) > 0)
}
const playable = await page.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="hvc1.2.4.L60.90"') !== '')
if (!playable) {
  await page.getByText('Video tidak dapat diputar').waitFor({ timeout: 15000 })
  const msg = await page.getByRole('alert').innerText()
  check('HEVC tak didukung → pesan jelas + saran H.264', /HEVC/.test(msg) && /H\.264/.test(msg))
  // 10N: tips umum kamera HP & DJI, detail teknis memuat codec file + kemampuan HP
  check('10N: pesan HEVC 10-bit menyebut kamera HP & DJI', /HEVC \(H\.265\) 10-bit/.test(msg) && /kamera HP \(Realme, Samsung, Xiaomi/.test(msg) && /kamera DJI/.test(msg), msg.split('\n')[1])
  check('10N: detail teknis memuat codec file + kemampuan HP', /file: hvc1\.[^ ]+ 10-bit/.test(msg) && /HP: H\.264 [✓?✗] · HEVC 8-bit [✓?✗] · HEVC 10-bit ✗/.test(msg), msg.match(/MediaError.*/)?.[0])
  await page.screenshot({ path: `${outDir}/studio-hevc-error.png` })
} else check('HEVC didukung browser ini (jalur error tidak diuji)', true)
await page.getByRole('button', { name: 'Tutup sesi ini' }).click()

// 3b. Video langsung diputar dari salinan memori (Android: file galeri gagal dibaca ulang).
//     Error pemutar → 1× muat ulang otomatis; error lagi → detail teknis + "Coba putar lagi".
await open(fx('h264-25fps.mp4'))
await waitQuality()
const fakeError = () => page.evaluate(() => document.querySelector('video')?.dispatchEvent(new Event('error')))
const markEl = () => page.evaluate(() => { document.querySelector('video').dataset.mark = '1' })
await markEl()
await fakeError()
await page.waitForFunction(() => { const v = document.querySelector('video'); return !!v && !v.dataset.mark && v.readyState >= 2 })
const autoRetried = (await page.getByText('Video tidak dapat diputar').count()) === 0
await page.getByRole('button', { name: 'Putar' }).first().click()
await page.waitForTimeout(700)
const playedAfter = await page.evaluate(() => (document.querySelector('video')?.currentTime ?? 0) > 0.2)
await fakeError()
await page.getByText('Video tidak dapat diputar').waitFor({ timeout: 5000 })
const detail = await page.getByText(/^MediaError .* memori( · file: .*)?$/).count()
await page.getByRole('button', { name: 'Coba putar lagi' }).click()
await page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 2)
await page.getByRole('button', { name: 'Periksa kualitas' }).click()
await waitQuality()
check('error pemutar → elemen dimuat ulang otomatis & bisa diputar', autoRetried && playedAfter, `played=${playedAfter}`)
check('video diputar dari salinan memori; error kedua → detail teknis + "Coba putar lagi"', detail === 1)
await page.getByRole('button', { name: 'Tutup sesi ini' }).click()

// 4. Bukan video
await open(fx('not-a-video.mp4'))
await page.getByText('Video tidak dapat diputar').waitFor({ timeout: 15000 })
check('file rusak → pesan error, tidak crash', true)
await page.getByRole('button', { name: 'Tutup sesi ini' }).click()

// 5. Klip nyata opsional
if (extraVideo) {
  await open(extraVideo)
  await waitQuality()
  await page.getByRole('radio', { name: /Samping kanan/ }).click()
  await page.waitForTimeout(300)
  const qx = await qualityText()
  console.log('\n--- Quality Check klip nyata ---\n' + qx + '\n---')
  await page.screenshot({ path: `${outDir}/studio-real.png`, fullPage: true })
  await page.screenshot({ path: `${outDir}/studio-real-top.png` })
}

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
