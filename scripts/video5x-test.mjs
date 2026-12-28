/**
 * Uji end-to-end 0.11.15 — 5 perbaikan Video: tombol IC, garis plumb + posisi kaki di IC, jejak pinggul,
 * kartu metrik dengan bar kisaran umum, simpan frame PNG.
 * Video uji = pola testsrc ffmpeg (tanpa orang); pose worker diganti worker uji yang mengirim landmark pelari
 * SINTETIS (scripts/lib/fake-pose-worker.ts). Tidak ada video/data pribadi.
 * Prasyarat: ffmpeg, `npm run build`, `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/video5x-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { rolldown } from 'rolldown'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/video5x'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

// Video sintetis 1280×720 30 fps (tanpa orang)
const clip = `${outDir}/testsrc-720p30.mp4`
if (!existsSync(clip))
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=6', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', clip])
// Worker uji
const bundle = await rolldown({ input: fileURLToPath(new URL('./lib/fake-pose-worker.ts', import.meta.url)), logLevel: 'silent' })
const workerCode = (await bundle.generate({ format: 'iife' })).output[0].code

const browser = await chromium.launch()
// service worker diblokir agar permintaan worker bisa diganti (page.route tidak melihat permintaan lewat SW)
const context = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block', acceptDownloads: true })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } })
await context.route('**/assets/pose.worker-*.js', (r) => r.fulfill({ contentType: 'text/javascript', body: workerCode }))
const page = await context.newPage()
const errors = []
const foreign = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND/i.test(m.text()) && errors.push(m.text()))
page.on('request', (r) => !r.url().startsWith(BASE) && !/^(blob|data):/.test(r.url()) && foreign.push(r.url()))

const bioCard = () => page.locator('section').filter({ has: page.getByRole('heading', { name: 'Hasil biomekanika' }) })
const video = () => page.locator('video').first()
const vt = () => video().evaluate((v) => v.currentTime)
/** jumlah piksel overlay yang mirip warna rgb (toleransi per kanal) */
const count = (rgb, tol = 28) =>
  page.evaluate(
    ([rgb, tol]) => {
      const c = [...document.querySelectorAll('canvas')].find((x) => x.closest('[data-player]') || x.previousElementSibling?.tagName === 'VIDEO')
      if (!c) return -1
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      let n = 0
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40 && Math.abs(d[i] - rgb[0]) <= tol && Math.abs(d[i + 1] - rgb[1]) <= tol && Math.abs(d[i + 2] - rgb[2]) <= tol) n++
      return n
    },
    [rgb, tol],
  )
const ORANGE = [255, 181, 71]
const BLUE = [232, 121, 249] // jejak pinggul (magenta)

// Pasang model (aset lokal), buka video, samping kanan, analisa
await page.goto(`${BASE}/#analysis`)
await page.getByTestId('video-input').setInputFiles(clip)
await page.getByText(/^(Ready|Warning|Insufficient Quality)$/).filter({ visible: true }).first().waitFor({ timeout: 60000 })
await page.getByRole('button', { name: 'Pasang model AI' }).filter({ visible: true }).first().click()
await page.getByRole('button', { name: 'Mulai analisa AI' }).filter({ visible: true }).first().waitFor({ timeout: 120000 })
await page.getByRole('radio', { name: /Samping kanan/ }).click()
await page.locator('section', { hasText: 'Analisa AI · pose' }).filter({ visible: true }).getByRole('button', { name: 'Mulai analisa AI' }).click()
for (let i = 0; i < 150; i++) {
  const go = page.locator('[data-quick-continue]')
  if (await go.isVisible().catch(() => false)) { await go.click(); break }
  if (await bioCard().getByText(/metrik terhitung/).isVisible().catch(() => false)) break
  await page.waitForTimeout(200)
}
await bioCard().getByText(/metrik terhitung/).waitFor({ timeout: 240000 })
check('analisa selesai dengan landmark sintetis (worker uji)', true)

// --- B. Kartu metrik ---
const cards = bioCard().locator('[data-summary]')
const keys = await cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-summary')))
check('4 kartu ringkasan, posisi kaki saat IC ikut (tampak samping)', keys.length === 4 && keys.includes('foot-position-ic') && keys.includes('trunk-lean'), keys.join(', '))
const trunk = bioCard().locator('[data-summary="trunk-lean"]')
const trunkText = await trunk.innerText()
check(
  'kartu condong tubuh: angka, ± SD, sampel, bar "kisaran umum 2–12°", kalimat',
  /±/.test(trunkText) && /\d+ sampel/.test(trunkText) && /kisaran umum 2–12°/.test(trunkText) && (await trunk.locator('[data-range]').count()) === 1 && (await trunk.locator('[data-verdict]').count()) === 1,
  trunkText.replace(/\n+/g, ' | '),
)
const allCards = await bioCard().innerText()
check('tidak memakai kata "ideal" / skor keseluruhan', !/\bideal\b|skor keseluruhan/i.test(allCards))
const foot = bioCard().locator('[data-summary="foot-position-ic"]')
check('kartu posisi kaki: kiri / kanan + bar ≤ 30% tungkai', /kiri \/ kanan/.test(await foot.innerText()) && /≤ 30% tungkai/.test(await foot.innerText()))
const knee = bioCard().locator('[data-summary="knee-flexion-stance"]')
check('metrik tanpa kisaran di aturan laporan: tanpa bar', (await knee.count()) === 1 && (await knee.locator('[data-range]').count()) === 0)
await trunk.click()
const sheetOk = await page.getByRole('dialog').getByText('Cara menghitung').isVisible()
check('ketuk kartu → popup detail lama tetap ada', sheetOk)
await page.screenshot({ path: `${outDir}/kartu-detail.png` })
await page.keyboard.press('Escape')
await page.getByRole('dialog').waitFor({ state: 'detached' })
await trunk.scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/kartu.png` })

// --- A. Pemutar ---
await video().scrollIntoViewIfNeeded()
const chips = ['Garis plumb', 'Jejak pinggul']
for (const c of chips) check(`chip "${c}" tampil (tampak samping)`, await page.getByRole('button', { name: c }).isVisible())
const label = page.locator('[data-ic-label]')
const first = await label.innerText()
check('tombol IC: label awal jumlah initial contact', /\d+ initial contact/.test(first), first.replace(/\n/g, ' · '))
await page.locator('[data-ic-next]').click()
await page.waitForTimeout(500)
const t1 = await vt()
const l1 = await label.innerText()
check('IC › → lompat ke IC 1, label "IC 1 dari N · kaki …"', /IC 1 dari \d+/.test(l1) && /kaki (kiri|kanan)/.test(l1), `${l1.replace(/\n/g, ' · ')} @ ${t1.toFixed(3)} s`)
await page.locator('[data-ic-next]').click()
await page.waitForTimeout(500)
const t2 = await vt()
const l2 = await label.innerText()
check('IC › lagi → IC 2, waktu maju', /IC 2 dari/.test(l2) && t2 > t1, `${t2.toFixed(3)} s`)
await page.locator('[data-ic-prev]').click()
await page.waitForTimeout(500)
check('‹ IC → kembali ke IC 1', /IC 1 dari/.test(await label.innerText()) && Math.abs((await vt()) - t1) < 0.02)
const tsIc = await page.evaluate(() => [...document.querySelectorAll('[aria-label="Penanda event gait"] button')].map((b) => b.getAttribute('aria-label')).filter((s) => /^IC|initial/i.test(s)))
check('waktu IC sama dengan penanda IC di timeline', tsIc.some((s) => Math.abs(Number(s.match(/([\d.]+) s$/)?.[1]) - t1) < 0.02), tsIc.slice(0, 3).join(' | '))

await page.waitForTimeout(300)
const orangeOn = await count(ORANGE)
const blueOn = await count(BLUE)
check('di frame IC: garis posisi kaki (oranye) & jejak pinggul (magenta) tergambar', orangeOn > 30 && blueOn > 30, `oranye ${orangeOn} px · magenta ${blueOn} px`)
await page.screenshot({ path: `${outDir}/pemutar-ic.png` })
await page.getByRole('button', { name: 'Garis plumb' }).click()
await page.waitForTimeout(300)
check('chip Garis plumb mati → garis oranye hilang', (await count(ORANGE)) < 5)
await page.getByRole('button', { name: 'Jejak pinggul' }).click()
await page.waitForTimeout(300)
const blueOff = await count(BLUE)
check('chip Jejak pinggul mati → jejak magenta hilang', blueOff < 5, `${blueOff} px`)
await page.getByRole('button', { name: 'Garis plumb' }).click()
await page.getByRole('button', { name: 'Jejak pinggul' }).click()
await page.waitForTimeout(300)
// di luar IC: plumb tetap ada, segmen oranye tidak
await page.getByRole('button', { name: 'Frame berikutnya' }).click()
await page.getByRole('button', { name: 'Frame berikutnya' }).click()
await page.waitForTimeout(400)
const offIc = await label.innerText()
check('di luar IC: label netral & tanpa garis oranye', !/IC \d+ dari/.test(offIc) && (await count(ORANGE)) < 5, offIc.replace(/\n/g, ' · '))
for (let k = 0; k < 6; k++) await page.locator('[data-ic-next]').click()
await page.waitForTimeout(500)
check('6× IC › dari luar IC → IC 7', /IC 7 dari/.test(await label.innerText()))
await video().scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/pemutar-ic7.png` })

// --- C. Simpan frame ---
const openBtn = page.locator('[data-save-frame-open]')
check('tombol Simpan frame aktif saat dijeda', await openBtn.isEnabled())
await openBtn.click()
const cv = page.locator('[data-save-frame-canvas]')
await cv.waitFor()
await page.waitForTimeout(300)
const size1 = await cv.evaluate((c) => [c.width, c.height])
check('pratinjau PNG: lebar 1080 px (dari 1280), + pita keterangan', size1[0] === 1080 && size1[1] > 608, size1.join('×'))
const nameBox = page.locator('[data-save-frame-name]')
check('nama file video tidak ikut secara bawaan', (await nameBox.count()) === 1 && !(await nameBox.isChecked()))
await page.screenshot({ path: `${outDir}/simpan-frame.png` })
const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-save-frame-save]').click()])
const fname = dl.suggestedFilename()
const path = `${outDir}/${fname}`
await dl.saveAs(path)
const png = readFileSync(path)
check('Simpan ke HP → PNG terunduh lokal, nama lari-<tanggal>-<detik>s.png', /^lari-\d{4}-\d{2}-\d{2}-\d+-\d{2}s\.png$/.test(fname) && png.subarray(1, 4).toString() === 'PNG' && png.length > 20000, `${fname} · ${Math.round(png.length / 1024)} KB`)
check('pesan "Tersimpan"', /Tersimpan: lari-/.test(await page.locator('[data-save-frame-msg]').innerText()))
await page.locator('[data-save-frame-caption]').uncheck()
await page.waitForTimeout(200)
const size2 = await cv.evaluate((c) => [c.width, c.height])
check('tanpa keterangan → tinggi = frame saja (608)', size2[0] === 1080 && size2[1] === 608, size2.join('×'))
const pxOrange = await cv.evaluate((c, rgb) => {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
  let n = 0
  for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - rgb[0]) <= 28 && Math.abs(d[i + 1] - rgb[1]) <= 28 && Math.abs(d[i + 2] - rgb[2]) <= 28) n++
  return n
}, ORANGE)
check('PNG memuat overlay (garis posisi kaki di frame IC)', pxOrange > 50, `${pxOrange} px`)
await page.keyboard.press('Escape')

check('tidak ada permintaan jaringan ke luar aplikasi', foreign.length === 0, foreign.slice(0, 3).join(', '))
check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
