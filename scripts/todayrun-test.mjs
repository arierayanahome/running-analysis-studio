/**
 * Uji end-to-end Phase 10Q: hasil lari hari ini (aktual dari GPX) di kartu Latihan hari ini.
 * Program & lari sintetis; GPX dari fixture dengan tanggal digeser. Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/todayrun-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/todayrun'
mkdirSync(outDir, { recursive: true })
const fx = (n) => fileURLToPath(new URL(`../tests/fixtures/gpx/${n}`, import.meta.url))
const shifted = (n, from, to) => {
  const p = `${outDir}/${n.replace('.gpx', '')}-${to}.gpx`
  writeFileSync(p, readFileSync(fx(n), 'utf8').replaceAll(from, to))
  return p
}
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
const page = await context.newPage()
await page.clock.install({ time: new Date('2026-12-19T07:00:00+07:00') })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['settings', 'trainingPlans', 'planWorkouts'], 'readwrite')
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
    tx.objectStore('settings').put({ id: 'homeLayout', key: 'homeLayout', value: { order: ['today', 'calendar', 'volume'], hidden: [] } })
    tx.objectStore('trainingPlans').put({ id: 'tr-plan', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'tr-r1', name: 'Lomba 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }], settings: { runDays: [6, 1], longRunDay: 1, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 15, longestKm: 8, runsPerWeek: 2, ref: null, source: 'manual' }, evaluatedWeeks: ['2026-12-14'], holds: [] })
    const w = (id, date, kind, title, km, pace) => tx.objectStore('planWorkouts').put({ id, planId: 'tr-plan', date, week: '2026-12-14', phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: pace, effort: 'Santai', description: '', key: false, strengthTemplateId: null, status: 'planned' })
    w('tr-w1', '2026-12-19', 'easy', 'Easy run', 5, [420, 450])
    w('tr-w2', '2026-12-21', 'long', 'Long run', 8, [450, 480])
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()
const card = page.locator('[data-today-card]')
await card.waitFor()
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ').trim()
check('sebelum lari: kartu rencana saja, tanpa blok hasil', (await card.locator('[data-today-actual]').count()) === 0)

const importGpx = async (file) => {
  await page.goto(`${BASE}/#runs`)
  await page.getByTestId('activity-input').setInputFiles(file)
  await page.getByText(/1 lari baru ditambahkan/).waitFor({ timeout: 15000 })
  await page.goto(`${BASE}/#dashboard`)
  await card.waitFor()
}

// 1. Sabtu 19 Des: easy run dijadwalkan → impor GPX pagi ini (tanpa reload)
await importGpx(shifted('zepp-easy-run.gpx', '2026-12-10T', '2026-12-18T')) // 18 Des 22:00Z = 19 Des 05:00 WIB
const blk = card.locator('[data-today-actual]')
await blk.waitFor({ timeout: 5000 }).catch(() => {})
check('setelah impor: blok "Hasil lari hari ini" muncul tanpa reload', (await blk.getAttribute('data-today-actual')) === 'plan' && /Hasil lari hari ini/.test(await txt(blk)))
const row = (k) => blk.locator(`[data-actual-row="${k}"]`)
const km = await txt(row('km'))
check('Jarak: rencana 5 km vs aktual dari GPX', /^Jarak 5 km \d+(,\d+)? km/.test(km), km)
const pace = await txt(row('pace'))
check('Pace: rencana 7:00–7:30 vs aktual mm:ss /km + label perbandingan', /^Pace 7:00–7:30 \d:\d\d \/km (masuk target|lebih cepat dari target|lebih lambat dari target)$/.test(pace), pace)
const dur = await txt(row('time'))
check('Durasi: rencana ±35–38 menit vs aktual m:ss', /^Durasi ±35–38 menit \d+:\d\d/.test(dur), dur)
const hr = await txt(row('hr'))
check('HR rata-rata aktual + zona (HR maks 190)', /^HR rata-rata — \d{3} bpm \(Z[1-5]\)$/.test(hr), hr)
check('label "Selesai" + tautan detail lari', /Selesai/.test(await txt(card)) && (await blk.locator('[data-actual-detail]').count()) === 1)
await card.locator('xpath=ancestor::section[1]').screenshot({ path: `${outDir}/today-actual-plan.png` })

// 2. Minggu 20 Des: istirahat di jadwal, tapi lari (fartlek) → di luar jadwal
await page.clock.setSystemTime(new Date('2026-12-20T08:00:00+07:00'))
await page.locator('[data-refresh]').click()
await page.waitForFunction(() => /20 Des/.test(document.querySelector('[data-header-date]')?.textContent ?? ''))
await page.waitForFunction(() => !document.querySelector('[data-today-actual]'), null, { timeout: 5000 }).catch(() => {})
check('hari berikutnya tanpa lari: blok hasil hilang, kartu "Latihan berikutnya"', (await card.locator('[data-today-actual]').count()) === 0 && /Latihan berikutnya/i.test(await txt(card.locator('xpath=ancestor::section[1]'))))
await importGpx(shifted('zepp-fartlek.gpx', '2026-12-11T', '2026-12-19T')) // 19 Des 22:00Z = 20 Des 05:00 WIB
await blk.waitFor({ timeout: 5000 }).catch(() => {})
const off = await txt(card.locator('xpath=ancestor::section[1]'))
check('hari istirahat + lari: judul "Lari hari ini", blok "di luar jadwal" tanpa kolom rencana', (await blk.getAttribute('data-today-actual')) === 'off-plan' && /^Lari hari ini/i.test(off) && /Lari hari ini \(di luar jadwal\)/.test(off) && !/Rencana/.test(await txt(blk)), off.slice(0, 120))
check('tetap menampilkan latihan berikutnya (Long run Senin)', /Di jadwal hari ini istirahat\. Berikutnya Senin/.test(off) && /Long run/.test(off))
await card.locator('xpath=ancestor::section[1]').screenshot({ path: `${outDir}/today-actual-offplan.png` })

// 3. Senin 21 Des: dua lari, satu tanpa HR & tanpa jarak (mis. treadmill manual) → total & "—" jujur
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities'], 'readwrite')
    const put = (id, h, km, sec, hr) => tx.objectStore('activities').put({ id, source: 'strava', dedupeKey: `tr:${id}`, name: id === 'tr-am' ? 'Lari pagi' : 'Treadmill', sport: 'run', sportRaw: 'Run', startTime: Date.parse(`2026-12-21T${h}:00:00+07:00`), date: '2026-12-21', distanceKm: km, movingSec: sec, elapsedSec: sec, elevationGainM: 0, avgHr: hr, maxHr: null, importedAt: 1 })
    put('tr-am', '05', 6, 2700, null)
    put('tr-pm', '18', null, 1200, null)
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.clock.setSystemTime(new Date('2026-12-21T19:00:00+07:00'))
await page.reload()
await card.waitFor()
await blk.waitFor()
const two = await txt(blk)
check('dua lari: "2 lari · total", daftar per lari', /2 lari · total/.test(two) && (await blk.locator('[data-actual-runs] li').count()) === 2, two.slice(0, 80))
check('tanpa HR → "—"; jarak/pace total hanya dari lari yang punya jarak', /^HR rata-rata — —$/.test(await txt(row('hr'))) && /^Jarak 8 km 6 km/.test(await txt(row('km'))) && /−2 km|-2 km/.test(await txt(row('km'))) && /^Pace 7:30–8:00 7:30 \/km masuk target$/.test(await txt(row('pace'))), `${await txt(row('km'))} | ${await txt(row('pace'))} | ${await txt(row('hr'))}`)
check('durasi total kedua lari (45 + 20 menit)', /^Durasi ±60–64 menit 1:05:00$/.test(await txt(row('time'))), await txt(row('time')))

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
