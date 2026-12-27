/**
 * Uji end-to-end Form vs data lari (v0.10.54): Latihan › Form membandingkan cadence & panjang langkah model dengan
 * rekaman GPX 8 minggu di rentang pace model. Rekaman SINTETIS (tanpa koordinat). Jam dipatok 24 Des 2026.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/form-you-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/form-you'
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
await page.clock.setFixedTime(new Date('2026-12-24T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const NOW = Date.parse('2026-12-24T07:00:00+07:00')

await page.goto(`${BASE}/#training/form`)
await page.locator('[data-run-form]').waitFor()
await page.locator('[data-form-select]').selectOption('pace-5-6')
await page.locator('[data-form-you]').waitFor()
check('tanpa rekaman: ajakan import GPX', (await page.locator('[data-form-you]').getAttribute('data-form-you')) === 'empty' && /Import GPX/.test(await page.locator('[data-form-you-empty]').innerText()))

// 2 rekaman sintetis: 20 mnt di 6:00/km cad 164 + 5 mnt di 4:30/km cad 176; 1 rekaman 70 hari lalu (diabaikan)
await page.evaluate((NOW) => new Promise((res) => {
  const mk = (id, daysAgo, segs) => {
    const t = [0], d = [0], cad = [segs[0][2]]
    for (const [sec, pace, c] of segs) for (let k = 0; k < sec; k++) { t.push(t.at(-1) + 1); d.push(d.at(-1) + 1000 / pace); cad.push(c) }
    return { activityId: id, version: 1, source: 'gpx', fileName: `${id}.gpx`, startTime: NOW - daysAgo * 86400000, t, d, moving: t.map(() => true), ele: null, hr: null, cad, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 }
  }
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['activityStreams'], 'readwrite')
    const st = tx.objectStore('activityStreams')
    st.put(mk('fy-1', 3, [[1200, 360, 164], [300, 270, 176]]))
    st.put(mk('fy-2', 10, [[600, 360, 166]]))
    st.put(mk('fy-old', 70, [[1800, 360, 190]]))
    tx.oncomplete = () => { r.result.close(); res() }
  }
}), NOW)
await page.reload()
await page.locator('[data-form-you="data"]').waitFor()
const box = page.locator('[data-form-you]')
const cad = Number(await page.locator('[data-form-you-cad]').getAttribute('data-form-you-cad'))
const step = Number(await page.locator('[data-form-you-step]').getAttribute('data-form-you-step'))
check('pace 5–6: cadence median 164–166 (rekaman lama diabaikan)', cad >= 164 && cad <= 166, `${cad}`)
check('panjang langkah = pace ÷ cadence (±1,0 m)', step >= 1 && step <= 1.03, `${step}`)
const txt = await box.innerText()
check('rentang pace & 8 minggu tertulis', /5:00–6:59\/km · 8 minggu terakhir/.test(txt), txt.slice(0, 80))
check('model vs kamu vs selisih', /Model/.test(txt) && /Kamu/.test(txt) && /Selisih/.test(txt) && /172/.test(txt))
check('waktu napak: tidak ada di GPX (tidak ditebak)', /tidak ada di GPX/.test(txt))
check('catatan cadence netral + saran bertahap', /di bawah model/.test(await page.locator('[data-form-you-note]').innerText()) && /bertahap ±5%/.test(await page.locator('[data-form-you-note]').innerText()))
check('sumber: menit & jumlah lari', /Dari 30 menit di 2 lari/.test(txt), txt.match(/Dari .* lari/)?.[0])
await box.screenshot({ path: `${outDir}/you.png` })

await page.locator('[data-form-select]').selectOption('pace-4')
await page.locator('[data-run-form="pace-4"]').waitFor()
check('pace 4: cadence 176', (await page.locator('[data-form-you-cad]').getAttribute('data-form-you-cad')) === '176')
await page.locator('[data-form-select]').selectOption('slow-jog')
await page.locator('[data-run-form="slow-jog"]').waitFor()
check('slow jog tanpa data → pesan kosong', (await page.locator('[data-form-you]').getAttribute('data-form-you')) === 'empty')

check('tanpa error halaman', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
