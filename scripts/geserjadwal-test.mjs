/**
 * Uji end-to-end geser sesi Jadwal (0.11.35) — Pixel 7, sentuhan sungguhan lewat CDP, data sintetis.
 * Kasus dari HP pengguna: long run Minggu digeser ke Jumat → baris Minggu hilang dari daftar.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/geserjadwal-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/geserjadwal')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

// hari ini Jumat 1 Jan 2027; Senin/Kamis/Sabtu istirahat (diubah), Jumat strength, Minggu long run
const W = (id, date, kind, title, km, rest = false) => {
  const base = { date, kind, title, distanceKm: km, durationMin: null, paceSec: null, effort: 'Santai', description: '', key: kind === 'long', strengthTemplateId: kind === 'strength' ? 'hip-leg' : null }
  return { ...base, id, planId: 'pp', week: '2026-12-28', phase: 'base', status: 'planned', ...(rest ? { title: 'Istirahat', distanceKm: null, edit: { original: base, reason: 'manual', rest: true, at: 1 } } : {}) }
}
const workouts = [
  W('mon', '2026-12-28', 'easy', 'Easy run', 4, true),
  W('tue', '2026-12-29', 'strides', 'Easy + strides', 4.5),
  W('wed', '2026-12-30', 'easy', 'Easy run', 4.5),
  W('thu', '2026-12-31', 'easy', 'Easy run', 4, true),
  W('fri', '2027-01-01', 'strength', 'Strength', null),
  W('sat', '2027-01-02', 'easy', 'Easy run', 4, true),
  W('sun', '2027-01-03', 'long', 'Long run', 8.5),
]
const run = (id, date, km) => ({ id, source: 'strava', dedupeKey: id, name: `Lari ${id}`, sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: km, movingSec: km * 400, elapsedSec: km * 400, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 1, checkedAt: 1 })
const plan = { id: 'pp', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-28', races: [{ id: 'r1', name: 'Lomba Uji', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }], settings: { runDays: [1, 2, 6], longRunDay: 6, strengthPerWeek: 1, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: ['2026-12-28'], holds: [] }

const browser = await chromium.launch()
const errors = []
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2027-01-01T17:57:00+07:00'))
page.on('pageerror', (e) => errors.push(String(e)))
const cdp = await context.newCDPSession(page)

const seed = (acts) =>
  page.evaluate(({ plan, workouts, acts }) => new Promise((res) => {
    const r = indexedDB.open('running-analysis-studio')
    r.onsuccess = () => {
      const db = r.result
      const tx = db.transaction(['activities', 'trainingPlans', 'planWorkouts'], 'readwrite')
      for (const s of ['activities', 'planWorkouts']) tx.objectStore(s).clear()
      tx.objectStore('trainingPlans').put(plan)
      workouts.forEach((w) => tx.objectStore('planWorkouts').put(w))
      acts.forEach((a) => tx.objectStore('activities').put(a))
      tx.oncomplete = () => { db.close(); res() }
    }
  }), { plan, workouts, acts })
const dates = () => page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => { const q = r.result.transaction('planWorkouts').objectStore('planWorkouts').getAll(); q.onsuccess = () => { r.result.close(); res(Object.fromEntries(q.result.map((w) => [w.id, w.date.slice(5)]))) } }
}))
const fresh = async (acts = [run('a', '2026-12-29', 7), run('b', '2026-12-30', 7)]) => {
  await page.goto(`${BASE}/#training/plan`)
  await page.waitForTimeout(500)
  await seed(acts)
  await page.reload()
  await page.locator('[data-compact-row="sun"]').waitFor()
  await page.waitForTimeout(300)
}
const list = () => page.locator('[data-days] > li').evaluateAll((ls) => ls.map((l) => `${l.dataset.dropDay?.slice(5)} ${l.innerText.replace(/\s+/g, ' ')}`))
const shownDays = () => page.locator('[data-days] > li').evaluateAll((ls) => [...new Set(ls.map((l) => l.dataset.dropDay))].length)
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
/** tahan baris `id`, geser ke baris tanggal `day`, lepas */
const dragTo = async (id, day, during) => {
  const from = page.locator(`[data-compact-row="${id}"]`)
  await from.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(200)
  const a = await from.boundingBox()
  const x = a.x + a.width / 2
  let y = a.y + a.height / 2
  await touch('touchStart', x, y)
  await page.waitForTimeout(500)
  // arahkan jari ke tujuan; ukur ulang karena halaman bisa bergulir
  for (let k = 0; k < 40; k++) {
    const b = await page.locator(`[data-drop-day="${day}"]`).first().boundingBox()
    const d = b.y + b.height / 2 - y
    if (Math.abs(d) < 3 && k > 2) break
    y += Math.max(-25, Math.min(25, d))
    await touch('touchMove', x, y)
    await page.waitForTimeout(25)
  }
  if (during) await during()
  await touch('touchEnd', x, y)
  await page.waitForTimeout(500)
}

// ---------- A. kasus pengguna: long run Minggu → Jumat
await fresh()
check('awal: 7 hari tampil', (await shownDays()) === 7)
await dragTo('sun', '2027-01-01', () => page.screenshot({ path: `${outDir}/a-geser.png` }))
let d = await dates()
check('long run pindah ke Jumat, sesi lain tidak berubah', d.sun === '01-01' && d.fri === '01-01' && d.sat === '01-02', JSON.stringify(d))
check('sesudah geser: 7 hari tetap tampil', (await shownDays()) === 7, (await list()).join(' | '))
const last = (await list()).at(-1)
check('Minggu tampil sebagai hari istirahat', /^01-03 MIN 3 Istirahat/.test(last), last)
await page.screenshot({ path: `${outDir}/a-sesudah.png` })

// ---------- B. geser kembali & Urungkan
await dragTo('sun', '2027-01-03')
d = await dates()
check('bisa digeser balik ke Minggu', d.sun === '01-03', JSON.stringify(d))
await dragTo('sun', '2027-01-01')
await page.locator('[data-drag-undo] button').click()
await page.waitForTimeout(400)
check('Urungkan mengembalikan ke Minggu', (await dates()).sun === '01-03')

// ---------- C. pindah ke hari istirahat: baris Istirahat tidak tampil bersama sesi
await fresh()
await dragTo('fri', '2027-01-02')
const sat = (await list()).filter((t) => t.startsWith('01-02'))
check('Sabtu hanya berisi strength, tanpa baris Istirahat', (await dates()).fri === '01-02' && sat.length === 1 && /Strength/.test(sat[0]), sat.join(' | '))
check('7 hari tetap tampil (Jumat jadi istirahat)', (await shownDays()) === 7)

// ---------- D. sudah dijalani (lari tercatat di hari baru)
await fresh()
await dragTo('sun', '2027-01-01')
await page.evaluate((a) => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => { const tx = r.result.transaction('activities', 'readwrite'); tx.objectStore('activities').put(a); tx.oncomplete = () => { r.result.close(); res() } }
}), run('c', '2027-01-01', 11.3))
await page.reload()
await page.locator('[data-compact-row="sun"][data-badge="done"]').waitFor()
check('sudah dijalani di hari baru: Selesai, 7 hari tetap tampil', (await shownDays()) === 7)
await page.screenshot({ path: `${outDir}/d.png` })

// ---------- F. 0.11.36: hari kosong diketuk → tambah easy run, lalu hapus
const sunday = page.locator('[data-add-session="2027-01-03"]')
await sunday.click()
await page.locator('[data-edit-sheet="add"]').waitFor()
await page.waitForTimeout(400)
check('layar Tambah sesi: Easy terpilih, jarak terisi, tanpa pilihan Istirahat', (await page.locator('[data-edit-kind="easy"]').getAttribute('aria-checked')) === 'true' && (await page.getByLabel('Jarak sesi').inputValue()) === '4,5' && (await page.locator('[data-edit-kind="rest"]').count()) === 0)
await page.screenshot({ path: `${outDir}/f-tambah.png` })
await page.getByLabel('Jarak sesi').fill('5')
await page.locator('[data-edit-save]').click()
await page.locator('[data-edit-sheet]').waitFor({ state: 'detached' })
await page.waitForTimeout(400)
const added = page.locator('[data-drop-day="2027-01-03"] [data-compact-row]')
check('Minggu berisi Easy run 5 km', /Easy run · 5 km/.test(await added.innerText()), (await added.innerText()).replace(/\s+/g, ' '))
await page.screenshot({ path: `${outDir}/f-sesudah.png` })
await page.reload()
await added.waitFor()
check('tetap ada setelah dimuat ulang', true)
await added.click()
await page.locator('[data-day-sheet] [data-edit-open]').click()
await page.locator('[data-edit-delete]').click()
await sunday.waitFor()
check('Hapus sesi → Minggu kosong lagi, sesi lain utuh', Object.keys(await dates()).length === 7)
check('hari kosong yang sudah lewat tidak bisa diketuk', (await page.locator('[data-add-session]:not([disabled])').evaluateAll((e) => e.every((x) => x.dataset.addSession >= '2027-01-01'))))

// ---------- E. header ringkas: tombol menu tidak terpotong
await page.evaluate(() => window.scrollTo(0, 400))
await page.waitForTimeout(400)
const h = await page.evaluate(() => {
  const head = document.querySelector('[data-app-header]').getBoundingClientRect()
  const b = document.querySelector('[data-header-menu]').getBoundingClientRect()
  return { top: b.top, bottom: b.bottom, headBottom: head.bottom, headTop: Math.max(0, head.top) }
})
check('tombol menu utuh di header ringkas', h.top >= 7 && h.bottom <= h.headBottom, JSON.stringify(h))
await page.screenshot({ path: `${outDir}/e.png` })

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lolos`)
process.exit(ok === results.length ? 0 : 1)
