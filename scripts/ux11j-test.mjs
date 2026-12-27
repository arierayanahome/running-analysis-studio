/**
 * Uji end-to-end Phase 11J: zona waktu aplikasi. HP yang melaporkan UTC (seperti sebagian iPhone) tetap
 * mencatat lari pagi 05:00 WIB di tanggal yang benar, kartu Latihan hari ini terisi, setelan Zona waktu
 * bisa diganti dan tanggal lari lama dihitung ulang. Program & GPX sintetis (fixture digeser tanggalnya).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ux11j-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** popup "Cek lari baru" (14N) muncul untuk GPX baru — lewati agar tidak menutupi langkah tes ini */
const skipRunChecks = async (page) => {
  for (let i = 0; i < 10; i++) {
    const skip = page.locator('[data-check-skip]')
    if (!(await skip.waitFor({ timeout: 1500 }).then(() => true, () => false))) return
    const id = await page.locator('[data-run-check]').getAttribute('data-run-check')
    await skip.click()
    await page.locator(`[data-run-check="${id}"]`).waitFor({ state: 'detached' })
  }
}


const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/ux11j'
mkdirSync(outDir, { recursive: true })
const gpx = `${outDir}/pagi-wib.gpx`
// 19 Des 22:00Z = Minggu 20 Des 05:00 WIB
writeFileSync(gpx, readFileSync(fileURLToPath(new URL('../tests/fixtures/gpx/zepp-easy-run.gpx', import.meta.url)), 'utf8').replaceAll('2026-12-10T', '2026-12-19T'))
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const seed = (page, extra) =>
  page.evaluate((extra) => new Promise((res) => {
    const r = indexedDB.open('running-analysis-studio')
    r.onsuccess = () => {
      const db = r.result
      const tx = db.transaction(['settings', 'trainingPlans', 'planWorkouts', 'activities'], 'readwrite')
      tx.objectStore('settings').put({ id: 'homeLayout', key: 'homeLayout', value: { order: ['today', 'calendar'], hidden: [] } })
      tx.objectStore('trainingPlans').put({ id: 'tz-plan', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [], settings: { runDays: [0, 3], longRunDay: 0, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 15, longestKm: 8, runsPerWeek: 2, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
      tx.objectStore('planWorkouts').put({ id: 'tz-w1', planId: 'tz-plan', date: '2026-12-20', week: '2026-12-14', phase: 'base', kind: 'easy', title: 'Easy run', distanceKm: 5, durationMin: null, paceSec: [400, 440], effort: 'Santai', description: '', key: false, strengthTemplateId: null, status: 'planned' })
      if (extra) tx.objectStore('activities').put(extra)
      tx.oncomplete = () => { db.close(); res() }
    }
  }), extra)
const activityDates = (page) =>
  page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('running-analysis-studio')
    r.onsuccess = () => {
      const q = r.result.transaction('activities').objectStore('activities').getAll()
      q.onsuccess = () => { r.result.close(); res(q.result.map((a) => a.date).sort()) }
    }
  }))
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ').trim()

const browser = await chromium.launch()
const errors = []
const open = async (timezoneId) => {
  const context = await browser.newContext({ ...devices['iPhone 13'], timezoneId })
  await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
  const page = await context.newPage()
  await page.clock.install({ time: new Date('2026-12-20T09:00:00+07:00') })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
  await page.goto(`${BASE}/`)
  await page.locator('[data-home-readiness]').waitFor()
  return { context, page }
}

// 1. HP melaporkan UTC (kasus iPhone): impor lari 05:00 WIB
{
  const { context, page } = await open('UTC')
  await seed(page)
  await page.reload()
  await page.locator('[data-today-card]').waitFor()
  await page.goto(`${BASE}/#runs`)
  await page.getByTestId('activity-input').setInputFiles(gpx)
  await page.getByText(/1 lari baru ditambahkan/).waitFor({ timeout: 15000 })
  await skipRunChecks(page)
  check('HP UTC: lari 05:00 WIB tersimpan tanggal 20 Des (bukan 19)', JSON.stringify(await activityDates(page)) === '["2026-12-20"]', JSON.stringify(await activityDates(page)))
  await page.goto(`${BASE}/#dashboard`)
  const card = page.locator('[data-today-card]')
  await card.waitFor()
  const blk = card.locator('[data-today-actual]')
  await page.waitForTimeout(500)
  check('HP UTC: kartu Latihan hari ini terisi (jarak, durasi, pace)', (await blk.getAttribute('data-today-actual')) === 'plan' && /Easy run · 5 km/.test(await txt(blk)) && /7:00 pace/.test(await txt(blk)), await txt(blk))
  await card.locator('xpath=ancestor::section[1]').screenshot({ path: `${outDir}/today-utc.png` })

  await page.goto(`${BASE}/#settings`)
  const tz = page.locator('[data-tz-picker]')
  await page.goto(`${BASE}/#settings/tz`) // 14Y: buka baris Zona waktu
  await tz.waitFor()
  await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
  check('Setelan: Zona waktu Otomatis, dipakai WIB, HP melapor UTC + peringatan', (await page.locator('[data-tz-option="auto"]').getAttribute('aria-checked')) === 'true' && (await page.locator('[data-tz-used]').getAttribute('data-tz-used')) === 'wib' && (await page.locator('[data-tz-device]').getAttribute('data-tz-device')) === 'UTC' && (await page.locator('[data-tz-warning]').count()) === 1)
  await tz.locator('xpath=ancestor::section[1]').screenshot({ path: `${outDir}/settings-tz.png` })

  await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
  await page.locator('[data-tz-option="device"]').click()
  await page.waitForFunction(() => document.querySelector('[data-tz-used]')?.getAttribute('data-tz-used') === 'device')
  await page.waitForTimeout(400)
  check('Ikuti HP (UTC): tanggal lari dihitung ulang → 19 Des', JSON.stringify(await activityDates(page)) === '["2026-12-19"]', JSON.stringify(await activityDates(page)))
  await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
  await page.locator('[data-tz-option="wit"]').click()
  await page.waitForTimeout(400)
  check('WIT: kembali 20 Des, jam tampil sesuai WIT', JSON.stringify(await activityDates(page)) === '["2026-12-20"]' && /11\.0\d/.test(await txt(page.locator('[data-tz-used]'))), await txt(page.locator('[data-tz-used]')))
  await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
  await page.locator('[data-tz-option="auto"]').click()
  await page.reload()
  await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
  await page.locator('[data-tz-picker]').waitFor()
  await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
  check('pilihan tersimpan setelah muat ulang', (await page.locator('[data-tz-option="auto"]').getAttribute('aria-checked')) === 'true')
  await context.close()
}

// 2. Data lama yang terlanjur salah tanggal (diimpor versi sebelumnya) dibetulkan saat app dibuka
{
  const { context, page } = await open('UTC')
  await seed(page, { id: 'old-run', source: 'gpx', dedupeKey: 'gpx:old', name: 'Lari pagi', sport: 'run', sportRaw: 'running', startTime: Date.parse('2026-12-19T23:03:52Z'), date: '2026-12-19', distanceKm: 6.08, movingSec: 3617, elapsedSec: 3700, elevationGainM: null, avgHr: 143, maxHr: 160, importedAt: 1 })
  await page.reload()
  await page.locator('[data-today-card]').waitFor()
  await page.waitForTimeout(800)
  check('data lama: tanggal 19 → 20 Des saat app dibuka', JSON.stringify(await activityDates(page)) === '["2026-12-20"]', JSON.stringify(await activityDates(page)))
  const blk = page.locator('[data-today-actual]')
  check('data lama: kartu Latihan hari ini terisi 6,08 km', /6,08 km/.test(await txt(blk)), await txt(blk))
  await context.close()
}

// 3. HP WIB normal: tanpa peringatan, tidak ada yang berubah
{
  const { context, page } = await open('Asia/Jakarta')
  await page.goto(`${BASE}/#settings`)
  await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
  await page.locator('[data-tz-picker]').waitFor()
  check('HP WIB: dipakai WIB, tanpa peringatan', (await page.locator('[data-tz-used]').getAttribute('data-tz-used')) === 'wib' && (await page.locator('[data-tz-warning]').count()) === 0)
  await context.close()
}

check('tanpa error halaman', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} ${ok === results.length ? 'lulus' : 'GAGAL'}`)
process.exit(ok === results.length ? 0 : 1)
