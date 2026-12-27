/**
 * Uji end-to-end Phase 10L: jenis lari bisa dikonfirmasi/diubah dari popup hari kalender, pilihan pengguna mengalahkan
 * aturan HR untuk tanda keras (HR jadi catatan), status sumber data per lari (Zepp / Strava ringkasan / FIT arsip Strava),
 * dan saran fartlek tidak muncul bila HR tidak naik saat dorongan. Pixel 7, jam dipatok Sabtu 19 Des 2026.
 * Data sintetis disuntik ke IndexedDB. Tanpa data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/runtype-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/runtype'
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
    const tx = db.transaction(['activities', 'activityStreams', 'settings'], 'readwrite')
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
    /** segs: [detik, pace dtk/km, hr | (detikDalamSegmen) => hr] */
    const run = (id, date, source, fileName, segs, { cad = 170, name = 'Lari sore' } = {}) => {
      const t = [0], d = [0], hr = [138], moving = [true], cads = [cad]
      for (const [sec, pace, h] of segs)
        for (let k = 0; k < sec; k++) {
          t.push(t.at(-1) + 1)
          d.push(d.at(-1) + 1000 / pace)
          hr.push(typeof h === 'function' ? h(k) : h)
          moving.push(true)
          cads.push(cad)
        }
      const n = t.at(-1)
      const startTime = Date.parse(`${date}T06:00:00+07:00`)
      tx.objectStore('activities').put({ id, source, dedupeKey: `rt:${id}`, name, sport: 'run', sportRaw: source === 'strava' ? 'Run' : 'GPX', startTime, date, distanceKm: Math.round(d.at(-1)) / 1000, movingSec: n, elapsedSec: n, elevationGainM: 0, avgHr: Math.round(hr.reduce((a, b) => a + b, 0) / hr.length), maxHr: Math.max(...hr), importedAt: 1 })
      tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName, startTime, t, d, moving, ele: null, hr, cad: cad === null ? null : cads, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
    const F = [[600, 420], [30, 285], [90, 450], [60, 285], [150, 450], [45, 285], [60, 450], [90, 285], [120, 450], [40, 285], [200, 450], [75, 285], [480, 420]]
    // A: fartlek sungguhan (HR naik saat dorongan) — file Zepp
    run('rt-a', '2026-12-17', 'gpx', 'Zepp-sintetis-a.gpx', F.map(([s, p]) => [s, p, p < 330 ? (k) => (k >= 30 ? 168 : 140) : 138]))
    // B: pace rata tapi HR tinggi 30 mnt (Z4) — file Zepp
    run('rt-b', '2026-12-15', 'gpx', 'Zepp-sintetis-b.gpx', [[1800, 420, 160], [600, 430, 140]])
    // C: Strava ringkasan saja (tanpa rekaman)
    tx.objectStore('activities').put({ id: 'rt-c', source: 'strava', dedupeKey: 'strava:rt-c', name: 'Morning Run', sport: 'run', sportRaw: 'Run', startTime: Date.parse('2026-12-14T06:00:00+07:00'), date: '2026-12-14', distanceKm: 5, movingSec: 2700, elapsedSec: 2700, elevationGainM: 10, avgHr: 130, maxHr: 145, importedAt: 1 })
    // D: dorongan tanpa kenaikan HR (HR rata 120)
    run('rt-d', '2026-12-12', 'gpx', 'Zepp-sintetis-d.gpx', F.map(([s, p]) => [s, p, 120]))
    // E: Strava + rekaman FIT dari arsip, tanpa cadence
    run('rt-e', '2026-12-11', 'strava', '16000000005.fit.gz', [[2400, 420, 135]], { cad: null, name: 'Evening Run' })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()
const cal = page.locator('[data-calendar="2026-12"]')
await cal.waitFor()
await page.waitForTimeout(600)
const fire = (d) => cal.locator(`[data-day="${d}"] [data-fire]`).count()
const open = async (d) => {
  await cal.locator(`[data-day="${d}"]`).click()
  const s = page.locator(`[data-day-sheet="${d}"]`)
  await s.waitFor()
  await page.waitForTimeout(300)
  return s
}
const close = async (s) => {
  await page.keyboard.press('Escape')
  await s.waitFor({ state: 'detached' })
  await page.waitForTimeout(300)
}

// 1) Fartlek sungguhan: saran Fartlek, hari keras; status Zepp lengkap
check('awal: 17 Des keras (saran Fartlek), 15 Des keras (HR Z4), 12 Des tidak', (await fire('2026-12-17')) === 1 && (await fire('2026-12-15')) === 1 && (await fire('2026-12-12')) === 0)
let s = await open('2026-12-17')
let row = s.locator('[data-day-type]')
check('popup: "Jenis: Fartlek · saran app (keyakinan …)"', (await row.getAttribute('data-day-type')) === 'fartlek' && (await row.getAttribute('data-day-type-source')) === 'suggested' && /Fartlek.*saran app \(keyakinan/.test(await row.innerText()), (await row.innerText()).replace(/\n/g, ' | '))
const src = s.locator('[data-day-source]')
check('status data: GPX Zepp · rekaman per detik ✓ (HR, cadence)', (await src.getAttribute('data-day-source')) === 'zepp' && (await src.getAttribute('data-day-track')) === 'GPX' && /Sumber: GPX Zepp.*Rekaman per detik ✓.*HR, cadence/.test(await src.innerText()), await src.innerText())
await page.screenshot({ path: `${outDir}/popup-saran-fartlek.png` })

// 2) Ubah → Easy: tanda keras hilang, terkonfirmasi
await row.locator('[data-day-type-edit]').click()
check('picker berisi 11 jenis lari', (await s.locator('[data-day-type-option]').count()) === 11)
await page.screenshot({ path: `${outDir}/popup-pilih-jenis.png` })
await s.locator('[data-day-type-option="easy"]').click()
await page.waitForFunction(() => document.querySelector('[data-day-sheet="2026-12-17"] [data-day-type]')?.getAttribute('data-day-type-source') === 'confirmed')
await page.waitForTimeout(400)
row = s.locator('[data-day-type]')
check('setelah Ubah → Easy: "dikonfirmasi (saran app: Fartlek)"', (await row.getAttribute('data-day-type')) === 'easy' && /dikonfirmasi \(saran app: Fartlek\)/.test(await row.innerText()), (await row.innerText()).replace(/\n/g, ' | '))
check('popup: kotak "Keras" hilang', (await s.locator('[data-day-intensity]').count()) === 0)
await page.screenshot({ path: `${outDir}/popup-easy-dikonfirmasi.png` })
await close(s)
check('kalender: cincin api 17 Des hilang', (await fire('2026-12-17')) === 0)
const saved = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => { const g = r.result.transaction('activities').objectStore('activities').get('rt-a'); g.onsuccess = () => { res(g.result.runType?.type ?? null); r.result.close() } } }))
check('tersimpan di lari yang sama (runType = easy)', saved === 'easy', String(saved))

// 3) Kembalikan ke saran → Fartlek lagi, api kembali
s = await open('2026-12-17')
await s.locator('[data-day-type-reset]').click()
await page.waitForFunction(() => document.querySelector('[data-day-sheet="2026-12-17"] [data-day-type]')?.getAttribute('data-day-type-source') === 'suggested')
check('Kembalikan ke saran app → Fartlek (saran) + kotak Keras muncul lagi', (await s.locator('[data-day-type]').getAttribute('data-day-type')) === 'fartlek' && (await s.locator('[data-day-intensity]').count()) === 1)
await close(s)
check('kalender: cincin api 17 Des kembali', (await fire('2026-12-17')) === 1)

// 4) HR tinggi + dikonfirmasi Easy → tanda hilang, HR jadi catatan
s = await open('2026-12-15')
check('15 Des: alasan keras dari rekaman HR', /menit di Z4–Z5/.test(await s.locator('[data-day-intensity]').innerText()))
await s.locator('[data-day-type-edit]').click()
await s.locator('[data-day-type-option="easy"]').click()
await s.locator('[data-day-hr-note]').waitFor()
const note = await s.locator('[data-day-hr-note]').innerText()
check('catatan HR: "30 menit di Z4–Z5 walau dikonfirmasi Easy … Tidak dipakai untuk tanda keras"', /30 menit di Z4–Z5 walau dikonfirmasi Easy/.test(note) && /panas, kurang tidur/.test(note) && /Tidak dipakai untuk tanda keras/.test(note), note.replace(/\n/g, ' '))
check('15 Des: kotak Keras hilang', (await s.locator('[data-day-intensity]').count()) === 0)
await page.screenshot({ path: `${outDir}/popup-catatan-hr.png` })
await close(s)
check('kalender: cincin api 15 Des hilang', (await fire('2026-12-15')) === 0)

// 5) Strava ringkasan saja
s = await open('2026-12-14')
const srcC = s.locator('[data-day-source]')
check('Strava tanpa rekaman: "Ringkasan saja (activities.csv)… Impor ulang ZIP"', (await srcC.getAttribute('data-day-source')) === 'strava' && (await srcC.getAttribute('data-day-track')) === 'none' && /Strava \(arsip ZIP\).*Ringkasan saja \(activities\.csv\).*Impor ulang ZIP/.test(await srcC.innerText()), await srcC.innerText())
check('jenis: "—" belum ada rekaman, tetap bisa Ubah', /belum ada rekaman/.test(await s.locator('[data-day-type]').innerText()) && (await s.locator('[data-day-type-edit]').count()) === 1 && (await s.locator('[data-day-type-confirm]').count()) === 0)
await page.screenshot({ path: `${outDir}/popup-strava-ringkasan.png` })
await close(s)

// 6) Dorongan tanpa kenaikan HR → bukan fartlek
s = await open('2026-12-12')
const tD = await s.locator('[data-day-type]').getAttribute('data-day-type')
check('HR rata 120 saat dorongan → saran bukan Fartlek/Interval', tD !== 'fartlek' && tD !== 'interval' && tD !== '', tD)
await close(s)

// 7) Strava + FIT arsip tanpa cadence
s = await open('2026-12-11')
const srcE = await s.locator('[data-day-source]').innerText()
check('Strava + FIT: "FIT dari arsip Strava · HR · tanpa cadence, elevasi"', /FIT dari arsip Strava/.test(srcE) && /tanpa cadence, elevasi/.test(srcE), srcE)
await close(s)

check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
