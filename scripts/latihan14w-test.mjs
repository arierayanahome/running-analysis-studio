/**
 * Uji end-to-end Phase 14W — halaman Latihan lebih rapi (Pixel 7, data sintetis):
 * 4 tab (Jadwal · Strength · Jurnal · Alat) tanpa terpotong, tab Alat (Teknik lari & Metronom, tautan lama tetap jalan),
 * Strength (Mulai latihan di atas, pencegahan ringkas, Library kategori dilipat), Jurnal (Check-in pagi vs Catatan per lari,
 * lari belum dicatat ditawarkan), Metronom (setelan terlipat dengan ringkasan).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/latihan14w-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/latihan14w')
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

// 1) Tab
await page.goto(`${BASE}/#training/strength`)
await page.reload()
await page.locator('[data-library]').waitFor()
await page.waitForTimeout(400)
const tabs = await page.locator('[role="tablist"][aria-label="Bagian latihan"] [role="tab"]').evaluateAll((els) => els.map((e) => ({ t: e.textContent.trim(), clip: e.scrollWidth > e.clientWidth + 1 })))
check('4 tab: Jadwal · Strength · Jurnal · Alat, tidak terpotong', tabs.map((t) => t.t).join(',') === 'Jadwal,Strength,Jurnal,Alat' && tabs.every((t) => !t.clip), JSON.stringify(tabs))

// 2) Strength
const y = async (sel) => (await page.locator(sel).first().boundingBox()).y
const [yWeek, yStart, yPrev, yLib] = [await y('[data-strength-week]'), await y('[data-start-card]'), await y('[data-prevention]'), await y('[data-library]')]
check('urutan: minggu ini → Mulai latihan → pencegahan → Library', yWeek < yStart && yStart < yPrev && yPrev < yLib, [yWeek, yStart, yPrev, yLib].map(Math.round).join(' < '))
check('Mulai latihan di layar pertama', yStart < 500, `y=${Math.round(yStart)}`)
const prevH = await page.locator('[data-prevention] [data-template]').first().evaluate((e) => e.getBoundingClientRect().height)
check('kartu pencegahan ringkas (≤ 72 px), tetap ada gambar', prevH <= 72 && (await page.locator('[data-prevention] [data-template] svg').count()) === 4, `${Math.round(prevH)} px`)
check('Library: kategori bergambar dilipat, cari & filter tetap terlihat', (await page.locator('[data-lib-category]').count()) === 0 && (await page.locator('[data-library-search]').isVisible()) && (await page.locator('[data-lib-browse]').isVisible()))
await page.locator('[data-lib-browse]').click()
check('"Telusuri per kategori" → 6 kategori', (await page.locator('[data-lib-category]').count()) === 6)
await page.reload()
await page.locator('[data-library]').waitFor()
await page.waitForTimeout(400)
const hStr = await page.evaluate(() => document.documentElement.scrollHeight)
check('halaman Strength lebih pendek (< 1250 px; sebelumnya 1620)', hStr < 1250, `${hStr} px`)
await page.screenshot({ path: `${outDir}/01-strength.png`, fullPage: true })

// 3) Jurnal
await page.getByRole('tab', { name: 'Jurnal' }).click()
await page.locator('[data-checkin-today]').waitFor()
await page.waitForTimeout(400)
check('Check-in pagi: judul & tombol "Isi hari ini"', /Check-in pagi/i.test(await page.locator('[data-checkin-history]').locator('xpath=ancestor::section').innerText()) && (await page.locator('[data-checkin-today]').innerText()) === 'Isi hari ini')
check('tidak ada tombol "Catat" di atas (satu pintu per isian)', (await page.getByRole('button', { name: 'Catat', exact: true }).count()) === 0)
const todo = page.locator('[data-journal-todo]')
check('lari terbaru yang belum dicatat ditawarkan (hari ini, 5 km)', (await todo.count()) === 1 && /5 km/.test(await todo.innerText()) && /belum dicatat/.test(await todo.innerText()), await todo.innerText().catch(() => ''))
await page.screenshot({ path: `${outDir}/02-jurnal.png`, fullPage: true })
await page.locator('[data-journal-todo-fill]').click()
const dlg = page.getByRole('dialog')
await dlg.waitFor()
check('"Isi" membuka catatan untuk lari itu', /5 km/.test(await dlg.innerText()))
await page.keyboard.press('Escape')

// 4) Alat
await page.getByRole('tab', { name: 'Alat' }).click()
await page.locator('[data-tools-hub]').waitFor()
check('Alat: #training/tools, 2 alat (Teknik lari, Metronom)', (await page.evaluate(() => location.hash)) === '#training/tools' && (await page.locator('[data-tool]').count()) === 2 && /Teknik lari/.test(await page.locator('[data-tool="form"]').innerText()) && /170 langkah\/menit/.test(await page.locator('[data-tool="metronome"]').innerText()))
await page.screenshot({ path: `${outDir}/03-alat.png` })
await page.locator('[data-tool="form"]').click()
await page.locator('[data-tool-back]').waitFor()
check('Teknik lari: tab Alat tetap aktif + "← Alat / Teknik lari"', (await page.getByRole('tab', { name: 'Alat' }).getAttribute('aria-selected')) === 'true' && /Teknik lari/.test(await page.locator('[data-tool-back]').innerText()))
await page.locator('[data-tool-back] a').click()
await page.locator('[data-tools-hub]').waitFor()
check('← Alat kembali ke daftar', true)

// 5) Metronom (tautan lama)
await page.goto(`${BASE}/#training/metronome`)
await page.locator('[data-metro-fold]').first().waitFor()
await page.waitForTimeout(300)
const mf = await page.locator('[data-metro-fold]').evaluateAll((els) => els.map((e) => ({ open: e.open, hint: e.querySelector('summary').innerText.replace(/\n/g, ' ') })))
check('tautan lama #training/metronome tetap jalan, tab Alat aktif', (await page.getByRole('tab', { name: 'Alat' }).getAttribute('aria-selected')) === 'true')
check('Suara & Saat lari terlipat, ringkasan di judul', mf.length === 2 && mf.every((f) => !f.open) && /Klik · aksen mati · 80%/.test(mf[0].hint) && /berhenti mati · bersama musik/.test(mf[1].hint), JSON.stringify(mf))
const hMet = await page.evaluate(() => document.documentElement.scrollHeight)
check('halaman Metronom lebih pendek (< 900 px; sebelumnya 1141)', hMet < 900, `${hMet} px`)
await page.screenshot({ path: `${outDir}/04-metronom.png`, fullPage: true })

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
