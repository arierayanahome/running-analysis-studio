/**
 * Uji end-to-end Phase 11N: header Beranda menampilkan latihan berikutnya dari program, kartu Volume
 * ("program 2/2 · +1 tambahan", "Porsi santai (km) · ideal 75–80%"), jarak baris Jarak→Cadence = Cadence→HR,
 * dan kesimpulan di tiap baris kartu Progres. Data sintetis dari tests/fixtures (tanggal digeser).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ux11n-test.mjs [outDir]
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
const outDir = process.argv[2] ?? 'test-results/ux11n'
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
const context = await browser.newContext({ ...devices['iPhone 13'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-20T09:00:00+07:00'))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const importFiles = async (files) => {
  await page.goto(`${BASE}/#runs`)
  await page.getByTestId('activity-input').setInputFiles(files)
  await page.locator('[data-import-report]').waitFor()
  await skipRunChecks(page)
}

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
check('tanpa program: header tetap total lari', (await page.locator('[data-home-next]').count()) === 0 && /Total lari|hari lari/.test(await txt(page.locator('[data-home-totals]'))))
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['settings', 'trainingPlans', 'planWorkouts'], 'readwrite')
    tx.objectStore('settings').put({ id: 'homeLayout', key: 'homeLayout', value: { order: ['today', 'dash', 'volume'], hidden: [] } })
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
    tx.objectStore('trainingPlans').put({ id: 'n-plan', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [], settings: { runDays: [2, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 15, longestKm: 8, runsPerWeek: 2, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
    const wo = (id, date, week, kind, title, km) => tx.objectStore('planWorkouts').put({ id, planId: 'n-plan', date, week, phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: [400, 440], effort: 'Santai', description: '', key: kind !== 'easy', strengthTemplateId: null, status: 'planned' })
    wo('n-1', '2026-12-16', '2026-12-14', 'easy', 'Easy run', 5)
    wo('n-2', '2026-12-20', '2026-12-14', 'easy', 'Easy run', 5)
    wo('n-3', '2026-12-21', '2026-12-21', 'quality', 'Tempo', 7)
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await importFiles([write('d16', fx('zepp-easy-run').replaceAll('2026-12-10T', '2026-12-15T')), write('d18', fx('zepp-fartlek').replaceAll('2026-12-11T', '2026-12-17T'))])
await page.goto(`${BASE}/`)
await page.reload()
// Paket R: rencana hari ini & besok pindah dari header ke kartu Hari ini (paling atas)
const next = page.locator('[data-home-top="today"] [data-today-next]')
await next.waitFor()
check('kartu Hari ini: Easy run 5 km (belum selesai) + "Besok: Tempo 7 km"; header total lari', (await page.locator('[data-home-next]').count()) === 0 && /Easy run/.test(await txt(page.locator('[data-today-card]'))) && /^Besok, 21 Des 2026: Tempo 7 km/.test(await txt(next)), await txt(next))
await page.locator('[data-home-top="today"]').screenshot({ path: `${outDir}/header-pending.png` })

await importFiles(write('d20', fx('zepp-easy-run').replaceAll('2026-12-10T', '2026-12-19T')))
await page.goto(`${BASE}/`)
await next.waitFor()
await page.locator('[data-today-badge="done"]').first().waitFor({ timeout: 8000 }).catch(() => {})
check('kartu Hari ini: sesi selesai + "Besok: Tempo 7 km"', (await page.locator('[data-today-badge="done"]').count()) >= 1 && /^Besok, 21 Des 2026: Tempo 7 km/.test(await txt(next)), await txt(next))
await page.locator('[data-home-top="today"]').screenshot({ path: `${outDir}/header-done.png` })

// Volume
const runs = page.locator('[data-home-week] [data-week-runs]')
await runs.waitFor()
check('Volume: Lari 3 · "program 2/2 · +1 tambahan"', (await runs.getAttribute('data-week-runs')) === '3' && /program 2\/2 · \+1 tambahan/.test(await txt(runs)), await txt(runs))
const easy = page.locator('[data-home-week] [data-week-easy]')
check('Porsi santai (km) · ideal 75–80%', /Porsi santai \(km\)/.test(await txt(easy)) && /ideal 75–80%/.test(await txt(easy)), await txt(easy))
await page.locator('[data-home-week]').screenshot({ path: `${outDir}/volume.png` })

// Latihan hari ini: jarak antarbaris
const gaps = await page.evaluate(() => {
  const r = (s) => document.querySelector(s)?.getBoundingClientRect()
  const km = r('[data-today-actual] [data-bar="km"]'), cad = r('[data-today-actual] [data-bar="cad"]'), ticks = r('[data-today-actual] [data-cad-ticks]'), hr = r('[data-today-actual] [data-bar="hr"]')
  const cadBar = document.querySelector('[data-today-actual] [data-bar="cad"] [data-cad-fill]')?.parentElement?.getBoundingClientRect()
  return km && cad && hr && cadBar && ticks ? { kmToCad: cad.top - km.bottom, cadBarToHr: hr.top - cadBar.bottom } : null
})
check('jarak Jarak→Cadence ≈ jarak bar Cadence→HR (±2 px)', !!gaps && Math.abs(gaps.kmToCad - gaps.cadBarToHr) <= 2, JSON.stringify(gaps))
await page.locator('[data-today-card]').screenshot({ path: `${outDir}/today.png` })

// Progres: kesimpulan per baris
const dash = page.locator('[data-progress-dash]')
await openProgress(page)
const rows = await dash.locator('[data-dash-metric]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-dash-metric'), chip: e.querySelector('[data-dash-chip]')?.textContent ?? null })))
const by = Object.fromEntries(rows.map((r) => [r.id, r.chip]))
check('VDOT tanpa profil → level', /^(Pemula|Rekreasi|Terlatih|Kompetitif|Elite)$/.test(by.vdot ?? ''), JSON.stringify(rows))
if ('cad' in by) check('Cadence → Rendah/Cukup/Baik/Tinggi', /^(Rendah|Cukup|Baik|Tinggi)$/.test(by.cad ?? ''), by.cad)
if ('lt' in by) check('Lactate threshold → % HR maks, atau arti pace bila HR ambang belum ada', /% HR maks|pace lomba ±1 jam/.test(by.lt ?? ''), by.lt)
if ('p5' in by) check('Prediksi 5K → pace setara', /^≈ \d+:\d\d\/km$/.test(by.p5 ?? ''), by.p5)
if ('easy' in by) check('HR di pace easy → zona', /^Z\d/.test(by.easy ?? ''), by.easy)
check('kartu Progres: tiap baris punya kesimpulan', rows.length >= 3 && rows.every((r) => r.chip), JSON.stringify(rows))
await dash.screenshot({ path: `${outDir}/dash.png` })

check('tanpa error halaman', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} ${ok === results.length ? 'lulus' : 'GAGAL'}`)
process.exit(ok === results.length ? 0 : 1)
