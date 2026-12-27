/**
 * Uji end-to-end 15L — audit konsistensi angka antar kartu: lari tanpa jarak tidak dihitung sebagai lari,
 * lari kemungkinan dobel disebut di kartu Volume, Rekap latihan tidak menghitung lari bertanggal ke depan.
 * Pixel 7, data sintetis. Tanpa data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/audit15l-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/audit15l'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 2, timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } })
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-27T08:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.waitForTimeout(1500)
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['activities', 'settings'], 'readwrite')
    tx.objectStore('settings').put({ id: 'profileName', key: 'profileName', value: 'Budi' })
    let i = 0
    const run = (date, km, hh = 6, mm = 0) => {
      i++
      const startTime = Date.parse(`${date}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+07:00`)
      tx.objectStore('activities').put({ id: `au-${i}`, source: 'strava', dedupeKey: `au:${i}`, name: `Lari ${i}`, sport: 'run', sportRaw: 'Run', startTime, date, distanceKm: km, movingSec: km ? Math.round(km * 400) : 1800, elapsedSec: km ? Math.round(km * 420) : 1900, elevationGainM: 0, avgHr: 140, maxHr: 165, importedAt: 1, checkedAt: 1 })
    }
    for (const d of ['2026-10-05', '2026-10-20', '2026-11-03', '2026-11-17', '2026-12-01', '2026-12-08']) run(d, 6)
    run('2026-12-21', 5)
    run('2026-12-22', 6) // dobel: sama, jam bergeser 3 menit
    run('2026-12-22', 6.1, 6, 3)
    run('2026-12-24', null) // tanpa jarak
    run('2026-12-28', 9) // bertanggal ke depan
    tx.oncomplete = () => res()
  }
}))
await page.reload()
const vol = page.locator('[data-volume-tabs]').locator('xpath=ancestor::section[1]')
await vol.waitFor({ timeout: 20000 })
await vol.locator('[data-volume-tab="week"]').click()
const wk = await vol.innerText()
check('Volume minggu ini: lari tanpa jarak & bertanggal ke depan tidak dihitung', /17,1/.test(wk) && /Lari\s+3\b/.test(wk), wk.replace(/\s+/g, ' ').slice(0, 160))
const dup = vol.locator('[data-volume-dupes]')
check('lari dobel disebut di kartu Volume', (await dup.count()) === 1 && /22 Des/.test(await dup.innerText()), await dup.innerText().catch(() => '—'))
check('porsi santai: "0/3 lari" (lari tanpa jarak tidak ikut)', /0\/3 lari/.test(wk))
await dup.scrollIntoViewIfNeeded()
await page.evaluate(() => window.scrollBy(0, 220))
await vol.screenshot({ path: `${outDir}/1-volume-dobel.png` })

await page.goto(`${BASE}/#runs`)
await page.reload()
const rekap = page.locator('section', { hasText: 'Rekap latihan' }).first()
await rekap.waitFor({ timeout: 20000 })
await rekap.getByText('Memuat…').waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
const rt = await rekap.innerText()
check('Rekap latihan minggu ini tidak ikut lari bertanggal ke depan', !/26,1/.test(rt) && /17,1/.test(rt) && /\b3 lari/.test(rt) && !/\b4 lari 17/.test(rt), rt.replace(/\s+/g, ' ').slice(0, 160))
check('tanpa error halaman', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`)
process.exit(results.every(Boolean) ? 0 : 1)
