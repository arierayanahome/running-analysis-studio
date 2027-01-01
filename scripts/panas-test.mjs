/**
 * Uji end-to-end 0.11.7 — pace latihan yang memperhitungkan panas.
 * Suhu pagi di kartu Latihan hari ini (target dilonggarkan, pace program tetap), ≥ 30°C sesi keras → Jadikan easy (bisa dibatalkan),
 * Cek lari baru terisi dari suhu pagi, hasil vs target dilonggarkan, Progres › Pengaruh panas + Pakai angka pribadi, detail lari.
 * Pixel 7, data sintetis.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/panas-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/panas'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const errors = []
const browser = await chromium.launch()
const c = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
const p = await c.newPage()
await p.clock.setFixedTime(new Date('2026-12-29T06:00:00+07:00'))
p.on('pageerror', (e) => errors.push(String(e)))
p.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
await p.goto(`${BASE}/`)
await p.waitForTimeout(1200)
await p.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'settings', 'trainingPlans', 'planWorkouts'], 'readwrite')
    let n = 0
    const put = (date, pace, hr, heat) => {
      const id = `heat-run-${String(++n).padStart(3, '0')}`
      tx.objectStore('activities').put({ id, source: 'strava', dedupeKey: id, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: 8, movingSec: pace * 8, elapsedSec: pace * 8 + 30, elevationGainM: 5, avgHr: hr, maxHr: hr + 10, importedAt: 1, reviewedAt: 1, checkedAt: 1, heat, runType: { type: 'easy', confirmedAt: 1 } })
    }
    ;[[378, 144], [380, 145], [381, 146], [382, 144], [385, 145]].forEach(([pc, hr], i) => put(`2026-12-0${i + 1}`, pc, hr, i % 2 ? 0 : 1))
    ;[[390, 145], [391, 146], [392, 145], [393, 146], [395, 145]].forEach(([pc, hr], i) => put(`2026-12-1${i + 1}`, pc, hr, 2))
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 185, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
    const W = (id, date, kind, title, km, pace) => tx.objectStore('planWorkouts').put({ id, planId: 'PLAN-0001', date, week: '2026-12-28', phase: 'build', kind, title, distanceKm: km, durationMin: null, paceSec: pace, effort: '', description: '', key: true, strengthTemplateId: null, status: 'planned' })
    W('w-tempo', '2026-12-29', 'quality', 'Tempo', 8, [317, 327])
    W('w-int', '2026-12-31', 'quality', 'Interval 6 × 800 m', 7, [299, 307])
    tx.objectStore('trainingPlans').put({ id: 'PLAN-0001', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-28', races: [{ id: 'race1', name: 'Lomba 10K', date: '2027-03-07', distanceKm: 10, targetSec: 3000, goal: 'pb' }], settings: { runDays: [2, 4], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 25, longestKm: 12, runsPerWeek: 3, ref: { distanceKm: 10, timeSec: 3070, date: '2026-12-19' }, source: 'strava' }, evaluatedWeeks: [], holds: [], paceMode: 'ref' })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
const idb = (fn) => p.evaluate(fn)
const readDb = () => idb(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['settings', 'planWorkouts', 'activities'])
    const out = {}
    tx.objectStore('settings').getAll().onsuccess = (e) => { out.settings = Object.fromEntries(e.target.result.map((s) => [s.key, s.value])) }
    tx.objectStore('planWorkouts').get('w-tempo').onsuccess = (e) => { out.tempo = e.target.result }
    tx.objectStore('activities').get('today-run').onsuccess = (e) => { out.run = e.target.result }
    tx.oncomplete = () => { r.result.close(); res(out) }
  }
}))
await p.reload()
const block = p.locator('[data-heat-block]')
// 0.11.38: pilihan suhu & keterangan ada di balik tombol suhu
const buka = async () => { if (!(await block.locator('[data-heat-detail]').count())) await block.locator('[data-heat-toggle]').click() }
await block.waitFor({ timeout: 20000 })
const target = () => block.locator('[data-heat-target]').innerText().then((t) => t.replace(/\s+/g, ' ').trim())
check('Latihan hari ini: target pace sesi hari ini tampil, suhu belum dipilih', (await target()) === '5:17–5:27 /km' && (await block.getAttribute('data-heat-level')) === 'none', await target())
check('tertutup: satu baris, pilihan suhu disembunyikan', (await block.locator('[data-heat-choice]').count()) === 0 && (await block.boundingBox()).height < 50)

await buka()
await block.locator('[data-heat-choice="2"]').click()
await p.locator('[data-heat-block][data-heat-level="2"]').waitFor({ timeout: 10000 })
check('suhu dipilih → keterangan menutup sendiri', (await block.locator('[data-heat-detail]').count()) === 0)
await buka()
let d = await readDb()
check('27–29°C: target dilonggarkan +3% (5:27–5:37), pace program tetap', (await target()) === '5:27–5:37 /km' && /\+3% untuk 27–29°C/.test(await block.locator('[data-heat-note]').innerText()) && JSON.stringify(d.tempo.paceSec) === '[317,327]', await target())
check('suhu pagi tersimpan untuk hari ini saja', JSON.stringify(d.settings.dailyHeat) === '{"2026-12-29":2}')
check('27–29°C sesi keras: pegang usaha dengan pita HR', /Pegang usaha, bukan jam: HR \d+–\d+ bpm/.test(await block.locator('[data-heat-hr]').innerText()))
await block.screenshot({ path: `${outDir}/a-27-29.png` })

await buka()
await block.locator('[data-heat-choice="3"]').click()
await p.locator('[data-heat-hard]').waitFor({ timeout: 10000 })
check('≥ 30°C sesi keras: peringatan tampil walau keterangan tertutup', (await block.locator('[data-heat-detail]').count()) === 0)
check('≥ 30°C sesi keras: +5% dan tawaran Jadikan easy (tidak otomatis)', (await target()) === '5:33–5:43 /km' && !(await readDb()).tempo.adjustment)
await block.screenshot({ path: `${outDir}/b-30.png` })
await p.locator('[data-heat-easy]').click()
await p.locator('[data-today-adjusted]').waitFor({ timeout: 10000 })
d = await readDb()
check('Jadikan easy → penyesuaian harian easy 5 km (alasan suhu)', d.tempo.adjustment?.decision === 'applied' && d.tempo.adjustment.to === 'easy' && d.tempo.adjustment.km === 5 && d.tempo.adjustment.reason === 'Suhu ≥ 30°C' && /Easy run · 5 km/.test(await p.locator('[data-today-adjusted]').innerText()))
await p.locator('[data-adjust-undo]').first().click()
await block.waitFor({ timeout: 10000 })
check('Kembali ke rencana → sesi tempo lagi', !(await readDb()).tempo.adjustment && (await block.count()) === 1)
await buka()
await block.locator('[data-heat-choice="2"]').click()
await p.locator('[data-heat-block][data-heat-level="2"]').waitFor({ timeout: 10000 })
check('suhu dipilih → keterangan menutup sendiri', (await block.locator('[data-heat-detail]').count()) === 0)
await buka()

// lari hari ini diimpor (GPX baru) → Cek lari baru terisi suhu pagi
await idb(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['activities'], 'readwrite')
    tx.objectStore('activities').put({ id: 'today-run', source: 'gpx', dedupeKey: 'gpx:today', name: 'Tempo pagi', sport: 'run', sportRaw: 'running', startTime: Date.parse('2026-12-29T05:20:00+07:00'), date: '2026-12-29', distanceKm: 8.02, movingSec: 2679, elapsedSec: 2680, elevationGainM: 5, avgHr: 168, maxHr: 178, importedAt: Date.parse('2026-12-29T06:00:00+07:00') })
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await p.reload()
const sheet = p.locator('[data-run-check="today-run"]')
await sheet.waitFor({ timeout: 20000 })
await sheet.locator('[data-check-heat="2"]').waitFor({ timeout: 10000 })
check('Cek lari baru: suhu terisi dari pilihan pagi (27–29°C)', (await sheet.locator('[data-check-heat]').getAttribute('data-check-heat')) === '2' && (await sheet.locator('[data-check-heat-morning]').count()) === 1)
await sheet.locator('[data-check-heat]').screenshot({ path: `${outDir}/c-cek-lari.png` })
await sheet.locator('[data-check-save]').click()
await sheet.waitFor({ state: 'detached', timeout: 10000 })
await p.locator('[data-summary-done]').click() // 0.11.42: ringkasan lari muncul setelah Simpan
d = await readDb()
check('suhu tersimpan di lari', d.run.heat === 2)
check('hasil ringkas di baris target', /✓ masuk/.test(await block.locator('[data-heat-result="in"]').innerText()))
await buka()
const verdict = block.locator('[data-heat-verdict]')
await verdict.waitFor({ timeout: 10000 })
const vt = (await verdict.innerText()).replace(/\s+/g, ' ')
check('hasil vs target dilonggarkan: 5:34 masuk target; angka asli tetap ditulis', (await verdict.getAttribute('data-heat-verdict')) === 'in' && /5:34 · masuk target/.test(vt) && /Tanpa kelonggaran: 7 dtk lebih lambat dari 5:17–5:27/.test(vt), vt)
await block.screenshot({ path: `${outDir}/d-hasil.png` })

await p.goto(`${BASE}/#runs/progress/panas`)
const card = p.locator('[data-heat-effect]')
await card.waitFor({ timeout: 20000 })
const head = await card.locator('[data-heat-headline]').innerText()
check('Progres › Pengaruh panas: selisih di HR yang sama', (await card.getAttribute('data-heat-effect')) === 'ready' && /±11 dtk\/km lebih lambat/.test(head) && /HR 140–150/.test(await card.locator('[data-heat-table]').innerText()), head)
check('≥ 30°C belum cukup → "—" + jumlah lari', (await card.locator('[data-heat-row="3"]').innerText()).includes('—') && /≥ 30°C 0/.test(await card.locator('[data-heat-missing]').innerText()))
await card.screenshot({ path: `${outDir}/e-progres.png` })
await card.locator('[data-heat-use="2"]').click()
await card.locator('[data-heat-used="2"]').waitFor({ timeout: 10000 })
check('Pakai angka pribadi → tersimpan', JSON.stringify((await readDb()).settings.heatPersonal) === '{"2":0.029}')
await p.goto(`${BASE}/`)
await block.waitFor({ timeout: 20000 })
await buka()
check('Latihan hari ini memakai angka pribadi +2,9% (5:26–5:36)', (await target()) === '5:26–5:36 /km' && /\+2,9% untuk 27–29°C \(angka pribadi\)/.test(await block.locator('[data-heat-note]').innerText()))

await p.goto(`${BASE}/#runs/today-run`)
const feel = p.locator('[data-run-feel-heat]')
await feel.waitFor({ timeout: 20000 })
check('Detail lari: suhu tampil di baris rasa badan', (await feel.innerText()) === '27–29°C')
check('tanpa error halaman', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`)
process.exit(results.every(Boolean) ? 0 : 1)
