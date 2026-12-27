/**
 * Uji end-to-end Phase 10M: popup hari bisa digeser (swipe kiri/kanan + tombol ‹ ›), hapus lari dari popup,
 * kartu Volume mingguan (jumlah lari + sesi program terpisah, porsi santai hanya bila ≥ 50% km berjenis),
 * kartu Latihan hari ini (target pace di kanan, durasi rekomendasi, tanpa baris keterangan usaha).
 * Pixel 7, jam dipatok Sabtu 19 Des 2026. Data sintetis. Tanpa data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/dayswipe-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/dayswipe'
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
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'activityStreams', 'settings', 'trainingPlans', 'planWorkouts'], 'readwrite')
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
    tx.objectStore('settings').put({ id: 'homeLayout', key: 'homeLayout', value: { order: ['calendar', 'today', 'volume'], hidden: [] } })
    const run = (id, date, km, pace, hr) => {
      const sec = Math.round(km * pace)
      const t = [], d = [], h = [], moving = []
      for (let k = 0; k <= sec; k++) { t.push(k); d.push((k * 1000) / pace); h.push(hr); moving.push(true) }
      const startTime = Date.parse(`${date}T06:00:00+07:00`)
      tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: `ds:${id}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'GPX', startTime, date, distanceKm: km, movingSec: sec, elapsedSec: sec, elevationGainM: 0, avgHr: hr, maxHr: hr, importedAt: 1 })
      tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: `${id}.gpx`, startTime, t, d, moving, ele: null, hr: h, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
    run('ds-a', '2026-12-15', 5, 440, 132)
    run('ds-b', '2026-12-17', 5, 440, 130)
    tx.objectStore('activities').put({ id: 'ds-c', source: 'strava', dedupeKey: 'strava:ds-c', name: 'Morning Run', sport: 'run', sportRaw: 'Run', startTime: Date.parse('2026-12-16T06:00:00+07:00'), date: '2026-12-16', distanceKm: 12, movingSec: 5400, elapsedSec: 5400, elevationGainM: 10, avgHr: 135, maxHr: 150, importedAt: 1 })
    const plan = { id: 'ds-plan', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'ds-r1', name: 'Lomba 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }], settings: { runDays: [6, 0], longRunDay: 0, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 15, longestKm: 8, runsPerWeek: 2, ref: null, source: 'manual' }, evaluatedWeeks: ['2026-12-14'], holds: [] }
    tx.objectStore('trainingPlans').put(plan)
    const w = (id, date, kind, title, km, pace) => tx.objectStore('planWorkouts').put({ id, planId: 'ds-plan', date, week: '2026-12-14', phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: pace, effort: 'Santai — masih bisa ngobrol', description: '', key: false, strengthTemplateId: null, status: 'planned' })
    w('ds-w1', '2026-12-19', 'easy', 'Easy run', 5, [420, 450])
    w('ds-w2', '2026-12-20', 'long', 'Long run', 8, [450, 480])
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()
const cal = page.locator('[data-calendar="2026-12"]')
await cal.waitFor()
await page.waitForTimeout(600)

// 1) Kartu Volume mingguan
const vol = page.locator('[data-home-week]')
const runsMini = await vol.locator('[data-week-runs]').innerText()
check('Volume: "Lari 3" + "program 0/2 · 2 nanti"', (await vol.locator('[data-week-runs]').getAttribute('data-week-runs')) === '3' && /Lari\s*3\s*program 0\/2 · 2 nanti/.test(runsMini), runsMini.replace(/\n/g, ' | '))
const cut = await vol.locator('[data-mini-sub]').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))
check('keterangan kotak tidak terpotong (412 px)', cut.length === 0, cut.join(' | '))
const easy = await vol.locator('[data-week-easy]').innerText()
check('Porsi santai "—" bila km berjenis < 50% (10 dari 22 km) + "jenis diketahui 2/3 lari"', (await vol.locator('[data-week-easy]').getAttribute('data-week-easy')) === '' && /—\s*jenis diketahui 2\/3 lari · ideal 75–80%/.test(easy), easy.replace(/\n/g, ' | '))
await vol.locator('xpath=ancestor::section[1]').screenshot({ path: `${outDir}/volume-mingguan.png` })

// 2) Kartu Latihan hari ini
const today = page.locator('[data-today-card]')
// 10S: sebelum lari kartu memakai format ringkas yang sama dengan nilai "—"; target pace tampil di label bar pace
const tgt = await today.locator('[data-bar="cad"]').innerText()
const dur = await today.locator('[data-actual-sub]').innerText()
check('Latihan hari ini (10T): baris Cadence "— spm" tanpa isi bar', /Cadence\s*— spm/.test(tgt) && (await today.locator('[data-cad-fill]').count()) === 0, tgt.replace(/\n/g, ' | '))
const tb = await today.locator('[data-actual-pace]').boundingBox()
const lb = await today.locator('[data-actual-sub]').boundingBox()
check('pace berada di sisi kanan kartu', tb.x > lb.x + 100, `pace x ${Math.round(tb.x)} / durasi x ${Math.round(lb.x)}`)
check('sebelum lari: durasi & HR "—"', /Durasi — · HR —/.test(dur.replace(/\s+/g, ' ')), dur)
check('tanpa baris "Santai — masih bisa ngobrol"', !/masih bisa ngobrol/.test(await today.innerText()))
await today.locator('xpath=ancestor::section[1]').screenshot({ path: `${outDir}/latihan-hari-ini.png` })

// 3) Popup hari: geser & tombol
const sheetDate = () => page.locator('[data-day-sheet]').getAttribute('data-day-sheet')
const swipe = async (dx, dy = 0) => {
  const box = await page.locator('[data-day-swipe]').boundingBox()
  const x = box.x + box.width / 2, y = box.y + 60
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 })
  await page.mouse.move(x + dx, y + dy, { steps: 4 })
  await page.mouse.up()
  await page.waitForTimeout(350)
}
await cal.locator('[data-day="2026-12-15"]').click()
await page.locator('[data-day-sheet="2026-12-15"]').waitFor()
check('judul popup memuat hari: "Sel, 15 Des 2026" + tombol ‹ ›', /Sel, 15 Des 2026/.test(await page.locator('[role="dialog"] h2').innerText()) && (await page.locator('[data-day-prev]').count()) === 1 && (await page.locator('[data-day-next]').count()) === 1)
await swipe(-180)
check('geser kiri → hari berikutnya (16 Des)', (await sheetDate()) === '2026-12-16', await sheetDate())
await page.screenshot({ path: `${outDir}/popup-geser-16.png` })
await swipe(180)
await swipe(180)
check('geser kanan 2× → 14 Des (hari kosong tetap tampil)', (await sheetDate()) === '2026-12-14' && /Tidak ada aktivitas/.test(await page.locator('[data-day-sheet]').innerText()), await sheetDate())
await swipe(-30, 200)
check('gerak vertikal / pendek tidak pindah hari', (await sheetDate()) === '2026-12-14')
// sentuhan sungguhan (seperti di HP): event touch lewat CDP
const cdp = await context.newCDPSession(page)
const touchSwipe = async (dx) => {
  const box = await page.locator('[data-day-swipe]').boundingBox()
  const x = box.x + box.width / 2, y = box.y + 60
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let k = 1; k <= 6; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * k) / 6, y: y + k }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(350)
}
await touchSwipe(-200)
check('geser dengan sentuhan (touch) → 15 Des', (await sheetDate()) === '2026-12-15', await sheetDate())
await page.locator('[data-day-next]').click()
await page.locator('[data-day-next]').click()
check('tombol › 2× → 17 Des', (await sheetDate()) === '2026-12-17')

// 4) Hapus lari
const sheet = page.locator('[data-day-sheet="2026-12-17"]')
await sheet.locator('[data-day-run-delete]').click()
const askTxt = await sheet.locator('[data-day-run-delete-ask]').innerText()
check('konfirmasi hapus: rekaman ikut terhapus, tidak bisa dibatalkan, masuk lagi bila diimpor ulang', /Rekaman HR\/pace per detik ikut terhapus/.test(askTxt) && /Tidak bisa dibatalkan/.test(askTxt) && /diimpor ulang/.test(askTxt))
await page.screenshot({ path: `${outDir}/popup-hapus-konfirmasi.png` })
await sheet.locator('[data-day-run-delete-cancel]').click()
check('Batal → lari tetap ada', (await sheet.locator('[data-day-run]').count()) === 1 && (await sheet.locator('[data-day-run-delete-ask]').count()) === 0)
await sheet.locator('[data-day-run-delete]').click()
await sheet.locator('[data-day-run-delete-confirm]').click()
await sheet.locator('[data-day-run]').waitFor({ state: 'detached' })
await page.waitForTimeout(400)
check('Hapus → popup jadi "Tidak ada aktivitas"', /Tidak ada aktivitas/.test(await sheet.innerText()))
const left = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => { const tx = r.result.transaction(['activities', 'activityStreams']); const a = tx.objectStore('activities').get('ds-b'); const s = tx.objectStore('activityStreams').get('ds-b'); tx.oncomplete = () => { res([a.result ?? null, s.result ?? null]); r.result.close() } } }))
check('lari & rekamannya terhapus dari database', left[0] === null && left[1] === null)
await page.keyboard.press('Escape')
await page.locator('[data-day-sheet]').waitFor({ state: 'detached' })
await page.waitForTimeout(300)
check('kalender 17 Des tanpa lari; Volume jadi 2 lari', !/run/.test((await cal.locator('[data-day="2026-12-17"]').getAttribute('data-kinds')) ?? '') && (await vol.locator('[data-week-runs]').getAttribute('data-week-runs')) === '2')

check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
