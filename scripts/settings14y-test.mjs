/**
 * Uji end-to-end Phase 14Y — Setelan lebih rapi (Pixel 7, data sintetis):
 * Status data paling atas (cadangan, persisten, cek data, terpakai), setelan sekali-pakai jadi baris lipat
 * dengan nilai di kanan, Hapus data dilipat di bawah, #settings/<id> membuka baris, versi satu baris.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/settings14y-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/settings14y')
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


const { context, page } = await open()
await page.goto(`${BASE}/`)
await page.waitForTimeout(800)
await seed(page)
await page.goto(`${BASE}/#settings`)
await page.reload()
const status = page.locator('[data-settings-status]')
await page.waitForFunction(() => document.querySelector('[data-settings-status]')?.getAttribute('data-settings-status') !== 'loading')
await page.waitForTimeout(500)
const h = await page.evaluate(() => document.documentElement.scrollHeight)
check('halaman Setelan ≤ 1500 px (dulu ±2900)', h <= 1500, `${h} px`)
check('tanpa label "Aplikasi" di judul', !(await page.locator('header, main').first().innerText()).includes('Aplikasi\n'))
const top = await page.evaluate(() => [...document.querySelectorAll('main section, main details, [data-settings-status]')].map((e) => e.getBoundingClientRect().top))
check('Status data adalah kartu pertama', (await status.boundingBox()).y <= Math.min(...top) + 1)
check('judul Status data: "2 perlu tindakan" (belum dicadangkan + persisten tidak aktif)', (await page.locator('[data-status-head]').innerText()) === '2 perlu tindakan', await page.locator('[data-status-head]').innerText())
check('baris cadangan: belum pernah dicadangkan', /Belum pernah dicadangkan/.test(await status.locator('[data-last-backup="never"]').innerText()))
check('Export & Import JSON terlihat tanpa membuka apa pun', (await status.getByRole('button', { name: 'Export JSON' }).isVisible()) && (await status.getByRole('button', { name: 'Import JSON' }).isVisible()))
check('baris persisten: tidak aktif + tombol Aktifkan', /tidak aktif/.test(await status.locator('[data-status-row="persist"]').innerText()) && (await status.locator('[data-persist-request]').isVisible()))
check('Cek kesehatan data & terpakai ada di Status data', (await status.locator('[data-data-health-toggle]').isVisible()) && /dari/.test(await status.locator('[data-storage-usage]').innerText()))
const opt = status.locator('[data-export-options]')
check('opsi landmark terlipat di "Opsi export"', !(await opt.evaluate((d) => d.open)) && /tanpa landmark/.test(await opt.locator('summary').innerText()) && !(await page.getByLabel(/Sertakan landmark/).isVisible()))
check('"Hapus semua data lokal" tidak terlihat sebelum lipatan Hapus data dibuka', !(await page.getByRole('button', { name: 'Hapus semua data lokal' }).isVisible()))
check('banner peringatan lama dilebur ke Status data', (await page.locator('[data-settings-attention]').count()) === 0)

const val = (id) => page.locator(`[data-setting-value="${id}"]`).innerText()
const vals = { profile: await val('profile'), lock: await val('lock'), tz: await val('tz'), theme: await val('theme'), ai: await val('ai'), coach: await val('coach') }
check('baris ringkas menampilkan nilai sekarang', vals.profile === 'Belum diisi' && vals.lock === 'Mati' && vals.tz === 'Otomatis · WIB' && vals.theme === 'Gelap' && vals.ai === 'Belum terpasang' && vals.coach === 'Mati', JSON.stringify(vals))
check('semua baris tertutup di awal', (await page.locator('[data-setting-fold]').evaluateAll((ds) => ds.filter((d) => d.open).length)) === 0)
check('kartu di dalam baris tanpa bingkai/judul ganda', (await page.locator('[data-setting-fold] section').count()) === 0)
await page.screenshot({ path: `${outDir}/01-setelan.png`, fullPage: true })

await page.locator('[data-setting-fold="profile"] summary').click()
await page.locator('[data-profile-name]').fill('Budi')
await page.locator('[data-body-birth]').fill('1990-06-10')
await page.locator('label:has([data-body-sex="L"])').click()
await page.locator('[data-profile-save]').click()
await page.locator('[data-profile-saved]').waitFor()
await page.waitForFunction(() => document.querySelector('[data-setting-value="profile"]')?.textContent === 'Budi · Laki-laki', null, { timeout: 5000 }).catch(() => {})
check('isi Profil → nilai baris jadi "Budi · Laki-laki"', (await val('profile')) === 'Budi · Laki-laki', await val('profile'))
await page.screenshot({ path: `${outDir}/02-profil.png`, fullPage: true })
await page.locator('[data-setting-fold="theme"] summary').click()
await page.locator('[data-theme-option="light"]').click()
await page.waitForTimeout(200)
check('pilih tema Terang → nilai baris "Terang"', (await val('theme')) === 'Terang')
await page.locator('[data-theme-option="dark"]').click()

await page.goto(`${BASE}/#settings/hapus`)
await page.locator('[data-clear-runs]').waitFor({ timeout: 5000 })
check('#settings/hapus membuka Hapus data: "Hapus riwayat lari saja (N)" + "Hapus semua data lokal"', /Hapus riwayat lari saja \(\d+\)/.test(await page.locator('[data-clear-runs]').innerText()) && (await page.getByRole('button', { name: 'Hapus semua data lokal' }).isVisible()))
await page.screenshot({ path: `${outDir}/03-hapus.png` })
await page.goto(`${BASE}/#settings/lock`)
await page.locator('[data-applock-enable]').waitFor({ timeout: 5000 })
check('#settings/lock membuka baris Kunci aplikasi', await page.locator('[data-setting-fold="lock"]').evaluate((d) => d.open))
check('versi satu baris di bawah', /^v\d+\.\d+\.\d+ · build /.test(await page.locator('[data-about-version]').innerText()) && /100% lokal/.test(await page.locator('[data-settings-about]').innerText()))

await page.goto(`${BASE}/#runs/history`)
await page.locator('[data-history-clear-link]').click()
await page.waitForFunction(() => location.hash === '#settings/hapus')
await page.locator('[data-clear-runs]').waitFor({ timeout: 5000 })
check('tautan dari Riwayat lari → Setelan › Hapus data (terbuka)', await page.locator('[data-setting-fold="hapus"]').evaluate((d) => d.open))

await context.close()
check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
