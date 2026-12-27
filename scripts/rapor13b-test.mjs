/**
 * Uji end-to-end Phase 13B (Lari › Progres › Rapor bulanan: isi rapor, ganti bulan, gambar PNG dengan/tanpa kesehatan,
 * privasi) — Pixel 7, jam dipatok Kamis 24 Des 2026. navigator.share & teks kanvas dipalsukan/dicatat. Data sintetis saja.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/rapor13b-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/rapor13b'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const init = () => {
  window.__shared = []
  window.__shareMode = 'ok'
  navigator.canShare = () => true
  navigator.share = async (d) => {
    window.__shared.push(d)
    if (window.__shareMode === 'abort') throw new DOMException('batal', 'AbortError')
  }
  window.__texts = []
  const orig = CanvasRenderingContext2D.prototype.fillText
  CanvasRenderingContext2D.prototype.fillText = function (t, ...rest) {
    window.__texts.push(String(t))
    return orig.call(this, t, ...rest)
  }
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
await context.addInitScript(init)
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-24T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()

// seed: lari Nov–Des, check-in, strength, badminton, sepatu, jadwal lomba dengan hasil
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'checkins', 'strengthSessions', 'crossSessions', 'shoes', 'settings'], 'readwrite')
    let i = 0
    const run = (date, km, sec, elapsed = sec) => tx.objectStore('activities').put({ id: `rp-${++i}`, source: 'strava', dedupeKey: `rp:${i}`, name: `Lari rute rahasia ${i}`, sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T05:30:00+07:00`), date, distanceKm: km, movingSec: sec, elapsedSec: elapsed, elevationGainM: 10, avgHr: 150, maxHr: 165, importedAt: 1 })
    ;['2026-11-10', '2026-11-14', '2026-11-20'].forEach((d) => run(d, 4, 1680))
    ;['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-15'].forEach((d) => run(d, 5, 2100))
    run('2026-12-13', 10.1, 3300, 3360)
    const ci = (date, sleep, rhr, hrv) => tx.objectStore('checkins').put({ id: `checkin-${date}`, date, sleepHours: sleep, sleepQuality: 3, fatigue: 2, soreness: 2, pain: [], notes: 'catatan-pribadi-xyz', rhr, hrv, createdAt: 1, updatedAt: 1 })
    ci('2026-12-01', 7, 58, 40)
    ci('2026-12-02', 6, 60, 50)
    tx.objectStore('strengthSessions').put({ id: 'rp-s1', date: '2026-12-06', startedAt: 1, finishedAt: 2, templateId: null, name: 'Core', entries: [], rpe: 6, notes: '' })
    tx.objectStore('crossSessions').put({ id: 'rp-x1', dedupeKey: 'manual:rp-x1', source: 'manual', sport: 'badminton', date: '2026-12-12', name: 'Badminton', durationSec: 5400, createdAt: 1 })
    tx.objectStore('shoes').put({ id: 'rp-shoe', name: 'Sepatu Harian', startDate: '2026-01-01', startKm: 0, limitKm: 700, isDefault: true, retired: false, createdAt: 1 })
    tx.objectStore('settings').put({ id: 'raceCalendar', key: 'raceCalendar', value: [
      { id: 'rp-c1', name: 'Lomba Kota 10K', date: '2026-12-13', distanceKm: 10, registered: true, startTime: '05:30', location: 'Lapangan Contoh', note: 'parkir susah', targetSec: 3600, createdAt: 1 },
    ] })
    tx.oncomplete = () => { db.close(); res() }
  }
}))

await page.goto(`${BASE}/#runs/progress/rapor`)
await page.reload()
const card = page.locator('[data-rapor]')
await card.locator('[data-rapor-row="km"]').waitFor()
const label = await card.locator('[data-rapor-label]').innerText()
check('bulan default: Desember 2026 · s.d. 24 Des', /Desember 2026/.test(label) && /s\.d\. 24 Des/.test(label), label)
const val = async (id) => (await card.locator(`[data-rapor-row="${id}"] [data-rapor-value]`).innerText()).trim()
check('lari: 65,1 km dari 12 lari, terjauh 10,1 km', (await val('km')) === '65,1 km' && /12 lari/.test(await card.locator('[data-rapor-row="km"]').innerText()) && (await val('long')) === '10,1 km', `${await val('km')} / ${await val('long')}`)
check('konsistensi: minggu ≥ 5 hari lari 1 dari 3', (await val('weeks')) === '1 dari 3')
check('lomba: Lomba Kota 10K 56:00, −4:00 dari target', (await val('race-0')) === '56:00' && /−4:00 dari target 1:00:00/.test(await card.locator('[data-rapor-row="race-0"]').innerText()))
check('latihan lain & sepatu: 1 strength, 1 badminton (1 j 30 m), sepatu 65,1 km', (await val('strength')) === '1' && (await val('cross')) === '1' && /1 j 30 m/.test(await card.locator('[data-rapor-row="cross"]').innerText()) && (await val('shoe-0')) === '65,1 km')
check('kesehatan di aplikasi: 2 hari, tidur 6,5 jam, RHR 59, HRV 45', (await val('days')) === '2' && (await val('sleep')) === '6,5 jam' && (await val('rhr')) === '59 bpm' && (await val('hrv')) === '45 ms')
check('tanpa skor total: tidak ada nilai "/100" di luar skor disiplin program', !(await card.innerText()).includes('/100'))
await card.screenshot({ path: `${outDir}/kartu-rapor.png` })

await card.locator('[data-rapor-prev]').click()
await page.waitForFunction(() => document.querySelector('[data-rapor]')?.getAttribute('data-rapor') === '2026-11')
// data bulan baru dibaca async → tunggu labelnya ikut berganti (sebelumnya kadang flaky)
await page.waitForFunction(() => /November/.test(document.querySelector('[data-rapor-label]')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {})
await card.locator('[data-rapor-row="km"]').waitFor()
check('bulan sebelumnya: November 2026 (12 km), tombol sebelumnya mati di bulan pertama', /November 2026/.test(await card.locator('[data-rapor-label]').innerText()) && (await val('km')) === '12 km' && (await card.locator('[data-rapor-prev]').isDisabled()))
await card.locator('[data-rapor-next]').click()
await page.waitForFunction(() => document.querySelector('[data-rapor]')?.getAttribute('data-rapor') === '2026-12')
check('bulan berikutnya mati di bulan berjalan', await card.locator('[data-rapor-next]').isDisabled())

// gambar
await page.evaluate(() => { window.__texts = [] })
await card.locator('[data-rapor-share]').click()
const sheet = page.locator('[data-rapor-sheet]')
await sheet.locator('[data-rapor-canvas="plain"]').waitFor()
await page.waitForTimeout(200)
const size = await page.evaluate(() => { const c = document.querySelector('[data-rapor-canvas]'); return [c.width, c.height] })
check('PNG 1080 × ≥ 1350, kesehatan mati secara default', size[0] === 1080 && size[1] >= 1350 && !(await sheet.locator('[data-rapor-health]').isChecked()), size.join('×'))
const plainTexts = await page.evaluate(() => window.__texts.join(' | '))
check('PNG tanpa kesehatan: tidak ada tidur/RHR/HRV', !/Tidur|RHR|HRV|KESEHATAN/.test(plainTexts))
check('privasi PNG: tanpa nama lari, lokasi, catatan', !/rahasia|Lapangan|parkir|catatan-pribadi/.test(plainTexts))
check('PNG berisi angka utama & lomba', /65,1/.test(plainTexts) && /Lomba Kota 10K/.test(plainTexts) && /RAPOR BULANAN/.test(plainTexts))
const plainPng = await page.evaluate(() => document.querySelector('[data-rapor-canvas]').toDataURL('image/png'))
writeFileSync(`${outDir}/rapor-tanpa-kesehatan.png`, Buffer.from(plainPng.split(',')[1], 'base64'))

await page.evaluate(() => { window.__texts = [] })
await sheet.locator('[data-rapor-health]').check()
await sheet.locator('[data-rapor-canvas="health"]').waitFor()
await page.waitForTimeout(200)
const healthTexts = await page.evaluate(() => window.__texts.join(' | '))
check('Sertakan kesehatan → tidur, RHR, HRV ikut', /KESEHATAN/.test(healthTexts) && /6,5 jam/.test(healthTexts) && /59 bpm/.test(healthTexts))
const healthPng = await page.evaluate(() => document.querySelector('[data-rapor-canvas]').toDataURL('image/png'))
writeFileSync(`${outDir}/rapor-dengan-kesehatan.png`, Buffer.from(healthPng.split(',')[1], 'base64'))

await sheet.locator('[data-rapor-send]').click()
await sheet.locator('[data-rapor-msg]').waitFor()
const shared = await page.evaluate(() => window.__shared.map((d) => (d.files ?? []).map((f) => [f.name, f.type, f.size])))
check('Bagikan → 1 file rapor-lari-2026-12.png (image/png)', shared.length === 1 && shared[0].length === 1 && shared[0][0][0] === 'rapor-lari-2026-12.png' && shared[0][0][1] === 'image/png' && shared[0][0][2] > 10_000, JSON.stringify(shared))
await page.evaluate(() => { window.__shareMode = 'abort' })
await sheet.locator('[data-rapor-send]').click()
await page.waitForTimeout(200)
check('dibatalkan → "Dibatalkan."', /Dibatalkan/.test(await sheet.locator('[data-rapor-msg]').innerText()))
await page.screenshot({ path: `${outDir}/sheet-rapor.png` })

check('tanpa galat konsol / halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
