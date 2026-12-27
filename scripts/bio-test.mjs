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
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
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
const bioCard = () => page.locator('section').filter({ has: page.getByRole('heading', { name: 'Hasil biomekanika' }) })
const tab = (name) => page.getByRole('tab', { name: new RegExp(`^${name}`) }).click()
const sheet = () => page.getByRole('dialog')

// Pasang model, buka klip, pilih samping kanan, analisa.
await page.goto(`${BASE}/#settings`)
await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 15000 })
await page.getByRole('button', { name: 'Pasang model AI' }).click()
await page.getByText('Terpasang', { exact: true }).waitFor({ timeout: 120000 })
await page.goto(`${BASE}/#analysis`)
await page.getByTestId('video-input').setInputFiles(runner)
await page.getByText(/^(Ready|Warning|Insufficient Quality)$/).filter({ visible: true }).first().waitFor({ timeout: 60000 })
await page.screenshot({ path: `${outDir}/setup-steps.png`, fullPage: true })
await page.getByRole('radio', { name: /Samping kanan/ }).click()
await poseCard().getByRole('button', { name: 'Mulai analisa AI' }).click()
await passQuick()
await bioCard().getByText(/metrik terhitung/).waitFor({ timeout: 240000 })

/** Kumpulkan metrik dari semua chip kategori. */
const dump = async () => {
  const chips = bioCard().getByRole('tablist', { name: 'Kategori metrik' }).getByRole('tab')
  const out = []
  for (let i = 0; i < (await chips.count()); i++) {
    await chips.nth(i).click()
    out.push(...(await page.$$eval('[data-metric]', (els) => els.map((e) => ({ key: e.getAttribute('data-metric'), text: e.innerText.replace(/\n+/g, ' | ') })))))
  }
  await chips.first().click()
  return out
}
const side = await dump()
console.log('\n--- Metrik (side view) ---')
for (const m of side) console.log(`${m.key}: ${m.text}`)
console.log('---')

const chipCount = await bioCard().getByRole('tablist', { name: 'Kategori metrik' }).getByRole('tab').count()
const tiles = await bioCard().locator('[data-summary]').count()
check('tab Hasil: 4 kartu ringkasan + chip kategori, satu kategori tampil', tiles === 4 && chipCount === 5 && side.length >= 15, `${tiles} kartu · ${chipCount} chip · ${side.length} metrik`)
check('setiap metrik punya confidence', side.every((m) => /High|Medium|Low|Insufficient/.test(m.text)))
check('tidak ada skor keseluruhan / diagnosis', !/skor keseluruhan:|overall score|cedera:/i.test(await bioCard().innerText()))

// Detail di bottom sheet: GCT ditahan + alasan.
await bioCard().getByRole('tab', { name: 'Gait' }).click()
await bioCard().locator('[data-item="ground-contact-time"]').click()
await sheet().waitFor()
const gct = await sheet().innerText()
check('bottom sheet: GCT "Tidak diketahui" + alasan (< 50 fps) + cara menghitung', /Tidak diketahui/.test(gct) && /50/.test(gct) && /Cara menghitung/i.test(gct))
await page.screenshot({ path: `${outDir}/sheet.png` })
await page.keyboard.press('Escape')
await sheet().waitFor({ state: 'detached' })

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
  const target = markers.nth(Math.floor(nMarkers / 2))
  const label = await target.getAttribute('aria-label')
  await target.dispatchEvent('click')
  await page.waitForTimeout(600)
  const t = await page.locator('video').first().evaluate((v) => v.currentTime)
  const want = Number(label.match(/([\d.]+) s$/)[1])
  check('penanda event: ketuk → lompat ke frame event', Math.abs(t - want) < 0.05, `${label} → ${t.toFixed(3)} s`)
  check('label fase gait tampil', /Kaki kiri: /.test(await page.getByTestId('phase-left').innerText()))
}

// Kartu ringkasan → sheet → "Lihat frame" melompat & menutup sheet.
await bioCard().locator('[data-summary="trunk-lean"]').click()
const jump = sheet().getByRole('button', { name: /Lihat frame/ }).first()
if (await jump.count()) {
  const want = Number((await jump.innerText()).match(/\(([\d.]+) s\)/)[1])
  await jump.click()
  await page.waitForTimeout(800)
  const t = await page.locator('video').first().evaluate((v) => v.currentTime)
  check('"Lihat frame" dari sheet melompat ke sampel & sheet tertutup', Math.abs(t - want) < 0.05 && (await sheet().count()) === 0, `${want} → ${t.toFixed(3)}`)
} else await page.keyboard.press('Escape')

// Label sudut di skeleton (toggle di bawah pemutar).
const ink = () =>
  page.evaluate(() => {
    const c = document.querySelector('[data-testid="skeleton-overlay"]')
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++
    return n
  })
const withAngles = await ink()
await page.getByRole('button', { name: 'Sudut', exact: true }).click()
await page.waitForTimeout(300)
const withoutAngles = await ink()
await page.getByRole('button', { name: 'Sudut', exact: true }).click()
check('label sudut di skeleton dapat ditampilkan/disembunyikan', withAngles > withoutAngles + 200, `${withAngles} → ${withoutAngles} px`)
await page.evaluate(() => window.scrollTo(0, 0))
await page.screenshot({ path: `${outDir}/player-angles.png` })
await bioCard().scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/hasil.png`, fullPage: true })
await tab('Kualitas')
await page.screenshot({ path: `${outDir}/kualitas.png`, fullPage: true })

// "Ubah" sudut → tab Sesi → Depan → metrik frontal, tersimpan ulang.
await tab('Hasil')
await bioCard().getByRole('button', { name: /Ubah/ }).click()
await page.getByRole('radio', { name: /Depan/ }).click()
await tab('Hasil')
await page.waitForTimeout(500)
const front = await dump()
res = await all('analysisResults')
sessions = await all('sessions')
check(
  'ganti sudut ke Depan → metrik frontal, sagital disembunyikan, tersimpan ulang',
  front.some((m) => m.key === 'lateral-lean') && !front.some((m) => m.key.startsWith('knee-flexion')) && res.length === front.length && sessions[0].cameraAngle === 'front',
  `${front.length} metrik`,
)
writeFileSync(`${outDir}/metrics.json`, JSON.stringify({ side, front }, null, 2))
check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
