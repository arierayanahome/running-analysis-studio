/**
 * Uji end-to-end 15O — tren check-in pagi: kartu di Latihan › Jurnal & Lari › Progres, tab HRV/RHR/Tidur, rentang
 * 30/90/180 hari, kisaran normal, hari tidak biasa, tanda lari keras, analisa + keyakinan, keadaan kosong.
 * Pixel 7, data sintetis. Tanpa data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/checkin15o-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/checkin15o'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const errors = []
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => localStorage.setItem('rt40-progress-open', JSON.stringify(['checkin'])))
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-27T07:00:00+07:00'))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

// kosong
await page.goto(`${BASE}/#training/journal`)
const card = page.locator('[data-checkin-trend]')
await card.waitFor({ timeout: 20000 })
check('tanpa check-in: ajakan isi, tanpa grafik', (await card.locator('[data-trend-empty]').count()) === 1 && (await card.locator('svg').count()) === 0)

// 120 hari check-in sintetis: HRV turun 7 hari terakhir, RHR turun pelan, beberapa malam pendek; lari keras tiap Kamis
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['checkins', 'activities'], 'readwrite')
    const day = (i) => new Date(Date.UTC(2026, 11, 27 - i)).toISOString().slice(0, 10)
    for (let i = 0; i < 120; i++) {
      if (i % 9 === 5) continue // beberapa hari kosong
      const date = day(i)
      tx.objectStore('checkins').put({ id: `checkin-${date}`, date, sleepHours: i < 14 && i % 4 === 0 ? 5.5 : 7 + (i % 3) * 0.25, sleepQuality: 4, fatigue: 2, soreness: 1, pain: [], notes: '', rhr: (i < 30 ? 50 : i >= 60 ? 54 : 52) + (i % 2), hrv: i < 7 ? 38 : 50 + (i % 3) - 1, zeppFatigue: null, zeppFitness: null, createdAt: 1, updatedAt: 1 })
    }
    for (let i = 1; i < 120; i++) {
      const date = day(i)
      if (new Date(`${date}T00:00:00Z`).getUTCDay() !== 4) continue
      tx.objectStore('activities').put({ id: `h${i}`, source: 'strava', dedupeKey: `h${i}`, name: 'Interval', sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: 8, movingSec: 2400, elapsedSec: 2500, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 1, runType: { type: 'interval', confirmedAt: 1 } })
    }
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()
await card.locator('[data-trend-chart="hrv"]').waitFor({ timeout: 20000 })
const lines = async () => (await card.locator('[data-trend-lines]').innerText()).replace(/\s+/g, ' ')
check('HRV: angka rata-rata 7 hari 38 + kisaran normal', (await card.locator('[data-trend-now]').innerText()).trim() === '38' && (await card.locator('[data-trend-band]').count()) === 1)
check('HRV di bawah kisaran → kalimat peringatan + saran easy', /di bawah kisaran biasanya/.test(await lines()) && /diganti easy/.test(await lines()), await lines())
check('titik hari tidak biasa tampil', (await card.locator('[data-trend-unusual]').count()) >= 1)
check('tanda lari keras di grafik', (await card.locator('[data-trend-hard]').count()) >= 8, String(await card.locator('[data-trend-hard]').count()))
check('keyakinan tampil', ['high', 'medium'].includes(await page.locator('[data-trend-conf]').first().getAttribute('data-trend-conf')))
check('kerutinan isi: x dari 30 hari', /\d+ dari 30 hari terakhir terisi/.test(await card.locator('[data-trend-filled]').innerText()))
await card.screenshot({ path: `${outDir}/hrv.png` })

await card.locator('[data-trend-tab="rhr"]').click()
await card.locator('[data-trend-chart="rhr"]').waitFor()
check('RHR: turun dibanding 2 bulan lalu', /RHR sebulan terakhir turun \d bpm dibanding 2 bulan lalu/.test(await lines()), await lines())
await card.locator('[data-trend-span="180"]').click()
await page.waitForTimeout(300)
check('rentang 180 hari', /180 hari/.test(await card.locator('[data-trend-chart="rhr"]').getAttribute('aria-label')))
await card.screenshot({ path: `${outDir}/rhr-180.png` })

await card.locator('[data-trend-tab="sleep"]').click()
await card.locator('[data-trend-chart="sleep"]').waitFor()
check('Tidur: jam:menit + malam < 6 jam', /\d:\d\d/.test(await card.locator('[data-trend-now]').innerText()) && /malam di bawah 6 jam/.test(await lines()), await lines())

// Lari › Progres
await page.goto(`${BASE}/#runs/progress/checkin`)
await page.reload()
await page.locator('[data-checkin-trend] [data-trend-chart]').waitFor({ timeout: 20000 })
check('kartu juga di Lari › Progres (Fisiologi & beban)', true)
await page.screenshot({ path: `${outDir}/progres.png` })

check('tanpa error halaman', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`)
process.exit(results.every(Boolean) ? 0 : 1)
