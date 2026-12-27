/**
 * Uji end-to-end Paket J (penjelasan dua angka VO2max, Cek kesehatan data, helper tanggal satu sumber) — Pixel 7.
 * Data sintetis (fixture repo). Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/rapi14j-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/rapi14j'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 2, timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const raw = (fn) =>
  page.evaluate(
    (src) =>
      new Promise((res) => {
        const r = indexedDB.open('running-analysis-studio')
        r.onsuccess = () => {
          const db = r.result
          Promise.resolve(new Function('db', `return (${src})(db)`)(db)).then((v) => {
            db.close()
            res(v)
          })
        }
      }),
    fn.toString(),
  )
const card = page.locator('[data-data-health]')

// 0) data kosong: kartu ada, tanpa temuan lari
await page.goto(`${BASE}/#settings`)
await card.waitFor()
check('Setelan: kartu Cek kesehatan data di bawah Cadangan', (await page.locator('#settings-backup [data-data-health]').count()) === 1)
check('data kosong: hanya info profil (tanpa peringatan)', (await card.getAttribute('data-data-health-warn')) === '0', await page.locator('[data-data-health-summary]').innerText())

// 1) data sintetis
await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/strava/monthly-6m.csv'), resolve('tests/fixtures/gpx/zepp-easy-run.gpx'), resolve('tests/fixtures/gpx/zepp-fartlek.gpx'), resolve('tests/fixtures/gpx/zepp-long-run.gpx')])
await page.locator('[data-import-report]').waitFor()

// 2) VO2max: penjelasan dua angka
await page.goto(`${BASE}/#runs/progress/physio`)
await page.locator('[data-physio-panel]').waitFor()
const ex = page.locator('[data-vo2-explain]')
check('Profil fisiologis: "Kenapa ada dua angka?" tampil', (await ex.count()) === 1 && /^Kenapa ada dua angka\? VDOT dihitung dari pace/.test(await ex.innerText()), await ex.getAttribute('data-vo2-explain'))
const kind = await ex.getAttribute('data-vo2-explain')
check('jenis penjelasan sesuai data (bukan kosong)', ['aligned', 'pace-lower', 'hr-lower', 'single'].includes(kind), kind)
await ex.scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/vo2-explain.png` })

// 3) suntik masalah data: lari dobel, masa depan, HR rusak, sesi tanpa program
await raw((db) => {
  const tx = db.transaction(['activities', 'planWorkouts'], 'readwrite')
  const st = tx.objectStore('activities')
  const base = { source: 'strava', name: 'Lari uji', sport: 'run', sportRaw: 'Run', elevationGainM: null, importedAt: 1 }
  const t = Date.parse('2026-12-12T06:00:00+07:00')
  st.put({ ...base, id: 'dup-a', dedupeKey: 'x:a', startTime: t, date: '2026-12-12', distanceKm: 6, movingSec: 2400, elapsedSec: 2400, avgHr: 150, maxHr: 170 })
  st.put({ ...base, id: 'dup-b', dedupeKey: 'x:b', source: 'gpx', startTime: t + 4 * 60_000, date: '2026-12-12', distanceKm: 6.05, movingSec: 2410, elapsedSec: 2410, avgHr: 151, maxHr: 171 })
  st.put({ ...base, id: 'fut-1', dedupeKey: 'x:c', startTime: Date.parse('2026-12-28T06:00:00+07:00'), date: '2026-12-28', distanceKm: 5, movingSec: 2000, elapsedSec: 2000, avgHr: 150, maxHr: 170 })
  st.put({ ...base, id: 'hr-1', dedupeKey: 'x:d', startTime: Date.parse('2026-12-08T06:00:00+07:00'), date: '2026-12-08', distanceKm: 5, movingSec: 2000, elapsedSec: 2000, avgHr: 180, maxHr: 165 })
  tx.objectStore('planWorkouts').put({ id: 'orph-1', planId: 'hilang', date: '2026-12-21', week: '2026-12-21', phase: 'base', kind: 'easy', title: 'Easy run', distanceKm: 5, durationMin: null, paceSec: null, effort: 'Santai', description: '', key: false, strengthTemplateId: null, status: 'planned' })
  return new Promise((r) => (tx.oncomplete = r))
})
await page.goto(`${BASE}/#settings`)
await page.reload()
await card.waitFor()
await page.locator('[data-data-health-toggle]').click()
const ids = await page.locator('[data-health-finding]').evaluateAll((els) => els.map((e) => e.getAttribute('data-health-finding')))
check('temuan: dobel, masa depan, HR, sesi tanpa program, backup', ['dup', 'future', 'odd-hr', 'orphan', 'backup'].every((x) => ids.includes(x)), ids.join(','))
const levels = await page.locator('[data-health-finding]').evaluateAll((els) => els.map((e) => e.getAttribute('data-health-level')))
check('peringatan di atas info', levels.join(',') === [...levels].sort((a, b) => (a === b ? 0 : a === 'warn' ? -1 : 1)).join(','), levels.join(','))
const dupLinks = await page.locator('[data-health-finding="dup"] [data-health-item]').evaluateAll((els) => els.map((e) => e.getAttribute('href')).sort())
check('lari dobel: 2 tautan ke detail lari', JSON.stringify(dupLinks) === JSON.stringify(['#runs/dup-a/health', '#runs/dup-b/health']), dupLinks.join(','))
await page.locator('[data-data-health]').scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/cek-data.png` })
await page.locator('[data-health-clean]').click()
await page.locator('[data-health-finding="orphan"]').waitFor({ state: 'detached' })
const left = await raw((db) => new Promise((r) => (db.transaction('planWorkouts').objectStore('planWorkouts').get('orph-1').onsuccess = (e) => r(e.target.result ?? null))))
check('"Bersihkan sisa sesi" menghapus sesi tanpa program (live)', left === null)
await page.locator('[data-health-finding="dup"] [data-health-item]').first().click()
await page.waitForURL(/#runs\/dup-a\/health$/)
check('tautan temuan membuka detail lari', /#runs\/dup-a\/health$/.test(page.url()))
const backLink = page.locator('[data-run-back]')
check('detail lari: tombol kembali "Cek kesehatan data"', (await backLink.getAttribute('data-run-back')) === 'health' && /Cek kesehatan data/.test(await backLink.innerText()))
await backLink.click()
await page.waitForURL(/#settings$/)
await page.locator('[data-data-health-open="1"]').waitFor()
const vis = await card.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight })
check('kembali → Setelan, kartu Cek kesehatan data langsung terbuka & terlihat', vis)
// hapus lari dari detail → pulang ke kartu, temuan dobel hilang
await page.locator('[data-health-finding="dup"] [data-health-item]').first().click()
await page.waitForURL(/#runs\/dup-a\/health$/)
await page.locator('[data-delete-run]').click()
await page.getByRole('button', { name: 'Hapus lari', exact: true }).click()
await page.waitForURL(/#settings$/)
await page.locator('[data-data-health-open="1"]').waitFor()
await page.locator('[data-health-finding="dup"]').waitFor({ state: 'detached' })
check('hapus lari dari Cek kesehatan data → kembali ke kartu (terbuka), temuan dobel hilang', (await page.locator('[data-health-finding="future"]').count()) === 1)
await page.screenshot({ path: `${outDir}/kembali-cek-data.png` })
// dari Riwayat lari: perilaku lama
await page.goto(`${BASE}/#runs/dup-b`)
check('lari dibuka dari tempat lain: kembali tetap ke Riwayat lari', (await page.locator('[data-run-back]').getAttribute('data-run-back')) === 'history')

// 4) Beranda tetap jalan setelah refactor helper tanggal (regresi penuh menguji sisanya)
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-totals]').waitFor()
check('tanpa error konsol', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
