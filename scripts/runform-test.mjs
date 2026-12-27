/**
 * Uji end-to-end animasi form lari (v0.10.50): Latihan › Form — dropdown 5 model, tampak belakang & samping
 * beranimasi terus (sinkron), jeda, kecepatan lambat, contoh salah, pilihan tersimpan, reduced motion.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/runform-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/runform'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/#training/form`)
const root = page.locator('[data-run-form]')
await root.waitFor()
const tabs = await page.locator('[role="tablist"][aria-label="Bagian latihan"] [role="tab"]').allInnerTexts()
check('Latihan: 4 tab, Teknik lari di tab Alat (14W)', tabs.length === 4 && tabs.map((t) => t.trim()).join(',') === 'Jadwal,Strength,Jurnal,Alat' && (await page.getByRole('tab', { name: 'Alat' }).getAttribute('aria-selected')) === 'true' && /Teknik lari/.test(await page.locator('[data-tool-back]').innerText()), tabs.join(','))
const opts = await page.locator('[data-form-select] option').allInnerTexts()
check('dropdown 5 model: slow jog … strides', opts.length === 5 && /Slow jog/.test(opts[0]) && /Strides/.test(opts[4]), opts.join(' | '))
check('bawaan Pace 5–6', (await root.getAttribute('data-run-form')) === 'pace-5-6')
check('tampak belakang (kiri) & samping (kanan)', (await page.locator('[data-form-view]').evaluateAll((e) => e.map((x) => x.getAttribute('data-form-view')).join(','))) === 'rear,side')

const phase = async () => Number(await page.locator('[data-form-phase]').getAttribute('data-form-phase'))
const moved = async (ms) => {
  const a = await phase()
  await page.waitForTimeout(ms)
  const b = await phase()
  return (b - a + 1) % 1
}
check('animasi berjalan terus', (await root.getAttribute('data-form-playing')) === '1' && (await moved(200)) > 0.05)
// gambar kedua tampilan berubah antar fase (garis kaki bergerak)
const legX = () => page.locator('[data-form-view="side"] .stroke-volt line').first().getAttribute('x2')
const x1 = await legX()
await page.waitForTimeout(150)
check('figur bergerak (koordinat kaki berubah)', x1 !== (await legX()))

await page.locator('[data-form-speed-opt="0.25"]').click()
const slow = await moved(400)
await page.locator('[data-form-speed-opt="1"]').click()
const normal = await moved(400)
check('0,25× lebih lambat dari normal', slow > 0 && slow < normal * 0.5, `${slow.toFixed(3)} vs ${normal.toFixed(3)}`)

await page.locator('[data-form-play]').click()
check('jeda: fase berhenti', (await root.getAttribute('data-form-playing')) === '0' && (await moved(250)) === 0)
await page.locator('[data-form-play]').click()

await page.locator('[data-form-select]').selectOption('strides')
const st = await page.locator('[data-form-stats]').getAttribute('data-form-stats')
check('ganti model: angka strides (cadence 188, napak 180 ms)', (await root.getAttribute('data-run-form')) === 'strides' && st.startsWith('188|') && st.split('|')[2] === '180', st)
check('poin form tampak samping & belakang tampil', (await page.locator('[data-form-cues] li').count()) >= 6)
await page.locator('[data-form-play]').click()
await root.screenshot({ path: `${outDir}/strides.png` })
await page.locator('[data-form-play]').click()

await page.locator('[data-form-faults-toggle]').check()
check('contoh salah: catatan overstriding & crossover', (await root.getAttribute('data-form-faults')) === '1' && /Overstriding/.test(await page.locator('[data-form-fault-notes]').innerText()) && /Crossover/.test(await page.locator('[data-form-fault-notes]').innerText()))
await page.locator('[data-form-faults-toggle]').uncheck()

await page.reload()
await root.waitFor()
check('pilihan model tersimpan setelah muat ulang', (await root.getAttribute('data-run-form')) === 'strides')

// reduced motion: mulai dalam keadaan dijeda
const ctx2 = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' })
await ctx2.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const p2 = await ctx2.newPage()
await p2.goto(`${BASE}/#training/form`)
await p2.locator('[data-run-form]').waitFor()
check('reduced motion: animasi tidak otomatis jalan', (await p2.locator('[data-run-form]').getAttribute('data-form-playing')) === '0')
await ctx2.close()

check('tanpa error halaman', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
