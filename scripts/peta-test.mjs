/**
 * Uji end-to-end Paket P — Peta latihan (Pixel 7, data sintetis):
 * Jadwal (menuju lomba berikutnya, rencana = bulatan garis), Lari › Progres › Peta latihan (3 mode),
 * kartu "Perjalanan ke lomba" di halaman lomba yang sudah lewat, gambar share 4:5.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/peta-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/peta')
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

// ---------- A) Jadwal
let { context, page } = await open()
await page.goto(`${BASE}/#training/plan`)
await page.waitForTimeout(800)
await seed(page)
await page.reload()
const card = page.locator('[data-next-race-map="r1"]')
await card.waitFor({ timeout: 15000 })
check('Jadwal: kartu "Menuju BTN 5K" + H-29', /Menuju BTN 5K/i.test(await page.locator('section', { has: card }).innerText()) && /H-29/.test(await page.locator('section', { has: card }).innerText()))
check('Jadwal: minggu 8 dari 12 (12 minggu berakhir di minggu lomba)', (await card.locator('[data-map-title]').innerText()) === 'Minggu 8 dari 12' && (await card.locator('[data-map-grid]').getAttribute('data-map-grid')) === '12')
check('hari ini (5 km) bulatan penuh + cincin', (await kind(page, '2026-12-19')) === 'run' && (await cell(page, '2026-12-19').locator('.ring-volt').count()) === 1)
check('besok long run 14 km = bulatan garis berangka', (await kind(page, '2026-12-20')) === 'plan' && (await cell(page, '2026-12-20').innerText()).trim() === '14')
check('strength & sesi dilewati tidak jadi bulatan', (await kind(page, '2026-12-23')) === 'empty' && (await kind(page, '2026-12-26')) === 'empty')
check('hari yang sudah lewat memakai lari tercatat (6,4 km), bukan rencana 6 km', (await kind(page, '2026-12-17')) === 'run' && (await cell(page, '2026-12-17').getAttribute('data-km')) === '6.4')
check('lari ganda dijumlah (3 + 4 = 7 km)', (await cell(page, '2026-12-16').getAttribute('data-km')) === '7')
check('hari lomba = bulatan garis oranye + api (15F)', (await kind(page, '2027-01-17')) === 'race' && (await cell(page, '2027-01-17').locator('[data-map-race="future"]').count()) === 1)
const wk8 = await card.locator('[data-map-week-km="7"]').innerText()
check('kolom kanan minggu ini: sudah / total (23/37)', wk8 === '23/37', wk8)
check('minggu ke depan: km rencana (29)', (await card.locator('[data-map-week-km="8"]').innerText()) === '29', await card.locator('[data-map-week-km="8"]').innerText())
await card.screenshot({ path: `${outDir}/jadwal.png` })
await card.locator('[data-map-week-open="8"]').click() // 15E: bulatan = hari, angka km kanan = minggu
await page.waitForTimeout(500)
check('minggu depan tanpa rencana: "—" (bukan 0 km)', (await card.locator('[data-map-week-km="9"]').innerText()) === '—')
check('ketuk angka km minggu 9 → kartu minggu pindah ke 21 Des', /21 Des 2026/.test(await page.locator('[data-week-label]').innerText()), await page.locator('[data-week-label]').innerText())

// ---------- B) Lari › Progres › Peta latihan
await page.goto(`${BASE}/#runs/progress`)
await page.locator('[data-progress-menu]').waitFor()
check('Progres: ubin "Peta latihan" di Volume & kebiasaan', (await page.locator('[data-progress-group="Volume & kebiasaan"] [data-progress-tile="peta"]').count()) === 1)
await page.locator('[data-progress-tile="peta"]').click()
const tm = page.locator('[data-training-map]')
await tm.locator('[data-map-grid]').waitFor()
check('12 minggu terakhir: judul dari data', (await tm.locator('[data-map-title]').innerText()) === `12 minggu, ${recentDays} hari lari`, `${await tm.locator('[data-map-title]').innerText()} (harap ${recentDays})`)
check('rentang & total km', (await tm.locator('[data-map-sub]').innerText()) === `28 Sep 2026 – 20 Des 2026 · ${recentKm} km`, await tm.locator('[data-map-sub]').innerText())
check('lari di luar 12 minggu tidak masuk (20 Sep)', (await page.locator('[data-map-day="2026-09-20"]').count()) === 0)
const empties = await tm.locator('[data-map-week="3"] [data-kind]').evaluateAll((els) => els.map((e) => e.getAttribute('data-kind') + ':' + e.textContent))
check('minggu tanpa lari: 7 titik, tanpa angka "0 km" di bulatan', empties.every((x) => x === 'empty:') && (await tm.locator('[data-map-week-km="3"]').innerText()) === '0 km', empties.join(','))
check('angka di bulatan hanya untuk lari ≥ 10 km', (await cell(page, '2026-09-29').innerText()).trim() === '' && (await cell(page, '2026-10-04').innerText()).trim() === '10')
const stats = await tm.locator('[data-map-stat]').allInnerTexts()
check('3 angka: total, minggu terberat, lari terjauh', stats.length === 3 && stats[0].startsWith(`${recentKm} km`) && /terberat \(ke-\d+\)/.test(stats[1]) && /^19 km/.test(stats[2]), stats.map((s) => s.replace(/\n/g, ' ')).join(' | '))
await page.screenshot({ path: `${outDir}/progres-terakhir.png`, fullPage: true })
await tm.locator('[data-map-mode="next"]').click()
check('mode Menuju lomba: BTN 5K + rencana', (await tm.locator('[data-map-title]').innerText()) === 'Menuju BTN 5K' && /rencana 4 lagi/.test(await tm.locator('[data-map-sub]').innerText()), await tm.locator('[data-map-sub]').innerText())
await tm.locator('[data-map-mode="race"]').click()
await tm.locator('[data-map-race-pick]').waitFor()
check('mode Per lomba: lomba lewat terpilih, berakhir di hari lomba', (await kind(page, '2026-12-13')) === 'race' && (await cell(page, '2026-12-13').locator('[data-map-race="done"]').count()) === 1 && (await page.locator('[data-map-day="2026-12-16"]').count()) === 0)
check('Per lomba: minggu terakhir = minggu lomba', (await tm.locator('[data-map-week="11"] [data-map-day]').first().getAttribute('data-map-day')) === '2026-12-07')
await page.screenshot({ path: `${outDir}/progres-lomba.png`, fullPage: true })

// share
await tm.locator('[data-map-share-open]').click()
const sheet = page.locator('[data-map-share]')
await sheet.waitFor()
const dims = await sheet.locator('[data-map-canvas]').evaluate((c) => [c.width, c.height])
check('gambar share 1080×1350 (4:5)', dims[0] === 1080 && dims[1] === 1350, dims.join('×'))
const px = () => sheet.locator('[data-map-canvas]').evaluate((c) => c.toDataURL().length)
const before = await px()
check('judul otomatis bisa diubah', (await sheet.locator('[data-map-title-input]').inputValue()) === (await tm.locator('[data-map-title]').innerText()))
await sheet.locator('[data-map-title-input]').fill('Jalan ke 10K')
await page.waitForTimeout(200)
check('ubah judul → gambar digambar ulang', (await px()) !== before)
check('pilihan tampilkan nama lomba', /Lomba Desember 10K/.test(await sheet.innerText()) && (await sheet.locator('[data-map-show-race]').isChecked()))
check('teks privasi: tanpa nama, rute, GPS, HR', /tanpa nama, rute, GPS, HR/.test(await sheet.innerText()))
await page.screenshot({ path: `${outDir}/share.png` })
await sheet.locator('[data-map-canvas]').evaluate((c) => c.toDataURL()).then(async (url) => {
  const p2 = await context.newPage()
  await p2.setContent(`<img src="${url}" style="width:540px">`)
  await p2.locator('img').screenshot({ path: `${outDir}/share-gambar.png` })
  await p2.close()
})
await page.keyboard.press('Escape')

// ---------- C) halaman lomba yang sudah lewat
await page.goto(`${BASE}/#training/plan/race/r0`)
const j = page.locator('[data-race-journey]')
await j.waitFor({ timeout: 15000 })
check('Hasil lomba: kartu Perjalanan ke lomba', /PERJALANAN KE LOMBA/.test(await j.innerText()) && (await j.locator('[data-map-grid]').getAttribute('data-map-grid')) === '12')
check('Perjalanan: 3 angka + tombol Bagikan gambar', (await j.locator('[data-map-stat]').count()) === 3 && (await j.locator('[data-map-share-open]').count()) === 1)
await j.scrollIntoViewIfNeeded()
await j.screenshot({ path: `${outDir}/perjalanan.png` })
await context.close()

// ---------- D) layar sempit 360 px
;({ context, page } = await open(360))
await page.goto(`${BASE}/#runs`)
await page.waitForTimeout(800)
await seed(page)
await page.goto(`${BASE}/#runs/progress/peta`)
await page.reload()
await page.locator('[data-training-map] [data-map-grid]').waitFor()
const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
check('360 px: tidak ada geser samping', ov <= 0, `${ov}px`)
await page.screenshot({ path: `${outDir}/360.png`, fullPage: true })
await context.close()

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lolos`)
process.exit(ok === results.length ? 0 : 1)
