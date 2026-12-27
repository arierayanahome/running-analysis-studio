/**
 * Uji end-to-end "Gabung lari" (v0.10.48): 2 lari di hari yang sama digabung MANUAL jadi 1 sesi dari popup hari,
 * tiap bagian punya jenis sendiri, lalu "Pisahkan lagi" mengembalikan lari asli. Pixel 7, jam dipatok 20 Des 2026.
 * Data sintetis disuntik ke IndexedDB. Tanpa data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/merge-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/merge'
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
await page.clock.setFixedTime(new Date('2026-12-20T09:00:00+07:00'))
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
    /** lari sintetis: sec detik pada pace tetap, titik tiap 1 dtk (dibulatkan 0,1 seperti hasil import) */
    const run = (id, date, hhmm, sec, pace, h) => {
      const t = [0], d = [0], hr = [h], moving = [false]
      for (let k = 1; k <= sec; k++) {
        t.push(k)
        d.push(Math.round((k * 1000 / pace) * 10) / 10)
        hr.push(h)
        moving.push(true)
      }
      const startTime = Date.parse(`${date}T${hhmm}:00+07:00`)
      tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: `mg:${id}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime, date, distanceKm: Math.round(d.at(-1)) / 1000, movingSec: sec, elapsedSec: sec, elevationGainM: 0, avgHr: h, maxHr: h, importedAt: 1 })
      tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: `${id}.gpx`, startTime, t, d, moving, ele: null, hr, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
    // tempo 5 km 5:00/km, istirahat 10 mnt, interval 5 km 4:30/km
    run('mg-a', '2026-12-20', '06:00', 1500, 300, 150)
    run('mg-b', '2026-12-20', '06:35', 1350, 270, 165)
    // 2 lari dengan jeda > 3 jam: tidak ditawari
    run('mg-c', '2026-12-18', '06:00', 1800, 360, 140)
    run('mg-d', '2026-12-18', '17:00', 1800, 360, 140)
    tx.objectStore('trainingPlans').put({ id: 'mg-plan', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [], settings: { runDays: [1, 3, 5], longRunDay: 0, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
    tx.objectStore('planWorkouts').put({ id: 'mg-w', planId: 'mg-plan', date: '2026-12-20', week: '2026-12-14', phase: 'base', kind: 'easy', title: 'Easy run', distanceKm: 6, durationMin: null, paceSec: [420, 400], effort: 'Santai', description: '', key: false, strengthTemplateId: null, status: 'planned' })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
const counts = () => page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'activityStreams'], 'readonly')
    const out = {}
    const a = tx.objectStore('activities').getAll()
    const s = tx.objectStore('activityStreams').getAll()
    tx.oncomplete = () => {
      out.acts = a.result.length
      out.streams = s.result.length
      out.b = a.result.find((x) => x.id === 'mg-b')?.runType?.type ?? null
      db.close()
      res(out)
    }
  }
}))

await page.reload()
await page.locator('[data-home-readiness]').waitFor()
const cal = page.locator('[data-calendar="2026-12"]')

// 1) jeda > 3 jam: tidak ada tawaran
await cal.locator('[data-day="2026-12-18"]').click()
const s18 = page.locator('[data-day-sheet="2026-12-18"]')
await s18.waitFor()
check('2 lari dengan jeda > 3 jam: tidak ditawari gabung', (await s18.locator('[data-merge-offer]').count()) === 0)
await page.keyboard.press('Escape')
await s18.waitFor({ state: 'detached' })

// 2) hari dengan 2 lari jeda 10 mnt: tawaran, bukan otomatis
await cal.locator('[data-day="2026-12-20"]').click()
const sheet = page.locator('[data-day-sheet="2026-12-20"]')
await sheet.waitFor()
const offer = sheet.locator('[data-merge-offer]')
await offer.waitFor()
check('popup hari: tawaran gabung 2 lari, jeda 10 mnt', (await offer.getAttribute('data-merge-offer')) === '2' && /jeda 10 mnt/.test(await offer.innerText()), await offer.innerText())
check('belum digabung otomatis (2 lari tetap)', (await sheet.locator('[data-day-run]').count()) === 2 && (await counts()).acts === 4)

await sheet.locator('[data-merge-open]').click()
const form = sheet.locator('[data-merge-form]')
await form.waitFor()
await form.locator('[data-merge-type="1:tempo"]').click()
await form.locator('[data-merge-type="2:interval"]').click()
check('form: jeda tidak dihitung waktu bergerak', /tidak dihitung waktu bergerak/.test(await form.locator('[data-merge-gap]').innerText()))
check('ringkasan: 10 km, waktu bergerak 47:30 (tanpa jeda)', (await form.getAttribute('data-merge-preview')) === null && (await form.locator('[data-merge-preview]').getAttribute('data-merge-preview')) === '10|2850', await form.locator('[data-merge-preview]').innerText())
check('jenis sesi = bagian terberat (Interval), lebih berat dari jadwal Easy', (await form.locator('[data-merge-session]').getAttribute('data-merge-session')) === 'interval' && (await form.locator('[data-merge-plan]').getAttribute('data-merge-plan')) === 'harder', await form.locator('[data-merge-session]').innerText())
await form.screenshot({ path: `${outDir}/form-gabung.png` })
await form.locator('[data-merge-confirm]').click()

// 3) lari gabungan
await page.waitForURL(/#runs\/mg-a$/)
const parts = page.locator('[data-merged-parts]')
await parts.waitFor()
check('detail: sesi gabungan 2 bagian, Tempo lalu Interval', (await parts.getAttribute('data-merged-parts')) === '2' && (await parts.locator('[data-merged-part="1"]').getAttribute('data-merged-part-type')) === 'tempo' && (await parts.locator('[data-merged-part="2"]').getAttribute('data-merged-part-type')) === 'interval')
const title = await page.locator('[data-run-detail] h2').first().innerText()
check('nama: "Tempo + Interval pagi · 10 km"', title === 'Tempo + Interval pagi · 10 km', title)
const c1 = await counts()
check('database: 1 lari + 1 rekaman untuk hari itu (total 3/3)', c1.acts === 3 && c1.streams === 3, JSON.stringify(c1))
const summary = await page.locator('[data-run-summary]').innerText()
check('ringkasan detail: waktu bergerak 47:30, bukan 57:30', /47:30/.test(summary) && !/57:30/.test(summary), summary.replace(/\n/g, ' ').slice(0, 160))
await page.evaluate(() => document.querySelectorAll('[data-run-detail] details').forEach((d) => (d.open = true)))
const best = await page.locator('[data-best-efforts]').innerText()
check('segmen tercepat: 5 km 4:30/km (bagian interval), tanpa 10 km lintas jeda', /5 km/.test(best) && /4:30/.test(best) && !/10 km/.test(best), best.replace(/\n/g, ' '))
await parts.screenshot({ path: `${outDir}/sesi-gabungan.png` })

// 4) pisahkan lagi
await parts.locator('[data-unmerge]').click()
await parts.locator('[data-unmerge-confirm]').click()
await page.locator('[data-merged-parts]').waitFor({ state: 'detached' })
const c2 = await counts()
check('pisahkan lagi: 2 lari + 2 rekaman kembali, jenis bagian tersimpan', c2.acts === 4 && c2.streams === 4 && c2.b === 'interval', JSON.stringify(c2))
await page.goto(`${BASE}/#runs/mg-b`)
// tunggu halaman lari bagian 2 (bukan sisa tampilan lari sebelumnya)
await page.getByRole('heading', { name: 'Interval pagi · 5 km' }).waitFor()
await page.locator('[data-run-summary]').waitFor()
check('lari bagian 2 utuh lagi: waktu bergerak 22:30', /22:30/.test(await page.locator('[data-run-summary]').innerText()))

check('tanpa error halaman', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
