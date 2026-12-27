/**
 * Uji end-to-end Paket S — Beranda lebih ringkas (Pixel 7, data sintetis):
 * Kondisi lari jadi satu baris di kartu Volume lari, Zona HR tanpa HR maks jadi satu baris + tombol,
 * Keluarga jadi baris ringkas dengan tombol garis, pengingat widget Progres Lari dilepas dari Beranda,
 * migrasi tata letak (Volume disembunyikan + Kondisi lari tampil → Volume tampil).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/beranda14s-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/beranda14s')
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


const setSettings = (page, kv) =>
  page.evaluate(
    (kv) =>
      new Promise((res) => {
        const r = indexedDB.open('running-analysis-studio')
        r.onsuccess = () => {
          const db = r.result
          const tx = db.transaction(['settings'], 'readwrite')
          for (const [key, value] of Object.entries(kv)) tx.objectStore('settings').put({ id: key, key, value })
          tx.oncomplete = () => {
            db.close()
            res()
          }
        }
      }),
    kv,
  )

let { context, page } = await open()
await page.goto(`${BASE}/`)
await page.waitForTimeout(800)
await seed(page)
// tata letak lama: Volume disembunyikan, Kondisi lari tampil · widget pernah dikirim lama sebelum lari terakhir
await setSettings(page, {
  homeLayout: { order: ['tiles', 'calendar', 'family', 'challenge', 'volume', 'zones', 'weekly', 'fitness', 'month'], hidden: ['volume', 'month'] },
  widgetSent: { at: Date.parse('2026-10-01T07:00:00+07:00') },
})
await page.reload()
await page.locator('[data-home-card="volume"]').waitFor()
await page.waitForTimeout(600)

// 1) Volume lari + baris Kondisi lari
const order = await page.evaluate(() => [...document.querySelectorAll('[data-home-card]')].map((e) => e.getAttribute('data-home-card')))
check('migrasi: Volume tampil (Kondisi lari dulu tampil), kartu Kondisi lari hilang', order.includes('volume') && !order.includes('fitness'), order.join(','))
const vol = page.locator('[data-home-card="volume"]')
const strip = vol.locator('[data-home-fitness]')
check('baris kondisi: 4 angka di dalam Volume lari', (await strip.count()) === 1 && (await strip.locator('[data-fitness-cell]').count()) === 4 && /km/.test(await strip.innerText()), (await strip.innerText()).replace(/\n/g, ' | '))
check('tautan "Detail kondisi" → Lari › Progres', (await strip.locator('[data-fitness-detail]').getAttribute('href')) === '#runs/progress')
await vol.scrollIntoViewIfNeeded()
await vol.screenshot({ path: `${outDir}/01-volume.png` })
const hW = (await vol.boundingBox()).height
await vol.locator('[data-volume-tab="month"]').click()
await page.waitForTimeout(150)
const hM = (await vol.boundingBox()).height
check('baris kondisi juga di tab Bulanan; tinggi kartu tetap', (await strip.count()) === 1 && Math.abs(hW - hM) < 2, `${Math.round(hW)} / ${Math.round(hM)}`)
await vol.locator('[data-volume-tab="week"]').click()

// 2) Zona HR tanpa HR maks: satu baris + tombol
const z = page.locator('[data-home-card="zones"]')
check('Zona HR kosong: satu baris tanpa tab', (await z.locator('[data-home-zones="none"]').count()) === 1 && (await z.locator('[data-zones-tabs]').count()) === 0 && /Zona HR/.test(await z.innerText()) && /—/.test(await z.innerText()))
check('tombol "Isi HR maks" → Fisiologi', (await z.locator('[data-zones-setup]').getAttribute('href')) === '#runs/progress/physio' && /Isi HR maks/.test(await z.locator('[data-zones-setup]').innerText()))
const zh = (await z.boundingBox()).height
check('Zona HR kosong ringkas (< 90 px)', zh < 90, `${Math.round(zh)} px`)
await z.screenshot({ path: `${outDir}/02-zona.png` })

// 3) Keluarga: baris ringkas, tombol garis
const f = page.locator('[data-home-card="family"]')
const pill = f.locator('[data-family-pill]')
check('Keluarga: baris ringkas + tombol "Kirim"', (await f.locator('[data-family-row]').count()) === 1 && /Kirim/.test(await pill.innerText()) && /tanpa GPS/.test(await f.innerText()))
const bg = await pill.evaluate((e) => getComputedStyle(e).backgroundColor)
check('tombol Kirim bukan tombol kuning penuh', bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent', bg)
check('tautan Kelola tetap ada', (await f.locator('[data-family-manage]').getAttribute('href')) === '#dashboard/family')
const fh = (await f.boundingBox()).height
check('Keluarga ringkas (< 90 px)', fh < 90, `${Math.round(fh)} px`)
await f.screenshot({ path: `${outDir}/03-keluarga.png` })
await pill.click()
await page.locator('[data-family-name]').waitFor()
check('tap Kirim → isian nama panggilan tetap muncul', (await page.locator('[data-family-name]').count()) === 1)

// 4) Pengingat widget Progres Lari dilepas
check('tanpa pengingat widget di Beranda walau ada lari baru', (await page.locator('[data-widget-nudge]').count()) === 0)
const H = await page.evaluate(() => document.documentElement.scrollHeight)
console.log(`  tinggi Beranda: ${H} px`)
await page.screenshot({ path: `${outDir}/04-beranda.png`, fullPage: true })
await context.close()

// 5) 360 px
;({ context, page } = await open(360))
await page.goto(`${BASE}/`)
await page.waitForTimeout(800)
await seed(page)
await page.reload()
await page.locator('[data-home-card="volume"]').waitFor()
await page.waitForTimeout(500)
check('360 px: tanpa geser samping', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
await context.close()

check('tidak ada error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
