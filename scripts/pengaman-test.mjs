/**
 * Uji end-to-end 0.11.31 — pengaman error (audit program 31 Des nomor 2), data tiruan, Pixel 7, WIB.
 *  A. Bagian halaman gagal dimuat (file halaman Latihan diblokir, seperti sinyal hilang setelah pembaruan): hanya isi
 *     halaman diganti pesan + Muat ulang / Ke Beranda; menu bawah tetap ada; pindah halaman = pulih.
 *  B. Error saat menggambar kerangka aplikasi (format angka/tanggal dipaksa gagal sejak dibuka): pesan di seluruh layar, bukan
 *     layar hitam; setelah gangguan hilang, Muat ulang membuka aplikasi lagi.
 * Tanpa kode khusus uji di aplikasi. Dulu (0.11.30) kedua kasus = #root kosong (layar hitam).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/pengaman-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/pengaman')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
await context.addInitScript(() => {
  // B: format angka/tanggal (dipakai saat menggambar) gagal bila localStorage rt40-test-date-fail = 1 — gangguan disimulasikan dari luar aplikasi
  const fail = () => localStorage.getItem('rt40-test-date-fail') === '1'
  for (const [proto, name] of [[Number.prototype, 'toLocaleString'], [Date.prototype, 'toLocaleDateString'], [Date.prototype, 'toLocaleTimeString'], [Date.prototype, 'toLocaleString'], [Intl.DateTimeFormat.prototype, 'format'], [Intl.NumberFormat.prototype, 'format']]) {
    const d = Object.getOwnPropertyDescriptor(proto, name)
    const orig = d.get ? d.get : d.value
    if (d.get) Object.defineProperty(proto, name, { ...d, get() { const f = orig.call(this); return function (...a) { if (fail()) throw new RangeError('Invalid time value (uji)'); return f.apply(this, a) } } })
    else Object.defineProperty(proto, name, { ...d, value: function (...a) { if (fail()) throw new RangeError('Invalid time value (uji)'); return orig.apply(this, a) } })
  }
})
const page = await context.newPage()
const rootLen = () => page.evaluate(() => document.getElementById('root')?.innerHTML.length ?? 0)
const nav = page.locator('nav[aria-label="Navigasi utama"]')

// ---- A: file halaman Latihan gagal dimuat ----
await page.goto(`${BASE}/#`)
await nav.waitFor()
let blocked = 0
await page.route(/\/assets\/TrainingPage-[^/]+\.js$/, (r) => {
  blocked++
  return r.abort('internetdisconnected')
})
await page.evaluate(() => (location.hash = '#training'))
const pageBox = page.locator('[data-error-boundary="page"]')
await pageBox.waitFor({ timeout: 8000 }).catch(() => {})
check('A: file halaman diblokir', blocked > 0, `${blocked}×`)
check('A: pesan pengaman di isi halaman (bukan layar hitam)', (await pageBox.count()) === 1 && (await rootLen()) > 0)
check('A: menu bawah tetap tampil', (await nav.count()) === 1 && (await nav.isVisible().catch(() => false)))
const textA = await pageBox.innerText().catch(() => '')
check('A: teks "data tetap tersimpan" + Muat ulang + Ke Beranda', /tetap tersimpan/.test(textA) && (await page.locator('[data-error-reload]').count()) === 1 && (await page.locator('[data-error-home]').count()) === 1, textA.replace(/\n/g, ' ').slice(0, 120))
await page.screenshot({ path: `${outDir}/a-halaman.png` })
await page.locator('[data-error-home]').click().catch(() => {})
await page.waitForTimeout(600)
check('A: Ke Beranda → Beranda tampil, pesan hilang', (await pageBox.count()) === 0 && (await page.evaluate(() => location.hash)) === '' && (await rootLen()) > 0)
await page.unroute(/\/assets\/TrainingPage-[^/]+\.js$/)
await page.evaluate(() => location.reload())
await nav.waitFor({ timeout: 8000 }).catch(() => {})
await page.evaluate(() => (location.hash = '#training'))
await page.waitForTimeout(1500)
check('A: setelah sinyal pulih + muat ulang, Latihan terbuka normal', (await pageBox.count()) === 0 && (await page.locator('main').innerText()).length > 50)

// ---- B: kerangka aplikasi error sejak dibuka ----
await page.evaluate(() => localStorage.setItem('rt40-test-date-fail', '1'))
await page.goto(`${BASE}/#`)
await page.reload()
const appBox = page.locator('[data-error-boundary]')
await appBox.first().waitFor({ timeout: 8000 }).catch(() => {})
check('B: error tampilan → pesan pengaman, bukan layar hitam', (await appBox.count()) >= 1 && (await rootLen()) > 0, (await appBox.first().getAttribute('data-error-boundary').catch(() => null)) ?? 'tidak ada')
check('B: detail teknis memuat pesan error', /Invalid time value/.test(await page.locator('[data-error-message]').first().textContent().catch(() => '')))
await page.screenshot({ path: `${outDir}/b-aplikasi.png` })
await page.evaluate(() => localStorage.removeItem('rt40-test-date-fail'))
await page.locator('[data-error-reload]').first().click().catch(() => {})
await nav.waitFor({ timeout: 8000 }).catch(() => {})
check('B: gangguan hilang → Muat ulang membuka aplikasi lagi', (await page.locator('[data-error-boundary]').count()) === 0 && (await nav.count()) === 1)

await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
