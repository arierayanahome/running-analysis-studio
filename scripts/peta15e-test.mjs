/**
 * Uji end-to-end 15E — bulatan peta latihan bisa diketuk (Pixel 7, data sintetis):
 * tanda "2" / "!" (kemungkinan dobel), popup hari di atas peta (Lari › Progres, ☰ › Peta latihan, Jadwal),
 * hapus lari → bulatan diperbarui; hapus lari terakhir → popup menutup sendiri.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/peta15e-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/peta15e')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

// ---------- data sintetis (tanpa data pribadi)
const at = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+07:00`)
const runs = [
  // [id, date, jam, km, detik, nama]
  ['z1', '2026-12-11', '06:03', 5.02, 1800, 'Easy run Zepp'],
  ['s1', '2026-12-11', '06:05', 4.96, 1800, 'Morning Run'], // tumpang tindih → kemungkinan dobel
  ['p1', '2026-12-12', '06:00', 5, 1800, 'Lari pagi'],
  ['p2', '2026-12-12', '17:00', 3, 1200, 'Lari sore'], // pagi & sore → 2 lari, bukan dobel
  ['a1', '2026-12-09', '06:00', 6, 2400, 'Easy'],
  ['a2', '2026-12-14', '06:00', 10, 3900, 'Long run'],
  ['a3', '2026-12-16', '06:00', 5, 1900, 'Easy'],
]
const workouts = [
  ['w-a', '2026-12-20', 'long', 12],
  ['w-b', '2026-12-22', 'easy', 6],
].map(([id, date, kind, km]) => ({ id, planId: 'pp', date, week: date >= '2026-12-21' ? '2026-12-21' : '2026-12-14', phase: 'base', kind, title: kind, distanceKm: km, durationMin: null, paceSec: null, effort: 'Santai', description: '', key: kind === 'long', strengthTemplateId: null, status: 'planned' }))
const seed = (page) =>
  page.evaluate(
    ({ runs, workouts, starts }) =>
      new Promise((res) => {
        const r = indexedDB.open('running-analysis-studio')
        r.onsuccess = () => {
          const db = r.result
          const tx = db.transaction(['activities', 'trainingPlans', 'planWorkouts'], 'readwrite')
          runs.forEach(([id, date, , km, sec, name], i) => tx.objectStore('activities').put({ id, source: 'strava', dedupeKey: `e:${id}`, name, sport: 'run', sportRaw: 'Run', startTime: starts[i], date, distanceKm: km, movingSec: sec, elapsedSec: sec, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 1, checkedAt: 1 }))
          tx.objectStore('trainingPlans').put({ id: 'pp', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'r1', name: 'BTN 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }], settings: { runDays: [1, 3, 5, 6], longRunDay: 0, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: ['2026-12-14'], holds: [] })
          workouts.forEach((w) => tx.objectStore('planWorkouts').put(w))
          tx.oncomplete = () => {
            db.close()
            res()
          }
        }
      }),
    { runs, workouts, starts: runs.map(([, d, t]) => at(d, t)) },
  )

const browser = await chromium.launch()
const errors = []
const context = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 2, timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/#runs`)
await page.waitForTimeout(800)
await seed(page)
await page.goto(`${BASE}/#runs/progress/peta`)
await page.reload()
const tm = page.locator('[data-training-map]')
await tm.locator('[data-map-grid]').waitFor({ timeout: 15000 })
const cell = (root, date) => root.locator(`[data-map-day="${date}"]`).first()
const daySheet = (date) => page.locator(`[data-day-sheet="${date}"]`)

// ---------- A) tanda di peta
check('hari 2 lari tumpang tindih: tanda "!" (kemungkinan dobel)', (await cell(tm, '2026-12-11').locator('[data-map-badge="dupe"]').count()) === 1)
check('hari pagi & sore: tanda "2", bukan "!"', (await cell(tm, '2026-12-12').locator('[data-map-badge="2"]').count()) === 1 && (await cell(tm, '2026-12-12').locator('[data-map-badge="dupe"]').count()) === 0)
check('hari 1 lari: tanpa tanda', (await cell(tm, '2026-12-09').locator('[data-map-badge]').count()) === 0)
await tm.locator('[data-map-legend-info]').click()
check('legenda menjelaskan "2 lari" & "mungkin dobel"', /2 lari/.test(await tm.locator('[data-map-legend]').innerText()) && /mungkin dobel/.test(await tm.locator('[data-map-legend]').innerText()))
check('bulatan lari = tombol; titik hari kosong bukan tombol', (await cell(tm, '2026-12-09').evaluate((e) => e.tagName)) === 'BUTTON' && (await cell(tm, '2026-12-10').evaluate((e) => e.tagName)) === 'SPAN')
check('petunjuk "Ketuk bulatan" tampil', (await tm.locator('[data-map-tap-hint]').count()) === 1)
await tm.screenshot({ path: `${outDir}/peta.png` })

// ---------- B) popup hari "kemungkinan dobel"
await cell(tm, '2026-12-11').click()
await daySheet('2026-12-11').waitFor({ timeout: 5000 })
const warn = await daySheet('2026-12-11').locator('[data-day-dupe]').innerText().catch(() => '')
check('popup hari terbuka di atas peta + peringatan dobel', /Kemungkinan dobel/.test(warn), warn)
check('peringatan menyebut jam kedua lari (06.03–06.33 dan 06.05–06.35)', /06\.03–06\.33 dan 06\.05–06\.35/.test(warn), warn)
check('tiap lari menampilkan jam mulai–selesai (ditandai)', (await daySheet('2026-12-11').locator('[data-day-run-time="dupe"]').count()) === 2)
check('URL tetap di peta (popup, bukan pindah halaman)', page.url().endsWith('#runs/progress/peta'), page.url())
await page.screenshot({ path: `${outDir}/popup-dobel.png` })

// ---------- C) hapus satu → popup tetap, bulatan mengecil
await daySheet('2026-12-11').locator('[data-day-run="s1"] [data-day-run-delete]').click()
await daySheet('2026-12-11').locator('[data-day-run="s1"] [data-day-run-delete-confirm]').click()
await page.waitForTimeout(800)
check('hapus 1 dari 2: popup tetap terbuka, 1 lari tersisa, peringatan hilang', (await daySheet('2026-12-11').locator('[data-day-run]').count()) === 1 && (await daySheet('2026-12-11').locator('[data-day-dupe]').count()) === 0)
check('peta langsung diperbarui: ±5 km, tanda hilang', (await cell(tm, '2026-12-11').getAttribute('data-km')) === '5' && (await cell(tm, '2026-12-11').locator('[data-map-badge]').count()) === 0, await cell(tm, '2026-12-11').getAttribute('data-km'))
check('catatan "Lari dihapus" muncul di peta', (await page.locator('[data-map-deleted]').count()) === 1)

// ---------- D) hapus lari terakhir → popup menutup sendiri
await daySheet('2026-12-11').locator('[data-day-run="z1"] [data-day-run-delete]').click()
await daySheet('2026-12-11').locator('[data-day-run="z1"] [data-day-run-delete-confirm]').click()
await page.waitForTimeout(900)
check('hapus lari terakhir: popup menutup, kembali ke peta', (await daySheet('2026-12-11').count()) === 0 && page.url().endsWith('#runs/progress/peta'))
check('hari itu kini titik kosong', (await cell(tm, '2026-12-11').getAttribute('data-kind')) === 'empty')
await page.screenshot({ path: `${outDir}/setelah-hapus.png` })

// ---------- E) pagi & sore: tanpa peringatan; tutup = balik ke peta
await cell(tm, '2026-12-12').click()
await daySheet('2026-12-12').waitFor()
check('2 lari tidak tumpang tindih: tanpa peringatan, jam tetap tampil', (await daySheet('2026-12-12').locator('[data-day-dupe]').count()) === 0 && (await daySheet('2026-12-12').locator('[data-day-run-time="ok"]').count()) === 2)
await page.keyboard.press('Escape')
await page.waitForTimeout(400)
check('tutup popup → peta masih di tempat', (await daySheet('2026-12-12').count()) === 0 && (await tm.locator('[data-map-grid]').isVisible()))
await tm.locator('[data-map-mode="next"]').click()
await cell(tm, '2026-12-20').click()
await daySheet('2026-12-20').waitFor()
check('bulatan rencana → popup hari menampilkan rencana', (await daySheet('2026-12-20').locator('[data-day-item="plan"]').count()) === 1)
await page.keyboard.press('Escape')

// ---------- F) ☰ › Peta latihan: popup hari bertumpuk
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-header-menu]').first().click()
await page.locator('[data-header-menu-peta]').click()
const ps = page.locator('[data-peta-sheet]')
await ps.locator('[data-map-grid]').waitFor({ timeout: 10000 })
await cell(ps, '2026-12-12').click()
await daySheet('2026-12-12').waitFor()
check('☰ Peta latihan: popup hari muncul di atas sheet peta', (await daySheet('2026-12-12').isVisible()) && (await ps.locator('[data-map-grid]').count()) === 1)
await page.screenshot({ path: `${outDir}/menu-bertumpuk.png` })
await page.keyboard.press('Escape')
await page.waitForTimeout(400)
check('Escape menutup popup hari saja; sheet peta tetap', (await daySheet('2026-12-12').count()) === 0 && (await ps.locator('[data-map-grid]').isVisible()))
await page.keyboard.press('Escape')

// ---------- G) Jadwal: bulatan = hari, angka km (›) = minggu
await page.goto(`${BASE}/#training/plan`)
const card = page.locator('[data-next-race-map="r1"]')
await card.waitFor({ timeout: 15000 })
await cell(card, '2026-12-14').click()
await daySheet('2026-12-14').waitFor({ timeout: 5000 })
check('Jadwal: ketuk bulatan → popup hari (bukan pindah minggu)', (await daySheet('2026-12-14').locator('[data-day-run]').count()) === 1)
await page.keyboard.press('Escape')
await page.waitForTimeout(400)
const label0 = await page.locator('[data-week-label]').innerText()
await card.locator('[data-map-week-open="8"]').click()
await page.waitForTimeout(500)
const label1 = await page.locator('[data-week-label]').innerText()
check('Jadwal: ketuk angka km (›) → buka minggu itu', label1 !== label0 && /21 Des/.test(label1), `${label0} → ${label1}`)
await card.screenshot({ path: `${outDir}/jadwal.png` })

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lolos`)
process.exit(ok === results.length ? 0 : 1)
