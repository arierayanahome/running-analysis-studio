/**
 * Uji end-to-end Phase 9 tahap 8C (prioritas lomba: Kejar PB vs Santai) — Pixel 7 + 360 px.
 * Jadwal 6 lomba (3 Kejar PB, 3 Santai) diisi lewat form. Riwayat lari sintetis disuntik ke IndexedDB.
 * Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/priority-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/priority'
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
// 11B: kartu detail Progres terlipat bawaan — uji ini memeriksa isinya, jadi semua bagian dibuka
await context.addInitScript(() => localStorage.setItem('rt40-progress-open', JSON.stringify(['monthly', 'load', 'physio', 'prediction', 'intensity', 'trend', 'best', 'volume', 'habit', 'weekly', 'widget'])))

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

// ================= A: susun program 6 lomba (17 Des 2026)
const page = await open('2026-12-17T07:00:00+07:00')
const history = []
for (let w = 0; w < 7; w++) {
  const day = (n) => new Date(Date.parse('2026-11-01T00:00:00Z') + (w * 7 + n) * 86_400_000).toISOString().slice(0, 10)
  history.push([`h-e-${w}`, day(1), 'easy', 6, 420, 142], [`h-l-${w}`, day(5), 'long', 10, 430, 145])
}
history.push(['h-tempo', '2026-12-10', 'tempo', 6, 330, 165])
await seedRuns(page, history)
await page.reload()

const form = () => page.locator('[data-plan-form]')
const shot = (p, n) => p.screenshot({ path: `${outDir}/${n}.png`, fullPage: true })
await page.goto(`${BASE}/#training/plan`)
await page.locator('[data-plan-start]').click()
await form().waitFor()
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
check('form: tombol tujuan lomba per baris', (await page.locator('[data-race-goal="fun"][aria-pressed="true"]').count()) === 3 && (await page.locator('[data-race-goal="pb"][aria-pressed="true"]').count()) === 3)
await page.locator('[data-plan-step-tab="4"]').click()
await page.locator('[data-plan-preview]').waitFor()
const verdicts = await page.locator('[data-race-assessment]').evaluateAll((els) => els.map((e) => e.getAttribute('data-race-assessment')))
check('pratinjau: 3 lomba santai tidak dinilai', verdicts.filter((v) => v === 'fun').length === 3 && verdicts[1] === 'fun' && verdicts[2] === 'fun' && verdicts[5] === 'fun', verdicts.join(', '))
check('pratinjau: lomba PB tetap dinilai', [0, 3, 4].every((i) => verdicts[i] !== 'fun'))
check('label "Santai" di pratinjau', /Santai/.test(await page.locator('[data-race-assessment="fun"]').first().innerText()))
await shot(page, '01-form')
await page.getByRole('button', { name: 'Simpan program' }).click()
await page.locator('[data-plan-view]').waitFor()

const wos = await table(page, 'planWorkouts')
const on = (d) => wos.filter((w) => w.date === d)
const funDays = ['2027-01-31', '2027-04-04', '2027-12-12']
check('hari lomba santai: 1 sesi "lomba santai", bukan sesi kunci', funDays.every((d) => { const r = on(d).filter((w) => w.kind !== 'strength'); return r.length === 1 && r[0].kind === 'race' && r[0].key === false && /santai/.test(r[0].title) }))
check('lomba santai tanpa strength di H & H-1', funDays.every((d) => { const prev = new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10); return ![...on(d), ...on(prev)].some((w) => w.kind === 'strength') }))
check('lomba santai tanpa fase taper/lomba', funDays.every((d) => !['taper', 'race'].includes(on(d).find((w) => w.kind === 'race').phase)))
check('lomba PB: sesi kunci di fase lomba', ['2027-01-17', '2027-06-12', '2027-10-17'].every((d) => { const r = on(d).find((w) => w.kind === 'race'); return r && r.key && r.phase === 'race' }))
check('program berjalan sampai lomba terakhir (Jekate)', wos.some((w) => w.date > '2027-11-15' && w.kind !== 'strength' && w.kind !== 'race'))
await page.locator('[data-plan-manage]').click()
await page.locator('[data-races]').waitFor()
const badges = await page.locator('[data-races] [data-goal-badge]').evaluateAll((els) => els.map((e) => e.getAttribute('data-goal-badge')))
check('Jadwal: badge PB/Santai per lomba', badges.join(',') === 'pb,fun,fun,pb,pb,fun', badges.join(','))
await shot(page, '02-jadwal')
await page.close()

// ================= B: H-6 Depok (25 Jan 2027) — lomba terdekat santai
const b = await open('2027-01-25T07:00:00+07:00')
await b.locator('[data-home-race]').waitFor()
const homeText = await b.locator('main').innerText()
check('Beranda: chip lomba = lomba terdekat (Depok)', /Depok Running Festival/.test(await b.locator('[data-home-race]').innerText()))
// 11B: prediksi hanya di Lari › Progres (ubin Ringkasan progres)
await b.goto(`${BASE}/#runs/progress`)
await b.waitForFunction(() => /Jakarta International/.test(document.querySelector('[data-key-number="pred"]')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {})
const runsText = await b.locator('[data-key-number="pred"]').innerText()
check('Progres › ubin prediksi: lomba PB berikutnya (JIM), bukan lomba santai', /Prediksi Jakarta International Marathon 10K/i.test(runsText) && !/Prediksi Depok/i.test(runsText) && !/Prediksi Depok/i.test(homeText), runsText.replace(/\n/g, ' | '))
await b.goto(`${BASE}/#dashboard`)
await b.locator('[data-home-race]').waitFor()
await b.goto(`${BASE}/#runs/progress`)
await b.locator('main').getByText(/Prediksi Jakarta International Marathon 10K/i).first().waitFor({ timeout: 8000 }).catch(() => {})
check('Progres: prediksi juga melewati lomba santai', /Prediksi Jakarta International Marathon 10K/i.test(await b.locator('main').innerText()))

await b.goto(`${BASE}/#training/plan`)
await b.locator('[data-plan-view]').waitFor()
const depokId = (await table(b, 'trainingPlans'))[0].races.find((r) => r.name.startsWith('Depok')).id
await b.locator('[data-plan-manage]').click()
await b.locator(`[data-race-link="${depokId}"]`).first().click()
await b.locator(`[data-race-plan="${depokId}"]`).waitFor()
check('halaman lomba santai: badge Santai', (await b.locator('[data-race-plan] h2 [data-goal-badge="fun"]').count()) === 1)
check('acuan = target 45:00, tanpa prediksi', (await b.locator('[data-goal-time]').innerText()) === '45:00' && (await b.locator('[data-race-prediction]').count()) === 0 && /santai/i.test(await b.locator('[data-goal-note]').innerText()))
check('pacing rata tanpa pilihan strategi & tanpa kolom HR', (await b.locator('[data-race-pacing="fun"]').count()) === 1 && (await b.locator('[data-strategy]').count()) === 0 && !/\bHR\b/.test(await b.locator('[data-pace-table] thead').innerText()))
const paces = await b.locator('[data-pace-row] td:nth-child(2)').allInnerTexts()
check('pace rata 9:00/km', paces.length === 5 && paces.every((p) => p === '9:00'), paces.join(' '))
const checks = await b.locator('[data-check]').evaluateAll((els) => els.map((e) => e.getAttribute('data-check')))
check('checklist lari santai (keluarga), tanpa taper (13C: + Hari H)', checks.join(',') === 'family,hday,gear,fuel,warmup' && /Checklist lari santai/i.test(await b.locator('main').innerText()), checks.join(','))
await shot(b, '03-lomba-santai')
await b.close()

// ================= C: setelah Depok (1 Feb 2027) — hasil & tandai lari santai
const c = await open('2027-02-01T07:00:00+07:00')
await seedRuns(c, [['fun-race', '2027-01-31', null, 5, 530, 135]])
await c.reload()
await c.goto(`${BASE}/#training/plan/race/${depokId}`)
await c.locator('[data-race-result]').waitFor()
await c.locator('[data-result-time]').waitFor()
check('hasil: waktu & selisih vs target', /44:/.test(await c.locator('[data-result-time]').innerText()) && /^−/.test(await c.locator('[data-result-vs-goal]').innerText()))
check('hasil: tidak dibandingkan dengan prediksi', /tidak dibandingkan dengan prediksi/.test(await c.locator('[data-race-result]').innerText()))
await c.locator('[data-mark-fun]').click()
await c.locator('[data-marked-fun]').waitFor()
const act = (await table(c, 'activities')).find((a) => a.id === 'fun-race')
check('"Tandai sebagai lari santai" → jenis lari easy', act.runType?.type === 'easy')
await shot(c, '04-hasil-santai')
await c.close()

// ================= D: 360 px
const d = await open('2027-01-25T07:00:00+07:00', { width: 360, height: 780 })
await d.goto(`${BASE}/#training/plan/race/${depokId}`)
await d.locator('[data-race-plan]').waitFor()
check('360 px: halaman lomba santai tanpa scroll horizontal', await d.evaluate(() => document.documentElement.scrollWidth <= 360))
await d.goto(`${BASE}/#training/plan`)
await d.locator('[data-plan-view]').waitFor()
check('360 px: Jadwal dengan badge tanpa scroll horizontal', await d.evaluate(() => document.documentElement.scrollWidth <= 360))
await shot(d, '05-jadwal-360')
await d.close()

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
