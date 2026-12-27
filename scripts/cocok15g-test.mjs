/**
 * Uji end-to-end 15G — pencocokan rencana lintas hari (±1 hari) & isi jenis lari sekaligus (Pixel 7, data sintetis).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/cocok15g-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/cocok15g')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

// ---------- data sintetis; hari ini Sabtu 19 Des 2026
const at = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+07:00`)
const runs = [
  // [id, tanggal, km, jenis | null]
  ['wed', '2026-12-16', 5.2, null], // Rabu tanpa rencana → dipakai untuk easy Selasa
  ['thu', '2026-12-17', 6, 'interval'],
  ['u2', '2026-12-10', 4, null],
  ['u3', '2026-12-08', 8, null],
  ['old', '2026-08-01', 5, null], // > 12 minggu → hanya di "Semua"
]
const workouts = [
  ['w-tue', '2026-12-15', 'easy', 5],
  ['w-thu', '2026-12-17', 'quality', 6],
  ['w-sun', '2026-12-20', 'long', 12],
  ['w-race', '2027-01-17', 'race', 5],
].map(([id, date, kind, km]) => ({ id, planId: 'pp', date, week: date, phase: 'base', kind, title: kind === 'easy' ? 'Easy run' : kind === 'long' ? 'Long run' : kind === 'quality' ? 'Interval' : 'BTN 5K', distanceKm: km, durationMin: null, paceSec: null, effort: 'Santai', description: '', key: false, strengthTemplateId: null, status: 'planned' }))
const seed = (page) =>
  page.evaluate(
    ({ runs, workouts, starts }) =>
      new Promise((res) => {
        const r = indexedDB.open('running-analysis-studio')
        r.onsuccess = () => {
          const db = r.result
          const tx = db.transaction(['activities', 'trainingPlans', 'planWorkouts'], 'readwrite')
          runs.forEach(([id, date, km, type], i) =>
            tx.objectStore('activities').put({ id, source: 'strava', dedupeKey: `g:${id}`, name: `Lari ${id}`, sport: 'run', sportRaw: 'Run', startTime: starts[i], date, distanceKm: km, movingSec: km * 370, elapsedSec: km * 380, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 1, checkedAt: 1, ...(type ? { runType: { type, confirmedAt: 1 } } : {}) }),
          )
          tx.objectStore('trainingPlans').put({ id: 'pp', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'r1', name: 'BTN 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }], settings: { runDays: [1, 3, 6], longRunDay: 0, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
          workouts.forEach((w) => tx.objectStore('planWorkouts').put(w))
          tx.oncomplete = () => {
            db.close()
            res()
          }
        }
      }),
    { runs, workouts, starts: runs.map(([, d]) => at(d, '06:00')) },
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

// ---------- A. Jadwal
await page.goto(`${BASE}/#training/plan`)
await page.reload()
const row = page.locator('[data-compact-row="w-tue"]')
await row.waitFor({ timeout: 15000 })
check('Selasa: lari Rabu dicocokkan → Selesai', (await row.getAttribute('data-status')) === 'done', await row.getAttribute('data-status'))
check('baris Selasa menyebut "dijalani Rabu"', (await row.innerText()).includes('dijalani Rabu'), (await row.innerText()).replace(/\s+/g, ' '))
await page.screenshot({ path: `${outDir}/1-jadwal.png` })
await row.click()
const det = page.locator('[role="dialog"] li[data-workout="easy"]')
await det.waitFor()
const mt = det.locator('[data-match="moved"]')
check('detail: "dipindah ke Rabu, 16 Des"', (await mt.count()) === 1 && (await mt.innerText()).includes('dipindah ke Rabu'), await mt.innerText().catch(() => ''))
await page.screenshot({ path: `${outDir}/2-detail.png` })
await det.locator('[data-match-undo]').click()
await page.waitForTimeout(500)
check('Batalkan pencocokan → kembali terlewat', (await det.getAttribute('data-status')) === 'missed', await det.getAttribute('data-status'))
check('catatan "Tidak dicocokkan otomatis" + Cocokkan lagi', (await det.locator('[data-match-off]').count()) === 1)
const stored = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => { const g = r.result.transaction('planWorkouts').objectStore('planWorkouts').get('w-tue'); g.onsuccess = () => { res(g.result?.noAutoMatch ?? null); r.result.close() } } }))
check('pilihan tersimpan di sesi (noAutoMatch)', stored === true)
await page.screenshot({ path: `${outDir}/3-batal.png` })
await det.locator('[data-match-redo]').click()
await page.waitForTimeout(500)
check('Cocokkan lagi → Selesai lagi', (await det.getAttribute('data-status')) === 'done')
await page.keyboard.press('Escape')

// ---------- A2. Peta + popup hari
await page.goto(`${BASE}/#runs/progress/peta`)
const tm = page.locator('[data-training-map]')
await tm.locator('[data-map-grid]').waitFor({ timeout: 15000 })
await tm.locator('[data-map-mode="next"]').click()
await page.waitForTimeout(300)
const cell = (date) => tm.locator(`[data-map-day="${date}"]`).first()
check('peta Menuju lomba: Selasa bukan garis putus-putus', (await cell('2026-12-15').getAttribute('data-kind')) !== 'missed', await cell('2026-12-15').getAttribute('data-kind'))
check('tidak ada "terlewat" minggu ini', (await tm.locator('[data-map-week-sub="missed"]').count()) === 0)
await cell('2026-12-16').click()
const moveIn = page.locator('[data-day-sheet="2026-12-16"] [data-day-item="moved-in"]')
await moveIn.waitFor({ timeout: 5000 }).catch(() => {})
check('popup Rabu: "Lari ini dipakai untuk rencana Sel, 15 Des"', (await moveIn.count()) === 1 && (await moveIn.innerText()).includes('Sel, 15 Des'), await moveIn.innerText().catch(() => ''))
await page.screenshot({ path: `${outDir}/4-popup-rabu.png` })
await page.locator('[data-day-prev]').last().click()
await page.waitForTimeout(300)
const out = page.locator('[data-day-sheet="2026-12-15"] [data-day-item="moved"]')
check('popup Selasa: rencana Selesai · dijalani Rab', (await out.count()) === 1 && (await out.innerText()).includes('Dijalani Rab'), await out.innerText().catch(() => '(tidak ada)'))
check('popup Selasa: tidak ada item terlewat', (await page.locator('[data-day-sheet="2026-12-15"] [data-day-item="missed"]').count()) === 0)
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// ---------- B. Isi jenis sekaligus
await tm.locator('[data-map-mode="recent"]').click()
const link = tm.locator('[data-untyped-open]')
check('tautan "3 lari belum diketahui jenisnya" (12 minggu)', (await link.getAttribute('data-untyped-open').catch(() => null)) === '3', await link.innerText().catch(() => '(tidak ada)'))
check('bulatan Rabu abu-abu sebelum diisi', (await cell('2026-12-16').locator('[data-map-cat]').getAttribute('data-map-cat')) === 'unknown')
await page.screenshot({ path: `${outDir}/5-peta-tautan.png` })
await link.click()
const sh = page.locator('[data-untyped-sheet]')
await sh.waitFor()
check('daftar: 3 baris, terbaru di atas', (await sh.locator('[data-untyped-row]').count()) === 3 && (await sh.locator('[data-untyped-row]').first().getAttribute('data-untyped-row')) === 'wed')
check('rentang Semua (4)', (await sh.locator('[data-untyped-range="all"]').innerText()).includes('(4)'))
await sh.locator('[data-untyped-row="wed"] [data-untyped-pick="easy"]').click()
await page.waitForTimeout(400)
check('pilih Easy → tersimpan, baris tetap ada', (await sh.locator('[data-untyped-row="wed"]').getAttribute('data-untyped-type')) === 'easy' && (await sh.locator('[data-untyped-row]').count()) === 3)
check('judul berkurang jadi 2', (await page.locator('[role="dialog"]').filter({ has: sh }).innerText()).includes('Lari tanpa jenis · 2'))
await sh.locator('[data-untyped-row="u2"] [data-untyped-more]').click()
await sh.locator('[data-untyped-row="u2"] [data-untyped-pick="recovery"]').click()
await page.waitForTimeout(400)
check('Lainnya… → Recovery tersimpan', (await sh.locator('[data-untyped-row="u2"]').getAttribute('data-untyped-type')) === 'recovery')
await sh.locator('[data-untyped-row="u3"] [data-untyped-pick="long"]').click()
await page.waitForTimeout(400)
await page.screenshot({ path: `${outDir}/6-daftar.png` })
await sh.locator('[data-untyped-range="all"]').click()
check('Semua: lari lama ikut tampil', (await sh.locator('[data-untyped-row="old"]').count()) === 1)
await page.keyboard.press('Escape')
await page.waitForTimeout(400)
check('peta: Rabu jadi hijau (easy)', (await cell('2026-12-16').locator('[data-map-cat]').getAttribute('data-map-cat')) === 'easy')
check('peta: 8 Des jadi kuning (long)', (await cell('2026-12-08').locator('[data-map-cat]').getAttribute('data-map-cat')) === 'other')
const l2 = tm.locator('[data-untyped-open]')
check('tautan sisa 1 (semua waktu)', (await l2.getAttribute('data-untyped-open').catch(() => null)) === '1' && (await l2.innerText()).includes('semua waktu'), await l2.innerText().catch(() => ''))
await page.screenshot({ path: `${outDir}/7-peta-setelah.png` })

// ---------- B2. Lari › Riwayat
await page.goto(`${BASE}/#runs/history`)
await page.waitForTimeout(800)
check('Lari › Riwayat juga punya tautan', (await page.locator('[data-untyped-open]').count()) === 1)

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
