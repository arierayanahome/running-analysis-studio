/**
 * Uji 0.11.60 — salinan ringkas rekaman (rt40-stream-pack) & lembar yang dimuat belakangan. GPX contoh SINTETIS.
 * Cek: buka berikutnya tidak membaca tabel rekaman, angka sama; import lari langsung terlihat (salinan lama tidak
 * dipakai); tetap jalan offline termasuk lembar yang belum pernah dibuka; "Hapus semua data" menghapus salinannya.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ringan-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const OUT = process.argv[2] ?? 'test-results/ringan'
mkdirSync(OUT, { recursive: true })
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`) }
const NOW = Date.parse('2027-01-10T20:00:00+07:00')
const gpx = (name, ago) => {
  const src = readFileSync(`tests/fixtures/gpx/${name}.gpx`, 'utf8')
  const shift = Math.round((NOW - ago * 864e5 - 13 * 36e5 - Date.parse(src.match(/<time>([^<]+)/)[1])) / 1000) * 1000
  const f = `${OUT}/${name}.gpx`
  writeFileSync(f, src.replace(/<time>([^<]+)<\/time>/g, (_, t) => `<time>${new Date(Date.parse(t) + shift).toISOString()}</time>`))
  return f
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
await context.addInitScript(() => {
  window.__raw = 0
  const o = IDBObjectStore.prototype.getAll
  IDBObjectStore.prototype.getAll = function (...a) { if (this.name === 'activityStreams') window.__raw++; return o.apply(this, a) }
})
const page = await context.newPage()
await page.clock.setFixedTime(new Date(NOW))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
const zona = () => page.locator('[data-zones-mini]').innerText().then((t) => t.replace(/\s+/g, ' '))
const buka = async () => { await page.goto('about:blank'); await page.goto(`${BASE}/#dashboard`); await page.locator('[data-zones-mini]').waitFor(); await page.waitForTimeout(300) }
const tutup = async () => { for (let i = 0; i < 10 && (await page.locator('[role=dialog]').count()); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(200) } }
const impor = async (f) => { await page.goto(`${BASE}/#runs/import`); await page.getByTestId('activity-input').setInputFiles(f); await page.waitForTimeout(2500); await tutup() }
const adaSalinan = () => page.evaluate(async () => (await indexedDB.databases()).some((d) => d.name === 'rt40-stream-pack'))

await impor([gpx('zepp-easy-run', 1), gpx('zepp-long-run', 3)])
await buka()
const z1 = await zona()
await page.waitForTimeout(5500) // salinan ditulis ±4 dtk sesudah layar tenang
await buka()
check('buka berikutnya: tabel rekaman tidak dibaca', (await page.evaluate(() => window.__raw)) === 0)
check('angka zona sama dengan hitungan dari tabel', (await zona()) === z1, z1)

await impor([gpx('zepp-fartlek', 2)])
await buka()
const z2 = await zona()
check('import lari baru: angka zona langsung berubah (salinan lama tidak dipakai)', z2 !== z1 && (await page.evaluate(() => window.__raw)) > 0, z2)
await page.waitForTimeout(5500)

// offline, termasuk lembar yang belum pernah dibuka di halaman ini
await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
await context.setOffline(true)
await buka()
check('offline: Beranda terbuka dengan angka yang sama', (await zona()) === z2 && (await page.evaluate(() => window.__raw)) === 0)
await page.goto(`${BASE}/#dashboard/checkin`)
const form = page.getByRole('dialog', { name: /check-in/i }) // popup Cek lari bisa ikut terbuka sesudah import
await form.waitFor({ timeout: 5000 }).catch(() => {})
check('offline: form check-in terbuka', (await form.count()) === 1, (await page.locator('[role=dialog]').evaluateAll((e) => e.map((x) => x.getAttribute('aria-label')))).join(' | '))
await tutup()
await context.setOffline(false)

// hapus semua data
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached' })
await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true)))
check('salinan ada sebelum data dihapus', await adaSalinan())
await page.getByRole('button', { name: 'Hapus semua data lokal' }).click()
await page.locator('#confirm-clear').fill('HAPUS')
await page.getByRole('button', { name: 'Hapus semua', exact: true }).click()
await page.getByText('Semua data lokal dihapus').waitFor()
await page.waitForTimeout(5000)
check('"Hapus semua data" juga menghapus salinan rekaman', !(await adaSalinan()))
check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
