/** 0.11.56: menu Beranda → Ringkas dari atas; tombol kembali & selesai mengatur → tetap Lengkap. */
import { createRequire } from 'node:module'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const B = process.env.BASE_URL ?? 'http://localhost:4173'
let bad = 0
const check = (n, ok, x = '') => { if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ` — ${x}`}`) }
const br = await chromium.launch()
const cx = await br.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
const p = await cx.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
await p.goto(`${B}/#dashboard`)
await p.evaluate(() => new Promise((r) => {
  const q = indexedDB.open('running-analysis-studio')
  q.onsuccess = () => {
    const d = q.result, t = d.transaction('activities', 'readwrite')
    for (let i = 1; i <= 6; i++) {
      const ms = Date.now() - i * 2 * 86400000
      t.objectStore('activities').put({ id: `a${i}`, source: 'strava', dedupeKey: `a${i}`, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: ms, date: new Date(ms).toISOString().slice(0, 10), distanceKm: 5, movingSec: 2100, elapsedSec: 2100, elevationGainM: 0, avgHr: 140, maxHr: 165, importedAt: 1 })
    }
    t.oncomplete = () => { d.close(); r() }
  }
}))
await p.reload()
const nav = (n) => p.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name: n }).click()
const hash = (h) => p.waitForFunction((x) => location.hash === x, h)
// kartu kalender hanya ada di Lengkap
const mode = async () => { await p.waitForTimeout(500); return (await p.locator('[data-calendar]').count()) ? 'lengkap' : 'ringkas' }
const lengkap = async () => { await p.locator('[data-ringkas-full]').click(); await p.locator('[data-calendar]').waitFor() }

await p.locator('[data-ringkas-full]').waitFor()
check('dibuka di Ringkas', (await mode()) === 'ringkas')
await lengkap()
await nav('Lari')
await hash('#runs')
await p.goBack()
await hash('#dashboard')
check('tombol kembali → tetap Lengkap', (await mode()) === 'lengkap')
await nav('Latihan')
await hash('#training')
await nav('Beranda')
await hash('#dashboard')
check('menu Beranda dari halaman lain → Ringkas, dari atas', (await mode()) === 'ringkas' && (await p.evaluate(() => scrollY)) === 0)
await p.reload()
check('tetap Ringkas setelah muat ulang', (await mode()) === 'ringkas')
await lengkap()
await p.evaluate(() => scrollTo(0, 900))
await nav('Beranda')
check('sudah di Beranda Lengkap, ketuk menu Beranda → Ringkas, dari atas', (await mode()) === 'ringkas' && (await p.evaluate(() => scrollY)) === 0)
await lengkap()
await p.evaluate(() => { location.hash = '#dashboard/layout' })
await p.getByRole('button', { name: 'Batal' }).first().click()
await hash('#dashboard')
check('batal mengatur Beranda → tetap Lengkap', (await mode()) === 'lengkap')
await p.evaluate(() => { location.hash = '#dashboard/checkin' })
await p.locator('[data-checkin-zepp]').waitFor()
check('form check-in terbuka di atas Lengkap', (await mode()) === 'lengkap')
await p.keyboard.press('Escape')
await hash('#dashboard')
check('check-in ditutup → tetap Lengkap', (await mode()) === 'lengkap')
await p.evaluate(() => { location.hash = '#dashboard/family' })
await p.locator('[data-family-home], a[href="#dashboard"]').first().waitFor()
await p.locator('main a[href="#dashboard"]').first().click()
await hash('#dashboard')
check('kembali dari Keluarga → tetap Lengkap', (await mode()) === 'lengkap')
// geser antar-tab dengan jari
await nav('Lari')
await hash('#runs')
const cdp = await cx.newCDPSession(p)
const touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === null ? [] : [{ x, y: 420 }] })
await touch('touchStart', 110)
for (let k = 1; k <= 6; k++) await touch('touchMove', 110 + k * 38)
await touch('touchEnd', null)
await hash('#dashboard').catch(() => {})
check('geser antar-tab ke Beranda → Ringkas', (await p.evaluate(() => location.hash)) === '#dashboard' && (await mode()) === 'ringkas')
check('tanpa error halaman', errs.length === 0, errs.join(' | '))
await br.close()
process.exit(bad ? 1 : 0)
