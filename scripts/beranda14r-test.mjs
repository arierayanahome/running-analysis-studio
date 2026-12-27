/**
 * Uji end-to-end Paket R — Beranda baru (Pixel 7, data sintetis):
 * kartu Hari ini paling atas (+ "Besok" & saran masa pemulihan), satu kartu Status lomba sesuai fase,
 * header tanpa baris "Besok", Atur Beranda tanpa kartu Hari ini/lomba, tampilan Ringkas.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/beranda14r-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/beranda14r')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

// ---------- data sintetis (tanpa data pribadi)
const DAY = 86400000
const iso = (ms) => new Date(ms).toISOString().slice(0, 10)
const add = (d, n) => iso(Date.parse(`${d}T00:00:00Z`) + n * DAY)
const monday = (d) => add(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7))
const runs = [] // [date, km]
for (let w = 0; w < 12; w++) {
  const mon = add('2026-09-28', 7 * w)
  if (w === 3) continue // minggu kosong (sakit)
  runs.push([add(mon, 1), 5], [add(mon, 3), 6.4])
  if (w !== 10 && add(mon, 6) <= '2026-12-19') runs.push([add(mon, 6), 10 + w]) // long run Minggu
}
runs.push(['2026-12-13', 10.1]) // lomba 10K (Minggu, mengganti long run minggu ke-11)
runs.push(['2026-12-16', 3], ['2026-12-16', 4]) // lari ganda → 7 km
runs.push(['2026-12-19', 5]) // hari ini
runs.push(['2026-09-20', 21]) // di luar 12 minggu
const inWin = runs.filter(([d]) => d >= '2026-09-28' && d <= '2026-12-19')
const recentDays = new Set(inWin.map(([d]) => d)).size
const recentKm = Math.round(inWin.reduce((s, [, k]) => s + k, 0))

const browser = await chromium.launch()
const errors = []
const open = async (width) => {
  const context = await browser.newContext({ ...devices['Pixel 7'], ...(width ? { viewport: { width, height: 800 } } : {}), deviceScaleFactor: 2, timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
  await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00')) // Sabtu
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
  return { context, page }
}
const workouts = [
  ['w-a', '2026-12-17', 'easy', 6],
  ['w-b', '2026-12-20', 'long', 14],
  ['w-c', '2026-12-22', 'easy', 6],
  ['w-d', '2026-12-23', 'strength', null],
  ['w-e', '2026-12-24', 'quality', 8],
  ['w-f', '2026-12-26', 'easy', 6, 'skipped'],
  ['w-g', '2026-12-27', 'long', 15],
  ['w-h', '2027-01-17', 'race', 5],
].map(([id, date, kind, km, status]) => ({ id, planId: 'pp', date, week: monday(date), phase: 'base', kind, title: kind, distanceKm: km, durationMin: kind === 'strength' ? 20 : null, paceSec: null, effort: 'Santai', description: '', key: kind === 'long', strengthTemplateId: kind === 'strength' ? 'core' : null, status: status ?? 'planned' }))
const seed = (page) =>
  page.evaluate(
    ({ runs, workouts }) =>
      new Promise((res) => {
        const r = indexedDB.open('running-analysis-studio')
        r.onsuccess = () => {
          const db = r.result
          const tx = db.transaction(['activities', 'trainingPlans', 'planWorkouts'], 'readwrite')
          runs.forEach(([date, km], i) => tx.objectStore('activities').put({ id: `pt-${i}`, source: 'strava', dedupeKey: `pt:${i}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`) + i * 1000, date, distanceKm: km, movingSec: Math.round(km * 400), elapsedSec: Math.round(km * 410), elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 1, checkedAt: 1 }))
          tx.objectStore('trainingPlans').put({ id: 'pp', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'r0', name: 'Lomba Desember 10K', date: '2026-12-13', distanceKm: 10, targetSec: 3600, goal: 'pb' }, { id: 'r1', name: 'BTN 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }], settings: { runDays: [1, 3, 5, 6], longRunDay: 0, strengthPerWeek: 2, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: ['2026-12-14'], holds: [] })
          workouts.forEach((w) => tx.objectStore('planWorkouts').put(w))
          tx.oncomplete = () => {
            db.close()
            res()
          }
        }
      }),
    { runs, workouts },
  )
const cell = (page, date) => page.locator(`[data-map-day="${date}"]`).first()
const kind = (page, date) => cell(page, date).getAttribute('data-kind')


const setView = (page, v) =>
  page.evaluate(
    (v) =>
      new Promise((res) => {
        const r = indexedDB.open('running-analysis-studio')
        r.onsuccess = () => {
          const db = r.result
          const tx = db.transaction(['settings'], 'readwrite')
          sessionStorage.setItem('rt40-home-view', v)
          tx.oncomplete = () => {
            db.close()
            res()
          }
        }
      }),
    v,
  )

let { context, page } = await open()
await page.goto(`${BASE}/`)
await page.waitForTimeout(800)
await seed(page)
await page.reload()
await page.locator('[data-home-top="today"] [data-today-card]').waitFor()
await page.locator('[data-race-status]').waitFor()

// 1) Urutan layar pertama
const order = await page.evaluate(() => [...document.querySelectorAll('[data-home-top], [data-home-card]')].map((e) => e.getAttribute('data-home-top') ?? e.getAttribute('data-home-card')))
check('urutan: Hari ini → Status lomba → kartu lain', order[0] === 'today' && order[1] === 'race' && order[2] === 'tiles', order.join(','))
const tb = await page.locator('[data-home-top="today"]').boundingBox()
check('kartu Hari ini di layar pertama', tb.y < 300, `y=${Math.round(tb.y)}`)
check('layout lama: tidak ada kartu race/today yang bisa diatur', (await page.locator('[data-home-card="race"], [data-home-card="today"]').count()) === 0)

// 2) Header: total lari, tanpa "Besok" ganda
check('header: total lari, tanpa baris rencana', (await page.locator('[data-home-next]').count()) === 0 && /hari lari/.test(await page.locator('[data-home-totals]').innerText()))

// 3) Hari ini: "Besok" + saran pemulihan (tidak bertentangan dengan kartu pemulihan)
const next = await page.locator('[data-today-after] [data-today-next]').innerText()
check('baris "Besok, 20 Des 2026: long 14 km"', /^Besok, 20 Des 2026: long 14 km/.test(next), next)
const sug = page.locator('[data-today-after] [data-adjust-suggestion="easy"]')
check('saran masa pemulihan untuk besok: easy 8,5 km (H+7)', (await sug.count()) === 1 && /Pemulihan Lomba Desember 10K \(H\+7 dari ±7 hari\)/.test(await sug.innerText()) && /Easy run · 8,5 km/.test(await sug.innerText()))
check('tombol "Tetap long" + "Pakai saran"', /Tetap long/.test(await sug.locator('[data-adjust-keep]').innerText()) && (await sug.locator('[data-adjust-apply]').count()) === 1)
await page.screenshot({ path: `${outDir}/01-beranda.png` })

// 4) Status lomba: satu kartu, 3 bagian
const st = page.locator('[data-race-status]')
check('Status lomba: fase pemulihan, 3 bagian (pemulihan, hasil, lomba berikutnya)', (await st.getAttribute('data-race-status')) === 'recovery' && (await st.getAttribute('data-race-status-parts')) === '3')
check('bagian lama hanya di dalam Status lomba (tidak dobel)', (await page.locator('[data-home-recovery]').count()) === 1 && (await st.locator('[data-home-recovery]').count()) === 1 && (await st.locator('[data-home-race-done]').count()) === 1 && (await page.locator('[data-home-race]').count()) === 1 && (await st.locator('[data-home-race]').count()) === 1)
const parts = await st.evaluate((e) => [...e.querySelector('[data-race-status]')?.children ?? e.children].map((c) => (c.hasAttribute('data-home-recovery') ? 'rec' : c.hasAttribute('data-home-race-done') ? 'done' : c.hasAttribute('data-home-race') ? 'next' : '?')))
check('urutan: pemulihan → hasil lomba → BTN 5K', parts.join(',') === 'rec,done,next', parts.join(','))

// 5) Pakai saran → baris Besok ikut, bisa dibatalkan
await sug.locator('[data-adjust-apply]').click()
await page.locator('[data-today-after] [data-adjust-decision="applied"]').waitFor()
const next2 = await page.locator('[data-today-after] [data-today-next]').innerText()
check('Pakai saran → Besok jadi easy 8,5 km + tombol batal', /8,5 km/.test(next2) && !/long 14 km/.test(next2), next2)
await page.locator('[data-today-after] [data-adjust-undo]').click()
await page.locator('[data-today-after] [data-adjust-suggestion="easy"]').waitFor()
check('Kembali ke rencana → saran tampil lagi', /long 14 km/.test(await page.locator('[data-today-after] [data-today-next]').innerText()))

// 6) Atur Beranda: tanpa Latihan hari ini & Lomba berikutnya
await page.goto(`${BASE}/#dashboard/layout`)
await page.waitForTimeout(800)
const list = await page.locator('main').innerText()
check('Atur Beranda: tanpa "Latihan hari ini" & "Lomba berikutnya"', !/Latihan hari ini|Lomba berikutnya/.test(list) && /Prediksi waktu lomba/.test(list))

// 7) Ringkas: Hari ini tetap paling atas; lomba berikutnya di deretan chip (tidak dobel)
await setView(page, 'compact')
await page.goto(`${BASE}/`)
await page.reload()
await page.locator('[data-home-view="compact"]').waitFor()
const order2 = await page.evaluate(() => [...document.querySelectorAll('[data-home-top], [data-home-view]')].map((e) => e.getAttribute('data-home-top') ?? `view:${e.getAttribute('data-home-view')}`))
check('Ringkas: Hari ini → Status lomba → isi Ringkas', order2.join(',') === 'today,race,view:compact', order2.join(','))
check('15I Ringkas: Status lomba hanya saat pemulihan/taper, tanpa kartu lomba berikutnya & chip', ['recovery', 'taper'].includes(await page.locator('[data-race-status]').getAttribute('data-race-status')) && (await page.locator('[data-race-status] [data-home-race]').count()) === 0 && (await page.locator('[data-ringkas-chip]').count()) === 0, await page.locator('[data-race-status]').getAttribute('data-race-status'))
// kartu Hari ini memuat datanya sendiri: tunggu sampai tampil sebelum menghitung (dulu kadang terhitung 0)
await page.locator('[data-today-card]').first().waitFor()
check('Ringkas: kartu Hari ini tidak dobel', (await page.locator('[data-today-card]').count()) === 1)
await page.screenshot({ path: `${outDir}/02-ringkas.png` })
await context.close()

// 8) 360 px tanpa geser samping
;({ context, page } = await open(360))
await page.goto(`${BASE}/`)
await page.waitForTimeout(800)
await seed(page)
await page.reload()
await page.locator('[data-today-card]').waitFor()
await page.waitForTimeout(500)
check('360 px: tanpa geser samping', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
await context.close()

check('tidak ada error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
