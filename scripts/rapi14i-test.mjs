/**
 * Uji end-to-end Paket I (audit rumus & sinkron data) — Pixel 7, data sintetis (fixture repo, tanpa data pribadi).
 * 1) Angka km sama di semua halaman & ikut berubah setelah lari dihapus (Beranda, Volume, Progres, Riwayat, Rapor).
 * 2) Progres & Riwayat: bulan berjalan dibanding bulan lalu s.d. tanggal yang sama; km 1 desimal.
 * 3) Pace Jadwal ikut lari acuan terbaru (+ catatan), sesi diubah manual tetap.
 * 4) Jadwal lomba ↔ program: target/nama ikut, tanggal & jarak dikunci.
 * 5) Keluarga ikut backup.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/rapi14i-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/rapi14i'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 2, timezoneId: 'Asia/Jakarta', locale: 'id-ID', acceptDownloads: true })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const txt = async (sel) => ((await page.locator(sel).count()) ? (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim() : '')
const idb = (fn, arg) =>
  page.evaluate(
    ([src, a]) =>
      new Promise((res, rej) => {
        const r = indexedDB.open('running-analysis-studio')
        r.onerror = () => rej(r.error)
        r.onsuccess = () => {
          const db = r.result
          Promise.resolve(new Function('db', 'a', `return (${src})(db, a)`)(db, a)).then((v) => {
            db.close()
            res(v)
          }, rej)
        }
      }),
    [fn.toString(), arg],
  )
const all = (db, store) => new Promise((res) => (db.transaction(store).objectStore(store).getAll().onsuccess = (e) => res(e.target.result)))
const truth = () =>
  idb(async (db) => {
    const a = await new Promise((res) => (db.transaction('activities').objectStore('activities').getAll().onsuccess = (e) => res(e.target.result)))
    const sum = (f) => Math.round(a.filter(f).reduce((s, x) => s + (x.distanceKm ?? 0), 0) * 10) / 10
    return { dec: sum((x) => x.date.startsWith('2026-12')), novTo19: sum((x) => x.date >= '2026-11-01' && x.date <= '2026-11-19'), week: sum((x) => x.date >= '2026-12-14' && x.date <= '2026-12-20'), decRuns: a.filter((x) => x.date.startsWith('2026-12')).map((x) => [x.id, x.date]) }
  })
const id1 = (v) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })

await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/strava/monthly-6m.csv'), resolve('tests/fixtures/gpx/zepp-easy-run.gpx'), resolve('tests/fixtures/gpx/zepp-fartlek.gpx'), resolve('tests/fixtures/gpx/zepp-long-run.gpx')])
await page.locator('[data-import-report]').waitFor()

async function pages() {
  const o = {}
  await page.goto(`${BASE}/#dashboard`)
  await page.reload()
  await page.locator('[data-home-totals]').waitFor()
  await page.waitForTimeout(500)
  if (await page.locator('[data-volume-tab="month"]').count()) {
    await page.locator('[data-volume-tab="month"]').click()
    await page.waitForTimeout(150)
  }
  o.volume = await txt('[data-month-km]')
  await page.locator('[data-header-menu]').click()
  await page.locator('[data-header-menu-progress]').click()
  await page.locator('[data-progress-dash]').waitFor()
  o.progres = await txt('[data-dash-km]')
  o.delta = await txt('[data-dash-km-delta]')
  await page.keyboard.press('Escape')
  await page.goto(`${BASE}/#runs/history`)
  await page.locator('[data-history-chart]').waitFor()
  await page.locator('[data-history-period="month"]').click()
  await page.waitForTimeout(150)
  o.riwayat = (await page.locator('[data-history-bar="2026-12"]').getAttribute('aria-label')) ?? ''
  o.meta = await txt('[data-history-meta]')
  return o
}

// 1–2) sinkron angka
const t0 = await truth()
const p0 = await pages()
const dec0 = id1(t0.dec)
check('km Desember sama di Volume, Progres & Riwayat (1 desimal)', p0.volume.includes(dec0) && p0.progres === `${dec0} km` && p0.riwayat.includes(`${dec0} km`), `${dec0} · ${JSON.stringify(p0)}`)
const pct = Math.round(((t0.dec - t0.novTo19) / t0.novTo19) * 100)
check('Progres: dibanding 1–19 Nov (bukan November penuh)', new RegExp(`${Math.abs(pct)}% vs 1–19 Nov$`).test(p0.delta), `${p0.delta} (harapan ${pct}%)`)
check('Riwayat: bulan berjalan "vs bulan lalu s.d. 19 Nov" dengan persen sama', p0.meta.includes(`${Math.abs(pct)}% vs bulan lalu s.d. 19 Nov`), p0.meta)
await page.screenshot({ path: `${outDir}/riwayat.png` })
const victim = t0.decRuns.sort((x, y) => y[1].localeCompare(x[1]))[0]
await page.goto(`${BASE}/#runs/${victim[0]}`)
await page.locator('[data-delete-run]').click()
await page.getByRole('button', { name: 'Hapus lari', exact: true }).click()
await page.waitForTimeout(600)
const t1 = await truth()
const p1 = await pages()
const dec1 = id1(t1.dec)
check('hapus lari → semua halaman ikut turun & tetap sama', t1.dec < t0.dec && p1.volume.includes(dec1) && p1.progres === `${dec1} km` && p1.riwayat.includes(`${dec1} km`), `${dec0} → ${dec1} · ${JSON.stringify(p1)}`)

// 3) pace Jadwal ikut lari acuan terbaru
await idb((db) => {
  const tx = db.transaction(['trainingPlans', 'planWorkouts', 'settings'], 'readwrite')
  tx.objectStore('trainingPlans').put({ id: 'p-14i', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-07', races: [{ id: 'r-btn', name: 'Lomba 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800 }], settings: { runDays: [1, 3, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: { distanceKm: 10, timeSec: 5400, date: '2026-08-01' }, source: 'strava' }, evaluatedWeeks: [], holds: [] })
  const w = (id, date, kind, title, paceSec, extra = {}) => tx.objectStore('planWorkouts').put({ id, planId: 'p-14i', date, week: date, phase: 'build', kind, title, distanceKm: 5, durationMin: null, paceSec, effort: 'Santai', description: '', key: false, strengthTemplateId: null, status: 'planned', ...extra })
  w('w-easy', '2026-12-21', 'easy', 'Easy run', [595, 635])
  w('w-edit', '2026-12-23', 'easy', 'Easy run', [595, 635], { edit: { original: { date: '2026-12-22', kind: 'easy', title: 'Easy run', distanceKm: 5, durationMin: null, paceSec: [595, 635], effort: 'Santai', description: '' }, reason: 'other', rest: false, at: 1 } })
  w('w-race', '2027-01-17', 'race', 'Lomba 5K', [350, 370])
  tx.objectStore('settings').put({ id: 'raceCalendar', key: 'raceCalendar', value: [{ id: 'c-btn', name: 'Lomba 5K', date: '2027-01-17', distanceKm: 5, registered: true, targetSec: 1800, createdAt: 1 }] })
  return new Promise((res) => (tx.oncomplete = res))
})
await page.goto(`${BASE}/#dashboard`)
await page.reload()
await page.waitForTimeout(1200)
const ws = await idb(async (db) => {
  const a = await new Promise((res) => (db.transaction('planWorkouts').objectStore('planWorkouts').getAll().onsuccess = (e) => res(e.target.result)))
  const p = await new Promise((res) => (db.transaction('trainingPlans').objectStore('trainingPlans').get('p-14i').onsuccess = (e) => res(e.target.result)))
  return { w: Object.fromEntries(a.map((x) => [x.id, x.paceSec])), ref: p.start.ref, repaced: p.repaced ?? null }
})
check('pace easy mendatang lebih cepat mengikuti lari acuan baru', ws.w['w-easy'][0] < 595 && ws.repaced && ws.repaced.toP10 < ws.repaced.fromP10 && ws.ref.date > '2026-08-01', JSON.stringify(ws))
check('sesi yang diubah manual & lomba ber-target tidak diubah', JSON.stringify(ws.w['w-edit']) === '[595,635]' && JSON.stringify(ws.w['w-race']) === '[350,370]')
await page.goto(`${BASE}/#training/plan/program`)
await page.locator('[data-plan-repaced]').waitFor()
check('Jadwal: catatan "Pace diperbarui dari lari acuan …"', /^Pace diperbarui dari lari acuan .+ → .+ \(\d+ sesi mendatang/.test(await txt('[data-plan-repaced]')), await txt('[data-plan-repaced]'))
await page.locator('[data-plan-repaced]').scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/jadwal-repace.png` })
await page.reload()
await page.waitForTimeout(800)
const again = await idb(async (db) => (await new Promise((res) => (db.transaction('trainingPlans').objectStore('trainingPlans').get('p-14i').onsuccess = (e) => res(e.target.result)))).repaced.at)
check('tidak berulang tanpa lari acuan baru', again === ws.repaced.at)

// 4) Jadwal lomba ↔ program
await page.goto(`${BASE}/#training/plan/races`)
await page.locator('[data-race-edit]').first().click()
await page.locator('[data-race-sheet]').waitFor()
check('lomba yang juga di program: catatan + tanggal & jarak dikunci', (await page.locator('[data-race-linked]').count()) === 1 && (await page.locator('[data-race-date]').isDisabled()) && (await page.locator('[data-race-distance]').isDisabled()))
await page.screenshot({ path: `${outDir}/lomba-terkait.png` })
await page.locator('[data-race-name]').fill('Lomba 5K Kota')
await page.locator('[data-race-target]').fill('29:00')
await page.locator('[data-race-save]').click()
await page.locator('[data-race-sheet]').waitFor({ state: 'detached' })
await page.waitForTimeout(500)
const synced = await idb(async (db) => {
  const p = await new Promise((res) => (db.transaction('trainingPlans').objectStore('trainingPlans').get('p-14i').onsuccess = (e) => res(e.target.result)))
  const w = await new Promise((res) => (db.transaction('planWorkouts').objectStore('planWorkouts').get('w-race').onsuccess = (e) => res(e.target.result)))
  return { race: p.races[0], pace: w.paceSec, n: p.races.length }
})
check('nama & target ikut ke lomba program; pace lomba disesuaikan; tanpa duplikat', synced.n === 1 && synced.race.name === 'Lomba 5K Kota' && synced.race.targetSec === 1740 && synced.race.date === '2027-01-17' && JSON.stringify(synced.pace) === '[338,358]', JSON.stringify(synced))

// 5) Keluarga ikut backup
await idb((db) => {
  const tx = db.transaction('settings', 'readwrite')
  tx.objectStore('settings').put({ id: 'family', key: 'family', value: { me: { id: 'meA12345', name: 'Budi' }, members: [{ card: { id: 'ani12345', name: 'Ani', t: '2026-12-15', km: [20], week: [null, null, null, null, null, null, null], streak: 1, target: 3, vo2: [null, null], p5: [null, null], last: null }, receivedAt: 1 }] } })
  return new Promise((res) => (tx.oncomplete = res))
})
await page.goto(`${BASE}/#settings`)
const dl = page.waitForEvent('download')
await page.getByRole('button', { name: 'Export JSON' }).click()
const fam = JSON.parse(readFileSync(await (await dl).path(), 'utf8')).data.family ?? null
check('backup berisi Keluarga (identitas & kartu anggota)', fam && fam.me.id === 'meA12345' && fam.members.length === 1, JSON.stringify(fam)?.slice(0, 120))

check('tanpa error konsol', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
