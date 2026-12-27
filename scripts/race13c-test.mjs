/**
 * Uji end-to-end Phase 13C (review lomba di Beranda termasuk Jadwal lomba, halaman lomba untuk lomba Jadwal lomba,
 * Hari H dari jam start, sepatu per jenis sesi & rotasi) — Pixel 7, jam dipatok Selasa 15 Des 2026. Data sintetis saja.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/race13c-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/race13c'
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
await page.clock.setFixedTime(new Date('2026-12-15T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()

// seed: lari Nov–Des dengan jenis, lomba 13 Des (Jadwal lomba, target 1:00:00), lomba 20 Des (start 06:00, target 30:00), 2 sepatu
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'shoes', 'settings'], 'readwrite')
    let i = 0
    const run = (date, km, sec, type, shoeId, elapsed = sec) => tx.objectStore('activities').put({ id: `rc-${++i}`, source: 'strava', dedupeKey: `rc:${i}`, name: `Lari ${i}`, sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T05:30:00+07:00`), date, distanceKm: km, movingSec: sec, elapsedSec: elapsed, elevationGainM: 10, avgHr: 150, maxHr: 168, importedAt: 1, shoeId, runType: { type, confirmedAt: 1 } })
    ;['2026-11-02', '2026-11-05', '2026-11-09', '2026-11-12', '2026-11-16', '2026-11-19', '2026-11-23', '2026-11-26', '2026-11-30', '2026-12-03', '2026-12-07', '2026-12-10'].forEach((d) => run(d, 6, 2520, 'easy', 'rc-daily'))
    ;['2026-11-21', '2026-11-28', '2026-12-05'].forEach((d) => run(d, 5, 1650, 'tempo', 'rc-racer'))
    run('2026-12-13', 10.1, 3300, 'race', 'rc-racer', 3360)
    tx.objectStore('shoes').put({ id: 'rc-daily', name: 'Sepatu Harian', startDate: '2026-01-01', startKm: 0, limitKm: 700, isDefault: true, retired: false, createdAt: 1 })
    tx.objectStore('shoes').put({ id: 'rc-racer', name: 'Sepatu Kencang', startDate: '2026-01-01', startKm: 0, limitKm: 500, isDefault: false, retired: false, createdAt: 2 })
    tx.objectStore('settings').put({ id: 'raceCalendar', key: 'raceCalendar', value: [
      { id: 'rc-kota', name: 'Lomba Kota 10K', date: '2026-12-13', distanceKm: 10, registered: true, startTime: '05:30', targetSec: 3600, createdAt: 1 },
      { id: 'rc-pantai', name: 'Lomba Pantai 5K', date: '2026-12-20', distanceKm: 5, registered: true, startTime: '06:00', targetSec: 1800, createdAt: 2 },
    ] })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()

// Beranda: review lomba Jadwal lomba
const done = page.locator('[data-home-race-done]')
await done.waitFor()
const review = await done.locator('[data-home-race-review]').innerText()
check('Beranda: review "Lomba Kota 10K selesai" (Jadwal lomba)', (await done.getAttribute('data-home-race-done')) === 'calendar' && /Lomba Kota 10K selesai/.test(await done.innerText()))
check('review otomatis: 56:00 · −4:00 dari target', /56:00 · −4:00 dari target/.test(review), review)
const next = page.locator('[data-home-race]')
check('chip lomba berikutnya (Jadwal lomba, 5 hari) → halaman lomba', (await next.getAttribute('href')) === '#training/plan/race/rc-pantai' && (await next.locator('[data-home-race-plan]').count()) === 1, await next.getAttribute('href'))
await page.screenshot({ path: `${outDir}/beranda-review.png` })

// halaman lomba selesai (Jadwal lomba)
await done.click()
const plan = page.locator('[data-race-plan="rc-kota"]')
await plan.waitFor()
check('halaman lomba terbuka untuk lomba Jadwal lomba', (await plan.getAttribute('data-race-source')) === 'calendar' && /start 05:30/.test(await plan.innerText()))
check('hasil: 56:00, −4:00 vs acuan', (await plan.locator('[data-result-time]').innerText()) === '56:00' && /−4:00/.test(await plan.locator('[data-result-vs-goal]').innerText()))
const before = await plan.locator('[data-race-prediction]').count()
const after = plan.locator('[data-race-prediction-after]')
check('prediksi sesudah lomba tampil dengan keyakinan', before === 0 || ((await after.count()) === 1 && /Prediksi sekarang \(setelah lomba\)/.test(await after.innerText()) && /(rendah|sedang|tinggi)/i.test(await after.innerText())), before ? await after.innerText().catch(() => '—') : 'tanpa prediksi sebelum')
check('tombol kembali → Jadwal lomba', (await page.locator('[data-race-back]').getAttribute('href')) === '#training/plan/races')
await page.screenshot({ path: `${outDir}/lomba-selesai.png`, fullPage: true })

// halaman lomba berikutnya: checklist + Hari H + sepatu lomba
await page.goto(`${BASE}/#training/plan/race/rc-pantai`)
const up = page.locator('[data-race-plan="rc-pantai"]')
await up.waitFor()
const hday = up.locator('[data-check="hday"]')
check('checklist race week untuk lomba Jadwal lomba', (await up.locator('[data-race-checklist]').count()) === 1)
check('Hari H: sarapan 03:30, tiba 05:15 (start 06:00)', /sarapan 03:30, tiba 05:15/.test(await hday.innerText()), await hday.innerText())
const shoe = up.locator('[data-check="shoe"]')
check('sepatu lomba = Sepatu Kencang (paling sering di sesi keras/lomba)', /Sepatu Kencang/.test(await shoe.innerText()) && /sesi keras\/lomba/.test(await shoe.innerText()), await shoe.innerText())
check('taper tanpa sesi program (lomba Jadwal lomba)', !/sesi di 7 hari terakhir program/.test(await up.locator('[data-check="taper"]').innerText()))
await page.screenshot({ path: `${outDir}/checklist-hari-h.png`, fullPage: true })

// Lari › Ringkasan: sepatu per jenis sesi & rotasi
await page.goto(`${BASE}/#runs`)
const shoes = page.locator('[data-shoes]')
await shoes.waitFor()
const daily = await page.locator('[data-shoe-usage="Sepatu Harian"]').innerText()
const racer = await page.locator('[data-shoe-usage="Sepatu Kencang"]').innerText()
check('Sepatu Harian: 72 km santai (90 hari)', /90 hari: 72 km santai/.test(daily), daily)
check('Sepatu Kencang: 15 km keras · 10 km lomba', /15 km keras · 10 km lomba/.test(racer), racer)
const rot = await page.locator('[data-shoe-rotation]').innerText()
check('baris rotasi: fakta saja', /Sepatu Kencang: dipakai di 1 lomba/.test(rot) && /Sepatu Harian: 100% santai/.test(rot) && !/sebaiknya|disarankan|beli/i.test(rot), rot)
await page.evaluate(() => document.querySelector('[data-shoes]').scrollIntoView({ block: 'center' }))
await page.waitForTimeout(200)
await page.screenshot({ path: `${outDir}/sepatu-rotasi.png` })

// Beranda tanpa lari lomba: "Belum ada lari yang cocok"
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['activities'], 'readwrite')
    tx.objectStore('activities').delete('rc-16')
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.goto(`${BASE}/`)
await page.reload()
await page.locator('[data-home-race-done]').waitFor()
check('tanpa lari lomba → "Belum ada lari yang cocok"', (await page.locator('[data-home-race-done]').getAttribute('data-race-found')) === '0' && /Belum ada lari yang cocok/.test(await page.locator('[data-home-race-review]').innerText()))

check('tanpa galat konsol / halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
