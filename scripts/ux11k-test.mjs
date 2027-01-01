/**
 * Uji end-to-end Phase 11K: bar cadence Latihan hari ini berskala 100–200 + label (cadence 130-an tidak kosong),
 * pembanding "bulan lalu" di Progres lari dibekukan (impor lari bulan ini tidak mengubahnya; lari lama mengubahnya),
 * umur minimal profil 7 tahun. Data sintetis dari tests/fixtures (tanggal/cadence/HR digeser).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ux11k-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { openProgress } from './lib/menu.mjs'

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
const outDir = process.argv[2] ?? 'test-results/ux11k'
mkdirSync(outDir, { recursive: true })
const fx = (n) => readFileSync(resolve(`tests/fixtures/gpx/${n}.gpx`), 'utf8')
const write = (name, text) => {
  const p = `${outDir}/${name}.gpx`
  writeFileSync(p, text)
  return p
}
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ').trim()
const errors = []
const browser = await chromium.launch()
const newPage = async (device, time) => {
  const context = await browser.newContext({ ...devices[device], timezoneId: 'Asia/Jakarta' })
  await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date(time))
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
  return { context, page }
}
const importFiles = async (page, files) => {
  await page.goto(`${BASE}/#runs`)
  await page.getByTestId('activity-input').setInputFiles(files)
  await page.locator('[data-import-report]').waitFor()
  await skipRunChecks(page)
}
const baseline = (page) =>
  page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('running-analysis-studio')
    r.onsuccess = () => {
      const q = r.result.transaction('settings').objectStore('settings').get('progressBaseline')
      q.onsuccess = () => { r.result.close(); res(q.result?.value ?? null) }
    }
  }))

// A. Cadence 132 spm (lari santai) — bar terisi sepertiga + label skala
{
  const { context, page } = await newPage('iPhone 13', '2026-12-20T09:00:00+07:00')
  await page.goto(`${BASE}/`)
  await page.locator('[data-home-readiness]').waitFor()
  await page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('running-analysis-studio')
    r.onsuccess = () => {
      const db = r.result
      const tx = db.transaction(['settings', 'trainingPlans', 'planWorkouts'], 'readwrite')
      tx.objectStore('settings').put({ id: 'homeLayout', key: 'homeLayout', value: { order: ['today'], hidden: [] } })
      tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
      tx.objectStore('trainingPlans').put({ id: 'k-plan', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [], settings: { runDays: [0, 3], longRunDay: 0, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 15, longestKm: 8, runsPerWeek: 2, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
      tx.objectStore('planWorkouts').put({ id: 'k-w1', planId: 'k-plan', date: '2026-12-20', week: '2026-12-14', phase: 'base', kind: 'easy', title: 'Easy run', distanceKm: 5, durationMin: null, paceSec: [400, 440], effort: 'Santai', description: '', key: false, strengthTemplateId: null, status: 'planned' })
      tx.oncomplete = () => { db.close(); res() }
    }
  }))
  await page.reload()
  await page.locator('[data-today-card]').waitFor()
  const empty = page.locator('[data-today-actual="empty"] [data-bar="cad"]')
  check('sebelum lari: label skala cadence 120/140/160/180 tetap ada', (await txt(empty.locator('[data-cad-ticks]'))) === '120 140 160 180', await txt(empty))
  await importFiles(page, write('easy-132', fx('zepp-easy-run').replaceAll('2026-12-10T', '2026-12-19T').replaceAll('<gpxtpx:cad>86', '<gpxtpx:cad>66')))
  await page.goto(`${BASE}/#dashboard`)
  const bar = page.locator('[data-today-actual="plan"] [data-bar="cad"]')
  await bar.waitFor()
  const fill = await bar.locator('[data-cad-fill]').evaluate((e) => parseFloat(e.style.width))
  const max = await bar.locator('[data-cad-max]').evaluate((e) => parseFloat(e.style.left))
  check('cadence 132 spm: bar terisi ±32% (dulu kosong karena skala mulai 140)', /avg 132/.test(await txt(bar)) && Math.abs(fill - 32) <= 1, `${await txt(bar)} · fill ${fill}%`)
  check('penanda maks sesuai skala yang sama', max >= fill && max <= 100, `max ${max}%`)
  const peak = await bar.locator('[data-cad-peak]').evaluate((e) => parseFloat(e.style.width))
  check('cadence: bagian redup sampai tertinggi, bagian terang sampai rata-rata', peak === max && fill <= peak, `${fill}% / ${peak}%`)
  const tickX = await bar.locator('[data-cad-ticks] span').evaluateAll((els) => els.map((e) => parseFloat(e.style.left)))
  check('label skala di 20/40/60/80% (sejajar label zona HR)', JSON.stringify(tickX) === '[20,40,60,80]', JSON.stringify(tickX))
  await page.locator('[data-today-card]').locator('xpath=ancestor::section[1]').screenshot({ path: `${outDir}/cadence-132.png` })

  // C. Umur minimal 7 tahun (anak 9 tahun)
  await page.goto(`${BASE}/#settings`)
  await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
  const body = page.locator('[data-body-form]')
  await body.waitFor()
  await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
  await body.locator('[data-body-birth]').fill('2017-05-01')
  await body.locator('label:has([data-body-sex="P"])').click()
  await page.locator('[data-profile-save]').click()
  await page.locator('[data-profile-msg]').waitFor()
  check('profil anak 9 tahun bisa disimpan', (await page.locator('[data-profile-msg]').getAttribute('data-profile-msg')) === 'ok', await page.locator('[data-profile-msg]').innerText())
  await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
  await body.locator('[data-body-birth]').fill('2020-01-01')
  await page.locator('[data-profile-save]').click()
  await page.waitForTimeout(200)
  check('umur 6 tahun ditolak (rentang 7–100)', /7–100/.test(await page.locator('[data-profile-msg]').innerText()), await page.locator('[data-profile-msg]').innerText())
  await context.close()
}

// B. Pembanding bulan lalu dibekukan
{
  const { context, page } = await newPage('Pixel 7', '2026-12-19T07:00:00+07:00')
  await page.goto(`${BASE}/#dashboard`)
  await importFiles(page, [resolve('tests/fixtures/strava/monthly-6m.csv'), resolve('tests/fixtures/gpx/zepp-easy-run.gpx'), resolve('tests/fixtures/gpx/zepp-fartlek.gpx')])
  await page.goto(`${BASE}/#dashboard`)
  await openProgress(page)
  await page.waitForFunction(() => true)
  await page.waitForTimeout(800)
  const b1 = await baseline(page)
  check('pembanding Nov tersimpan', b1?.ym === '2026-11' && typeof b1.sig === 'string', JSON.stringify(b1))
  // lari Des dengan HR jauh lebih tinggi (mengubah estimasi HR maks) — bulan lalu tidak boleh ikut berubah
  const hot = fx('zepp-fartlek').replaceAll('2026-12-11T', '2026-12-17T').replace(/<gpxtpx:hr>(\d+)/g, (_, v) => `<gpxtpx:hr>${Number(v) + 22}`)
  await importFiles(page, write('des-hot', hot))
  await page.goto(`${BASE}/#dashboard`)
  await openProgress(page)
  await page.waitForTimeout(800)
  const b2 = await baseline(page)
  check('impor lari bulan ini: angka bulan lalu tetap sama', JSON.stringify(b2) === JSON.stringify(b1), JSON.stringify(b2?.v))
  // lari November yang baru diimpor (data bulan lalu berubah) → pembanding dihitung ulang
  await importFiles(page, write('nov-run', fx('zepp-easy-run').replaceAll('2026-12-10T', '2026-11-24T')))
  await page.goto(`${BASE}/#dashboard`)
  await openProgress(page)
  await page.waitForTimeout(800)
  const b3 = await baseline(page)
  check('impor lari bulan lalu: pembanding dihitung ulang', b3?.ym === '2026-11' && b3.sig !== b1.sig, `${b1?.sig} → ${b3?.sig}`)
  await context.close()
}

check('tanpa error halaman', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} ${ok === results.length ? 'lulus' : 'GAGAL'}`)
process.exit(ok === results.length ? 0 : 1)
