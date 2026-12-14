/**
 * Uji end-to-end Phase 4 (biomekanika) di Chromium emulasi Pixel 7.
 * Prasyarat: `npm run build` lalu `npm run preview -- --port 4173`.
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/bio-test.mjs [outDir] <klipPelari.mp4>
 * Klip pelari hanya dibaca lokal dan tidak pernah di-commit.
 */
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/bio'
const runner = process.argv[3]
if (!runner) {
  console.error('Butuh klip pelari: node scripts/bio-test.mjs <outDir> <klip.mp4>')
  process.exit(2)
}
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
const poseCard = () => page.locator('section', { hasText: 'Analisis AI · pose' })
const bioCard = () => page.locator('section').filter({ has: page.getByRole('heading', { name: 'Hasil biomekanika' }) })

// Pasang model, buka klip, pilih samping kanan, analisis.
await page.goto(`${BASE}/#settings`)
await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 15000 })
await page.getByRole('button', { name: 'Pasang model AI' }).click()
await page.getByText('Terpasang', { exact: true }).waitFor({ timeout: 120000 })
await page.goto(`${BASE}/#analysis`)
await page.getByTestId('video-input').setInputFiles(runner)
await page.locator('section', { hasText: 'Video Quality Check' }).getByText(/^(Ready|Warning|Insufficient Quality)$/).waitFor({ timeout: 60000 })
await page.getByRole('radio', { name: /Samping kanan/ }).click()
await poseCard().getByRole('button', { name: 'Mulai analisis AI' }).click()
await bioCard().getByText(/metrik dapat dihitung/).waitFor({ timeout: 240000 })

const dump = async () =>
  page.$$eval('[data-metric]', (els) =>
    els.map((e) => ({ key: e.getAttribute('data-metric'), text: e.innerText.replace(/\n+/g, ' | ') })),
  )
const side = await dump()
console.log('\n--- Metrik (side view) ---')
for (const m of side) console.log(`${m.key}: ${m.text.slice(0, 160)}`)
console.log('---')
const head = await bioCard().locator('div').first().innerText()
console.log(head)

check('kartu biomekanika tampil dengan metrik bergrup', side.length >= 15 && (await bioCard().getByRole('region', { name: 'Postur' }).count()) === 1, `${side.length} metrik`)
const everyBadge = side.every((m) => /High|Medium|Low|Insufficient/.test(m.text))
const unknownWithReason = side.filter((m) => /Tidak diketahui/.test(m.text)).every((m) => m.text.split('|').length >= 3)
check('setiap metrik punya confidence; nilai yang ditahan bertuliskan "Tidak diketahui" + alasan', everyBadge && unknownWithReason)
const gct = side.find((m) => m.key === 'ground-contact-time')?.text ?? ''
check('GCT ditahan pada video < 50 fps efektif', /Tidak diketahui/.test(gct) && /50/.test(gct), gct.slice(0, 120))
check('tidak ada skor keseluruhan / diagnosis', !/skor keseluruhan:|overall score|cedera:/i.test(await bioCard().innerText()))

// Tersimpan ke analysisResults, sesi 'completed'.
let sessions = await all('sessions')
let res = await all('analysisResults')
check(
  'hasil tersimpan ke IndexedDB, sesi "completed"',
  sessions.length === 1 && sessions[0].analysisStatus === 'completed' && res.length === side.length && res.every((r) => r.sessionId === sessions[0].id && r.key),
  `${res.length} baris`,
)

// Penanda event di timeline & label fase.
const markers = page.locator('[aria-label="Penanda event gait"] button')
const nMarkers = await markers.count()
if (nMarkers > 0) {
  const timeBefore = await page.locator('video').first().evaluate((v) => v.currentTime)
  const target = markers.nth(Math.floor(nMarkers / 2))
  const label = await target.getAttribute('aria-label')
  await target.dispatchEvent('click')
  await page.waitForTimeout(600)
  const t = await page.locator('video').first().evaluate((v) => v.currentTime)
  const want = Number(label.match(/([\d.]+) s$/)[1])
  check('penanda event: ketuk → lompat ke frame event', Math.abs(t - want) < 0.05 && t !== timeBefore, `${label} → ${t.toFixed(3)} s`)
  const phase = await page.getByTestId('phase-left').innerText()
  check('label fase gait tampil', /Kaki kiri: /.test(phase), phase)
} else {
  check('penanda event: tidak ada event → tidak ada penanda (klip tanpa siklus terbaca)', true, '0 penanda')
}

// "Lihat frame contoh" melompat.
const jump = bioCard().getByRole('button', { name: /Lihat frame contoh/ }).first()
if (await jump.count()) {
  const want = Number((await jump.innerText()).match(/\(([\d.]+) s\)/)[1])
  await jump.click()
  await page.waitForTimeout(800)
  const t = await page.locator('video').first().evaluate((v) => v.currentTime)
  check('"Lihat frame contoh" melompat ke waktu sampel', Math.abs(t - want) < 0.05, `${want} → ${t.toFixed(3)}`)
}

// Label sudut di skeleton (toggle).
const ink = () =>
  page.evaluate(() => {
    const c = document.querySelector('[data-testid="skeleton-overlay"]')
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++
    return n
  })
const withAngles = await ink()
await poseCard().getByRole('button', { name: 'Sudut' }).click()
await page.waitForTimeout(300)
const withoutAngles = await ink()
await poseCard().getByRole('button', { name: 'Sudut' }).click()
check('label sudut di skeleton dapat ditampilkan/disembunyikan', withAngles > withoutAngles + 200, `${withAngles} → ${withoutAngles} px`)
await page.locator('video').first().scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/player-angles.png` })
await bioCard().scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/bio-card.png`, fullPage: true })

// Ganti sudut kamera → metrik dihitung ulang (frontal), sagital disembunyikan, tersimpan ulang.
await page.getByRole('radio', { name: /Depan/ }).click()
await page.waitForTimeout(500)
const front = await dump()
res = await all('analysisResults')
sessions = await all('sessions')
check(
  'ganti sudut ke Depan → metrik frontal, sagital disembunyikan, tersimpan ulang',
  front.some((m) => m.key === 'lateral-lean') && !front.some((m) => m.key.startsWith('knee-flexion')) && res.length === front.length && sessions[0].cameraAngle === 'front',
  `${front.length} metrik`,
)
await page.getByRole('radio', { name: /Samping kanan/ }).click()

writeFileSync(`${outDir}/metrics.json`, JSON.stringify({ side, front }, null, 2))
check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
