/**
 * Uji end-to-end Phase 13A (Latihan › Jadwal › Jadwal lomba: kartu "Widget Android" → Kirim ke widget lomba → satu baris RAL1 ≤ 500
 * berisi lomba program + jadwal lomba yang belum lewat, tanpa lokasi/catatan) — Pixel 7, jam dipatok Kamis 24 Des 2026.
 * navigator.share dipalsukan. Data sintetis saja.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/racewidget13a-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/racewidget13a'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const fakeShare = () => {
  window.__shareMode = 'ok'
  window.__shared = []
  window.__copied = []
  navigator.share = async (d) => {
    window.__shared.push(d)
    if (window.__shareMode === 'abort') throw new DOMException('batal', 'AbortError')
    if (window.__shareMode === 'error') throw new DOMException('gagal', 'DataError')
  }
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied.push(t) } }, configurable: true })
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
await context.addInitScript(fakeShare)
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-24T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()

// 1) tanpa lomba sama sekali
await page.goto(`${BASE}/#training/plan/races`)
const card = page.locator('[data-race-widget]')
await card.locator('[data-race-widget-count]').waitFor()
check('tanpa lomba: kartu tampil dengan keterangan "Belum ada lomba"', /Belum ada lomba/.test(await card.innerText()) && (await card.getAttribute('data-race-widget')) === '0')
check('tanpa lomba: baris "RAL1;t=2026-12-24;r="', (await card.locator('[data-race-widget-line]').textContent()) === 'RAL1;t=2026-12-24;r=')

// 2) seed: program aktif (2 lomba) + jadwal lomba (1 sama dengan program, 1 lain, 1 sudah lewat)
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['settings', 'trainingPlans'], 'readwrite')
    tx.objectStore('trainingPlans').put({ id: 'rw-plan', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-21', races: [{ id: 'rw-r1', name: 'Lomba Kota 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }, { id: 'rw-r2', name: 'Lomba Taman 10K', date: '2027-04-04', distanceKm: 10, targetSec: null, goal: 'fun' }], settings: { runDays: [1, 3, 5, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
    tx.objectStore('settings').put({ id: 'raceCalendar', key: 'raceCalendar', value: [
      { id: 'rw-c1', name: 'Lomba Kota', date: '2027-01-17', distanceKm: 5, registered: true, startTime: '05:30', location: 'Lapangan Contoh', note: 'parkir susah', targetSec: 1900, createdAt: 1 },
      { id: 'rw-c2', name: 'Lomba Pantai 5K', date: '2027-01-31', distanceKm: 5, registered: false, targetSec: 2700, createdAt: 2 },
      { id: 'rw-c3', name: 'Lomba Lalu', date: '2026-11-01', distanceKm: 5, registered: true, createdAt: 3 },
    ] })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()
await card.locator('[data-race-widget-count]').waitFor()
check('kartu: 3 lomba akan dikirim (yang lewat tidak ikut)', (await card.getAttribute('data-race-widget')) === '3' && /3 lomba/.test(await card.innerText()), await card.locator('[data-race-widget-count]').innerText())
await page.evaluate(() => document.querySelector('[data-race-widget]').scrollIntoView({ block: 'center' }))
await card.locator('[data-race-widget-send]').click()
await card.locator('[data-race-widget-msg]').waitFor()
const text = (await page.evaluate(() => window.__shared))[0]?.text ?? ''
check('Kirim → menu Bagikan dengan baris RAL1 persis', text === 'RAL1;t=2026-12-24;r=Lomba Kota 5K|2027-01-17|5|1800|1|05:30~Lomba Pantai 5K|2027-01-31|5|2700|0|-~Lomba Taman 10K|2027-04-04|10|-|-|-', text)
check('≤ 500 karakter, satu baris', text.length <= 500 && !text.includes('\n'), `${text.length}`)
check('privasi: tanpa lokasi & catatan', !/Lapangan|parkir/.test(text))
check('pesan terkirim menyebut widget "Lomba Berikutnya"', /Lomba Berikutnya/.test(await card.locator('[data-race-widget-msg]').innerText()))
await card.locator('summary').click()
await card.screenshot({ path: `${outDir}/kartu-widget-lomba.png` })

await page.evaluate(() => { window.__shareMode = 'abort' })
await card.locator('[data-race-widget-send]').click()
await page.waitForTimeout(150)
check('dibatalkan → "Dibatalkan."', /Dibatalkan/.test(await card.locator('[data-race-widget-msg]').innerText()))
await page.evaluate(() => { window.__shareMode = 'error' })
await card.locator('[data-race-widget-send]').click()
await page.waitForTimeout(150)
check('menu Bagikan gagal → teks disalin', /disalin/.test(await card.locator('[data-race-widget-msg]').innerText()) && (await page.evaluate(() => window.__copied[0])) === text)

check('tanpa galat konsol / halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
