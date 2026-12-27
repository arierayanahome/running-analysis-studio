/**
 * Uji end-to-end Phase 9 tahap 8F (pemulihan setelah lomba) — Pixel 7 + 360 px.
 * BTN 5K Kejar PB 17 Jan 2027: H+1, H+3 (nyeri betis), H+8 (syarat terpenuhi). Depok 5K santai 31 Jan: H+1.
 * Data sintetis disuntik ke IndexedDB. Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/recovery-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/recovery'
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
const put = (page, stores) => page.evaluate((stores) => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(Object.keys(stores), 'readwrite')
    for (const [name, rows] of Object.entries(stores)) for (const row of rows) tx.objectStore(name).put(row)
    tx.oncomplete = () => { db.close(); res() }
  }
}), stores)
const getAll = (page, name) => page.evaluate((name) => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => { const q = r.result.transaction(name).objectStore(name).getAll(); q.onsuccess = () => { r.result.close(); res(q.result) } }
}), name)
const act = (id, date, km, sec, type) => ({ id, source: 'gpx', dedupeKey: id, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: km, movingSec: sec, elapsedSec: sec + 10, elevationGainM: 0, avgHr: 150, maxHr: 170, importedAt: 1, runType: type ? { type, confirmedAt: 1 } : undefined })
const ci = (date, o = {}) => ({ id: `checkin-${date}`, date, sleepHours: 7, sleepQuality: 3, fatigue: 2, soreness: 2, pain: [], notes: '', createdAt: 1, updatedAt: 1, ...o })
const wo = (date, kind, title, km, phase = 'recovery', key = false) => ({ id: `rv-${date}-${kind}`, planId: 'p-rv', date, week: date, phase, kind, title, distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '', key, strengthTemplateId: null, status: 'planned' })
const shot = (p, n) => p.screenshot({ path: `${outDir}/${n}.png`, fullPage: true })

// ================= A: H+1 BTN (18 Jan 2027)
const a = await open('2027-01-18T07:00:00+07:00')
await put(a, {
  trainingPlans: [{ id: 'p-rv', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [
    { id: 'btn', name: 'BTN Run', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' },
    { id: 'depok', name: 'Depok Running Festival', date: '2027-01-31', distanceKm: 5, targetSec: 2700, goal: 'fun' },
    { id: 'jim', name: 'JIM 10K', date: '2027-06-12', distanceKm: 10, targetSec: 3600, goal: 'pb' },
  ], settings: { runDays: [1, 3, 5, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 4, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] }],
  planWorkouts: [wo('2027-01-17', 'race', 'BTN Run', 5, 'race', true), wo('2027-01-19', 'easy', 'Easy run', 4), wo('2027-01-20', 'quality', 'Tempo 3×1 km', 6, 'build', true), wo('2027-01-21', 'easy', 'Easy run', 5), wo('2027-01-23', 'long', 'Long run', 10, 'build', true), wo('2027-01-31', 'race', 'Depok Running Festival (santai)', 5, 'build')],
  activities: [act('btn-race', '2027-01-17', 5, 1780, 'race'), act('pre-1', '2027-01-12', 6, 2520, 'easy')],
})
await a.reload()
await a.locator('[data-home-recovery]').waitFor()
const card = a.locator('[data-home-recovery]')
check('Beranda H+1: review lomba (13C: 29:50 · −0:10) di atas kartu pemulihan', (await card.getAttribute('data-day')) === '1' && /29:50 · −0:10 dari target/.test(await a.locator('[data-home-race-review]').innerText()) && /Pemulihan BTN Run/.test(await card.innerText()) && /H\+1 dari ±4 hari/.test(await card.innerText()))
check('H+1: tahap istirahat / jalan kaki', (await card.getAttribute('data-home-recovery')) === 'rest' && /Istirahat/.test(await card.locator('[data-recovery-stage]').innerText()))
// Paket R: satu kartu Status lomba — pemulihan lalu hasil lomba, di atas kalender
check('urutan: kartu Status lomba (pemulihan lalu hasil lomba), di atas kalender', await a.evaluate(() => { const st = document.querySelector('[data-race-status]'); const r = document.querySelector('[data-home-recovery]'); const d = document.querySelector('[data-home-race-done]'); if (!st?.contains(r) || !st.contains(d)) return false; if (d.getBoundingClientRect().top < r.getBoundingClientRect().top) return false; return r.getBoundingClientRect().top < document.querySelector('[data-calendar]').getBoundingClientRect().top }))
await tapMenu(a, '[data-insight-icon]')
await a.locator('[data-insight-sheet]').waitFor()
const ins = await a.locator('[data-insight]').evaluateAll((els) => els.map((e) => e.getAttribute('data-insight')))
check('insight: sesi berat di masa pemulihan (tempo 20 Jan), long run 23 Jan tidak', ins.includes('recovery-hard') && /Tempo 3×1 km \(20 Jan\)/.test(await a.locator('[data-insight="recovery-hard"]').innerText()) && !/Long run/.test(await a.locator('[data-insight="recovery-hard"]').innerText()), ins.join(','))
await a.keyboard.press('Escape')
await shot(a, '01-beranda-h1')
await a.locator('[data-recovery-checkin]').click()
await a.getByRole('dialog').waitFor()
check('tombol check-in H+1 membuka form check-in', (await a.getByRole('dialog').count()) === 1)
await a.goto(`${BASE}/#training/plan/race/btn`)
await a.locator('[data-race-recovery]').waitFor()
check('halaman lomba: bagian Pemulihan + H+1 tanpa check-in', (await a.locator('[data-post-day="1"]').getAttribute('data-pain')) === 'none' && /tanpa check-in/.test(await a.locator('[data-post-day="1"]').innerText()) && /belum/.test(await a.locator('[data-post-day="2"]').innerText()))
check('syarat kembali: masa pemulihan belum, keputusan "belum"', (await a.locator('[data-return-check="window"]').getAttribute('data-status')) === 'no' && (await a.locator('[data-return-ready]').getAttribute('data-return-ready')) === 'false')
await a.close()

// ================= B: H+3 (20 Jan) — nyeri betis 3/10, tempo hari ini
const b = await open('2027-01-20T07:00:00+07:00')
await put(b, { checkins: [ci('2027-01-18', { fatigue: 4, soreness: 4 }), ci('2027-01-20', { pain: [{ area: 'calf', side: 'R', score: 3 }] })] })
await b.reload()
await b.locator('[data-home-recovery]').waitFor()
check('H+3: tahap easy pendek', (await b.locator('[data-home-recovery]').getAttribute('data-home-recovery')) === 'easy-short' && (await b.locator('[data-recovery-checkin]').count()) === 0)
await tapMenu(b, '[data-insight-icon]')
await b.locator('[data-insight-sheet]').waitFor()
const insB = await b.locator('[data-insight]').evaluateAll((els) => els.map((e) => e.getAttribute('data-insight')))
check('insight nyeri setelah lomba (tanpa diagnosis)', insB.includes('recovery-pain') && /Betis kanan 3\/10/i.test(await b.locator('[data-insight="recovery-pain"]').innerText()) && /tidak mendiagnosis/.test(await b.locator('[data-insight="recovery-pain"]').innerText()), insB.join(','))
await b.keyboard.press('Escape')
const sug = b.locator('[data-adjust-suggestion]')
check('Latihan hari ini: tempo disarankan jadi easy karena pemulihan', (await sug.getAttribute('data-adjust-suggestion')) === 'easy' && /Pemulihan BTN Run \(H\+3 dari ±4 hari\)/.test(await sug.innerText()))
await b.locator('[data-adjust-apply]').click()
await b.locator('[data-adjust-decision="applied"]').waitFor()
const wq = (await getAll(b, 'planWorkouts')).find((w) => w.id === 'rv-2027-01-20-quality')
check('"Pakai saran" tersimpan, rencana awal tidak ditimpa', wq.adjustment?.decision === 'applied' && wq.adjustment.to === 'easy' && wq.kind === 'quality')
await tapMenu(b, '[data-insight-icon]')
await b.locator('[data-insight-sheet]').waitFor()
check('insight sesi berat hilang setelah diputuskan', (await b.locator('[data-insight="recovery-hard"]').count()) === 0)
await b.keyboard.press('Escape')
await b.goto(`${BASE}/#training/plan/race/btn`)
await b.locator('[data-race-recovery]').waitFor()
check('halaman lomba: H+1 tanpa nyeri, H+2 tanpa check-in, H+3 nyeri 3/10', (await b.locator('[data-post-day]').evaluateAll((els) => els.map((e) => e.getAttribute('data-pain')).join(','))) === '0,none,3')
check('syarat: nyeri → belum, lelah/pegal 4 → belum', (await b.locator('[data-return-check="pain"]').getAttribute('data-status')) === 'no' && (await b.locator('[data-return-check="fatigue"]').getAttribute('data-status')) === 'no')
await shot(b, '02-lomba-h3')
await b.close()

// ================= C2: H+6 tanpa check-in baru → belum bisa dinilai, tanpa klaim aman
const c2 = await open('2027-01-23T07:00:00+07:00')
await c2.goto(`${BASE}/#training/plan/race/btn`)
await c2.locator('[data-race-recovery]').waitFor()
check('H+6 tanpa check-in 3 hari terakhir → "belum bisa dinilai" atau belum, tidak pernah "aman"', (await c2.locator('[data-return-ready]').getAttribute('data-return-ready')) !== 'true')
await c2.close()

// ================= C: H+8 (25 Jan) — semua syarat terpenuhi
const c = await open('2027-01-25T07:00:00+07:00')
await put(c, { checkins: [ci('2027-01-23'), ci('2027-01-24'), ci('2027-01-25')], activities: [act('easy-after', '2027-01-21', 5, 2150, 'easy')] })
await c.reload()
await c.goto(`${BASE}/#training/plan/race/btn`)
await c.locator('[data-race-recovery]').waitFor()
check('H+8: semua syarat terpenuhi → boleh kembali ke sesi kunci', (await c.locator('[data-return-check][data-status="ok"]').count()) === 4 && (await c.locator('[data-return-ready]').getAttribute('data-return-ready')) === 'true')
await c.goto(`${BASE}/`)
await c.locator('[data-home-readiness]').waitFor()
await c.waitForTimeout(400)
check('Beranda H+8: kartu pemulihan hilang setelah syarat terpenuhi', (await c.locator('[data-home-recovery]').count()) === 0)
await shot(c, '03-lomba-h8')
await c.close()

// ================= D: H+1 Depok (santai)
const d = await open('2027-02-01T07:00:00+07:00')
await put(d, { activities: [act('depok-race', '2027-01-31', 5, 2650)] })
await d.reload()
await d.locator('[data-home-recovery]').waitFor()
check('lomba santai: pemulihan pendek (±1 hari), tahap santai', /Pemulihan Depok Running Festival/.test(await d.locator('[data-home-recovery]').innerText()) && /H\+1 dari ±1 hari · lomba santai/.test(await d.locator('[data-home-recovery]').innerText()) && (await d.locator('[data-home-recovery]').getAttribute('data-home-recovery')) === 'easy-short')
await tapMenu(d, '[data-insight-icon]')
await d.locator('[data-insight-sheet]').waitFor()
check('lomba santai: tanpa peringatan sesi berat', (await d.locator('[data-insight="recovery-hard"]').count()) === 0)
await d.close()

// ================= E: 360 px
const e = await open('2027-01-18T07:00:00+07:00', { width: 360, height: 780 })
await e.locator('[data-home-recovery]').waitFor()
check('360 px Beranda: tanpa scroll horizontal', await e.evaluate(() => document.documentElement.scrollWidth <= 360))
await e.goto(`${BASE}/#training/plan/race/btn`)
await e.locator('[data-race-recovery]').waitFor()
check('360 px halaman lomba: tanpa scroll horizontal', await e.evaluate(() => document.documentElement.scrollWidth <= 360))
await shot(e, '04-lomba-360')
await e.close()

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
