/**
 * Uji end-to-end Phase 9 tahap 8D (timeline musim lomba) — Pixel 7 + 360 px.
 * Program 6 lomba diisi lewat form (17 Des 2026), lalu jam 15 Jul 2027 dengan hasil lomba & riwayat sintetis.
 * Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/season-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/season'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const errors = []
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap

async function open(clock, viewport) {
  const page = await context.newPage()
  if (viewport) await page.setViewportSize(viewport)
  await page.clock.setFixedTime(new Date(clock))
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
  await page.goto(`${BASE}/`)
  await page.locator('[data-home-readiness]').waitFor()
  return page
}

const idb = (page, fn, arg) => page.evaluate(
  ([src, arg]) => new Promise((res) => {
    const r = indexedDB.open('running-analysis-studio')
    r.onsuccess = () => {
      const db = r.result
      const f = new Function('db', 'arg', 'res', src)
      f(db, arg, (v) => { db.close(); res(v) })
    }
  }),
  [fn, arg],
)
const table = (page, name) => idb(page, `const q = db.transaction(arg).objectStore(arg).getAll(); q.onsuccess = () => res(q.result)`, name)

/** lari sintetis: [id, date, type, km, pace, hr] */
const seedRuns = (page, runs) => idb(page, `
  const tx = db.transaction(['activities', 'activityStreams'], 'readwrite')
  for (const [id, date, type, km, pace, h] of arg) {
    const t = [0], d = [0], hr = [h], moving = [true]
    const n = Math.round(km * pace)
    for (let k = 0; k < n; k++) { t.push(t.at(-1) + 1); d.push(d.at(-1) + 1000 / pace); hr.push(h); moving.push(true) }
    const startTime = Date.parse(date + 'T06:00:00+07:00')
    tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: id, name: 'Lari ' + date, sport: 'run', sportRaw: 'running', startTime, date, distanceKm: Math.round(d.at(-1)) / 1000, movingSec: t.at(-1), elapsedSec: t.at(-1) + 15, elevationGainM: 0, avgHr: h, maxHr: h + 10, importedAt: 1, runType: type ? { type, confirmedAt: 1 } : undefined })
    tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: id + '.gpx', startTime, t, d, moving, ele: null, hr, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
  }
  tx.oncomplete = () => res()`, runs)


// ================= A: susun program 6 lomba lewat form (17 Des 2026)
const page = await open('2026-12-17T07:00:00+07:00')
const form = () => page.locator('[data-plan-form]')
const shot = (p, n) => p.screenshot({ path: `${outDir}/${n}.png`, fullPage: true })
await page.goto(`${BASE}/#training/plan`)
await page.locator('[data-plan-start]').click()
await form().waitFor()
await page.locator('[data-plan-step-tab="2"]').click()
await page.getByLabel('Volume per minggu').fill('20')
await page.getByLabel('Lari terpanjang').fill('10')
await page.locator('[data-plan-step-tab="0"]').click()
const RACES = [
  ['BTN Run', '2027-01-17', '5', '30:00', 'pb'],
  ['Depok Running Festival', '2027-01-31', '5', '45:00', 'fun'],
  ['Tring Golden Run', '2027-04-04', '10', '1:20:00', 'fun'],
  ['Jakarta International Marathon 10K', '2027-06-12', '10', '1:00:00', 'pb'],
  ['Jakarta Running Festival 10K', '2027-10-17', '10', '50:00', 'pb'],
  ['Jekate PAM Jaya', '2027-12-12', '10', '1:10:00', 'fun'],
]
for (let i = 0; i < RACES.length; i++) {
  const [name, date, km, target, goal] = RACES[i]
  if (i > 0) await form().getByRole('button', { name: 'Tambah lomba' }).click()
  const row = page.locator('[data-race-row]').nth(i)
  await row.getByPlaceholder('mis. 10K April').fill(name)
  await page.getByLabel(`Tanggal lomba ${i + 1}`).fill(date)
  await page.getByLabel(`Jarak lomba ${i + 1}`).fill(km)
  await page.getByLabel(`Target lomba ${i + 1}`).fill(target)
  await row.locator(`[data-race-goal="${goal}"]`).click()
}
await page.locator('[data-plan-step-tab="4"]').click()
await page.getByRole('button', { name: 'Simpan program' }).click()
await page.locator('[data-plan-view]').waitFor()
const ids = Object.fromEntries((await table(page, 'trainingPlans'))[0].races.map((r) => [r.name.split(' ')[0], r.id]))

// Awal musim: tautan ada, tanpa hasil, arah belum bisa dilihat
await page.locator('[data-plan-manage]').click()
await page.locator('[data-season-link]').click()
await page.locator('[data-season]').waitFor()
check('Jadwal → Timeline musim', page.url().endsWith('#training/plan/season'))
check('awal musim: 0/6 selesai, target PB "—"', (await page.locator('[data-sum-done]').innerText()) === '0/6' && (await page.locator('[data-sum-pb]').innerText()) === '—')
check('awal musim: semua lomba hitung mundur', (await page.locator('[data-season-race][data-status="upcoming"]').count()) === 6)
check('tanpa riwayat: prediksi "—", arah tidak disimpulkan', (await page.locator('[data-pb-progress][data-trend="none"]').count()) === 3 && (await page.locator('[data-pb-latest]').allInnerTexts()).every((t) => t === '—'))
await page.close()

// ================= B: pertengahan musim (15 Jul 2027)
const b = await open('2027-07-15T07:00:00+07:00')
const runs = []
const day = (start, n) => new Date(Date.parse(`${start}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
for (let w = 0; w < 33; w++) {
  runs.push([`e-${w}`, day('2026-12-07', w * 7), 'easy', 6, 420, 140], [`l-${w}`, day('2026-12-12', w * 7), 'long', 10, 430, 145])
  // tempo tiap 2 minggu, makin cepat 1 dtk/km per tempo
  if (w % 2 === 0) runs.push([`t-${w}`, day('2026-12-09', w * 7), 'tempo', 6, 330 - w, 165])
}
runs.push(['r-btn', '2027-01-17', 'race', 5, 353, 172]) // 29:25 + 15 dtk = 29:40
runs.push(['r-depok', '2027-01-31', null, 5, 530, 130]) // 44:10 + 15 = 44:25 lomba santai
// Sabtu 12 Jun juga ada long run 10 km (lebih lambat) — lari lomba harus tetap terpilih
runs.push(['r-jim', '2027-06-12', 'race', 10, 367.5, 172]) // 61:15 + 15 = 61:30
await seedRuns(b, runs)
await b.reload()
await b.goto(`${BASE}/#training/plan/season`)
await b.locator('[data-season-timeline]').waitFor()
await b.locator('[data-pb-progress]').first().waitFor()
check('ringkasan: 4/6 selesai, PB 1/2, santai 2', (await b.locator('[data-sum-done]').innerText()) === '4/6' && (await b.locator('[data-sum-pb]').innerText()) === '1/2' && (await b.locator('[data-sum-fun]').innerText()) === '2')
check('lomba lewat tanpa lari → pengingat import', /1 lomba sudah lewat/.test(await b.locator('[data-sum-missing]').innerText()))
const months = await b.locator('[data-month]').evaluateAll((els) => els.map((e) => e.getAttribute('data-month')))
check('timeline per bulan Des 2026 → Des 2027, berurutan', months[0] === '2026-12' && months.at(-1) === '2027-12' && months.every((m, i) => i === 0 || m > months[i - 1]), months.join(','))
const phases = new Set(await b.locator('[data-phase-block]').evaluateAll((els) => els.map((e) => e.getAttribute('data-phase-block'))))
check('fase program tampil (dasar, bangun, puncak, lomba, pemulihan)', ['base', 'build', 'peak', 'race', 'recovery'].every((p) => phases.has(p)), [...phases].join(','))
const order = await b.locator('[data-season-race], [data-today-marker]').evaluateAll((els) => els.map((e) => e.getAttribute('data-season-race') ?? 'today'))
check('penanda hari ini di antara JIM dan JRF', order.indexOf('today') === order.indexOf(ids.Jakarta) + 1 || order[4] === 'today', order.join(','))
const jimId = (await table(b, 'trainingPlans'))[0].races.find((r) => r.name.startsWith('Jakarta International')).id
const line = (id) => b.locator(`[data-season-race="${id}"] [data-race-result-line]`).innerText()
check('BTN: hasil 29:40 (−0:20 vs target)', /29:40/.test(await line(ids.BTN)) && /−0:20/.test(await line(ids.BTN)))
check('Depok (santai): hasil 44:25', /44:25/.test(await line(ids.Depok)))
check('Tring: lewat tanpa lari → "—"', (await b.locator(`[data-season-race="${ids.Tring}"] [data-race-result-line="missing"]`).count()) === 1)
const jrfId = (await table(b, 'trainingPlans'))[0].races.find((r) => r.name.startsWith('Jakarta Running')).id
check('JIM: hasil 1:01:30 (+1:30 vs target)', /1:01:30/.test(await line(jimId)) && /\+1:30/.test(await line(jimId)))
check('JRF & Jekate: hitung mundur', /94 hari lagi/.test(await b.locator(`[data-season-race="${jrfId}"]`).innerText()) && (await b.locator('[data-season-race][data-status="upcoming"]').count()) === 2)
check('kartu progres hanya untuk lomba PB (3)', (await b.locator('[data-pb-progress]').count()) === 3 && (await b.locator(`[data-pb-progress="${ids.Depok}"]`).count()) === 0)
const jrf = b.locator(`[data-pb-progress="${jrfId}"]`)
const jrfTrend = await jrf.getAttribute('data-trend')
check('JRF: arah terbaca dari ≥ 3 bulan yakin + grafik', jrfTrend === 'faster' && (await jrf.locator('[data-sparkline] [data-point]').count()) >= 3 && /membaik/.test(await jrf.locator('[data-pb-trend]').innerText()), `${jrfTrend}: ${await jrf.locator('[data-pb-trend]').innerText()}`)
const btn = b.locator(`[data-pb-progress="${ids.BTN}"]`)
check('BTN: data sebelum lomba < 3 bulan → "belum cukup data"', (await btn.getAttribute('data-trend')) === 'none' && /Belum cukup data/.test(await btn.innerText()))
check('lomba PB lewat: prediksi sebelum lomba vs hasil', /Prediksi sebelum lomba: \d/.test(await b.locator(`[data-pb-progress="${jimId}"] [data-pb-before]`).innerText()) && /hasil 1:01:30/.test(await b.locator(`[data-pb-progress="${jimId}"] [data-pb-before]`).innerText()))
await shot(b, '01-musim')
await b.locator(`[data-season-race="${ids.BTN}"] a`).click()
await b.locator(`[data-race-plan="${ids.BTN}"]`).waitFor()
check('klik lomba → halaman lomba', true)
await b.close()

// ================= C: 360 px
const c = await open('2027-07-15T07:00:00+07:00', { width: 360, height: 780 })
await c.goto(`${BASE}/#training/plan/season`)
await c.locator('[data-pb-progress]').first().waitFor()
check('360 px: tanpa scroll horizontal', await c.evaluate(() => document.documentElement.scrollWidth <= 360))
await shot(c, '02-musim-360')
await c.close()

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
