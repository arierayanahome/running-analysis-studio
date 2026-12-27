/**
 * Uji end-to-end Phase 9D (tanda intensitas di kalender titik) — Pixel 7, jam dipatok 18 Des 2026.
 * Data sintetis (lari GPX + rekaman HR 1 dtk, lari Strava tanpa rekaman) disuntik ke IndexedDB. Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/intensity-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/intensity'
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
await page.clock.setFixedTime(new Date('2026-12-18T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()

// HR maks manual 190 → zona % HR maks: Z4 ≥ 152, Z5 ≥ 171
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'activityStreams', 'settings'], 'readwrite')
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
    let i = 0
    /** segs: [menit, pace dtk/km, hr]; type null = belum dikonfirmasi */
    const gpx = (date, type, segs) => {
      i++
      const id = `in-run-${String(i).padStart(4, '0')}`
      const t = [0], d = [0], hr = [segs[0][2]], moving = [true]
      for (const [min, pace, h] of segs)
        for (let k = 0; k < min * 60; k++) {
          t.push(t.at(-1) + 1)
          d.push(d.at(-1) + 1000 / pace)
          hr.push(h)
          moving.push(true)
        }
      const sec = t.at(-1)
      const startTime = Date.parse(`${date}T06:00:00+07:00`)
      tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: `in:${i}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime, date, distanceKm: Math.round(d.at(-1)) / 1000, movingSec: sec, elapsedSec: sec, elevationGainM: 0, avgHr: Math.round(hr.reduce((a, b) => a + b, 0) / hr.length), maxHr: Math.max(...hr), importedAt: 1, ...(type ? { runType: { type, confirmedAt: 1 } } : {}) })
      tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: `${id}.gpx`, startTime, t, d, moving, ele: null, hr, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
    const strava = (date, min, km, avgHr) => {
      i++
      tx.objectStore('activities').put({ id: `in-run-${String(i).padStart(4, '0')}`, source: 'strava', dedupeKey: `strava:in${i}`, name: `Strava ${date}`, sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: km, movingSec: min * 60, elapsedSec: min * 60, elevationGainM: 0, avgHr, maxHr: null, importedAt: 1 })
    }
    for (const date of ['2026-11-20', '2026-11-23', '2026-11-26', '2026-11-29', '2026-12-02']) gpx(date, 'easy', [[40, 420, 140]])
    gpx('2026-12-04', 'interval', [[35, 400, 140]]) // keras karena jenis (dikonfirmasi), HR rendah
    gpx('2026-12-07', null, [[10, 420, 140], [25, 330, 160]]) // 25 mnt Z4 dari rekaman HR
    strava('2026-12-09', 45, 8, 158) // HR rata-rata Z4 (tanpa rekaman)
    gpx('2026-12-12', 'long', [[110, 430, 140]]) // long run santai, beban jauh di atas biasanya
    strava('2026-12-15', 40, 6, null) // tanpa HR/jenis → beban diasumsikan → tidak ditandai
    gpx('2026-12-16', 'easy', [[40, 420, 140]])
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()
const cal = page.locator('[data-calendar="2026-12"]')
await cal.waitFor()
const mark = (d) => page.locator(`[data-day="${d}"]`).getAttribute('data-mark')

check('interval dikonfirmasi → keras', (await mark('2026-12-04')) === 'hard')
check('rekaman HR 25 mnt di Z4 → keras', (await mark('2026-12-07')) === 'hard')
check('Strava HR rata-rata Z4 → keras', (await mark('2026-12-09')) === 'hard')
check('long run santai beban besar → "beban besar", bukan keras', (await mark('2026-12-12')) === 'big')
check('lari Strava tanpa data (beban diasumsikan) → tidak ditandai', (await mark('2026-12-15')) === null)
check('lari easy biasa → tidak ditandai', (await mark('2026-12-16')) === null && (await mark('2026-12-02')) === null)
check('10I: tanpa baris hitungan lari/keras/beban', (await page.locator('[data-cal-counts]').count()) === 0)
check('10I: legenda "Lari keras" (cincin api) muncul; tanda beban tidak di kalender', (await page.locator('[data-legend="hard"]').count()) === 1 && (await page.locator('[data-legend="big"]').count()) === 0 && (await page.locator('[data-day="2026-12-12"] [data-fire]').count()) === 0)
check('10I: tiap hari keras bercincin api (3)', (await page.locator('[data-calendar="2026-12"] [data-fire]').count()) === 3)
await page.locator('[data-cal-nav="-1"]').click()
await page.locator('[data-calendar="2026-11"]').waitFor()
check('bulan tanpa tanda: legenda Lari keras disembunyikan', (await page.locator('[data-legend]').count()) === 0)
await page.locator('[data-cal-nav="1"]').click()
await cal.waitFor()
const ring = await page.locator('[data-day="2026-12-04"] [data-fire]').evaluate((e) => getComputedStyle(e).backgroundImage)
check('tanda = cincin api (gradasi conic merah-oranye) di titik lari', /conic-gradient/.test(ring), ring.slice(0, 60))
check('aria-label menyebut "keras"', /keras/.test(await page.locator('[data-day="2026-12-04"]').getAttribute('aria-label')))
await cal.scrollIntoViewIfNeeded()
await page.locator('[data-calendar]').locator('xpath=ancestor::section[1]').screenshot({ path: `${outDir}/kalender-intensitas.png` }).catch(() => cal.screenshot({ path: `${outDir}/kalender-intensitas.png` }))

// detail hari
const sheet = async (d) => {
  await page.locator(`[data-day="${d}"]`).click()
  await page.locator(`[data-day-sheet="${d}"]`).waitFor()
  return page.locator(`[data-day-sheet="${d}"]`)
}
let s = await sheet('2026-12-04')
check('detail interval: alasan jenis dikonfirmasi, keyakinan tinggi', (await s.locator('[data-day-intensity="hard"]').getAttribute('data-confidence')) === 'high' && /Interval \(dikonfirmasi\)/i.test(await s.innerText()))
check('detail: "penanda saja — bukan skor"', /bukan skor/.test(await s.innerText()))
await page.screenshot({ path: `${outDir}/detail-keras.png` })
await page.keyboard.press('Escape')
s = await sheet('2026-12-07')
check('detail HR: "25 menit di Z4–Z5"', /25 menit di Z4–Z5/.test(await s.innerText()) && (await s.locator('[data-reason="hr"]').count()) === 1)
await page.keyboard.press('Escape')
s = await sheet('2026-12-09')
check('detail Strava: HR rata-rata 158 bpm = Z4, keyakinan sedang', /HR rata-rata 158 bpm = Z4/.test(await s.innerText()) && (await s.locator('[data-day-intensity]').getAttribute('data-confidence')) === 'medium')
await page.keyboard.press('Escape')
s = await sheet('2026-12-12')
const bigTxt = await s.innerText()
check('detail beban besar: rasio × rata-rata 28 hari', /Beban \d+ = \d+,?\d*× rata-rata hari lari 28 hari/.test(bigTxt), bigTxt.split('\n').find((l) => l.startsWith('Beban')))
await page.keyboard.press('Escape')
s = await sheet('2026-12-15')
check('detail lari tanpa data: tidak ada kotak intensitas', (await s.locator('[data-day-intensity]').count()) === 0)
await page.keyboard.press('Escape')

// tampilan terang + 360px
await page.evaluate(() => localStorage.setItem('rt40-theme', 'light'))
await page.reload()
await cal.waitFor()
await cal.scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/beranda-terang.png` })
await page.setViewportSize({ width: 360, height: 780 })
check('360px Beranda: tanpa overflow horizontal', await page.evaluate(() => document.documentElement.scrollWidth <= 360))
check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
