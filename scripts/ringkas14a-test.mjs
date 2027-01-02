/**
 * Uji end-to-end Paket A (tampilan Ringkas | Lengkap) — Pixel 7.
 * Data sintetis disuntik ke IndexedDB. Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ringkas14a-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/ringkas14a'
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

async function open(clock) {
  const page = await context.newPage()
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
const clear = (page) => page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction([...db.objectStoreNames], 'readwrite')
    for (const n of db.objectStoreNames) tx.objectStore(n).clear()
    tx.oncomplete = () => { db.close(); res() }
  }
}))
const act = (id, date, km, sec) => ({ id, source: 'gpx', dedupeKey: id, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: km, movingSec: sec, elapsedSec: sec + 10, elevationGainM: 0, avgHr: 150, maxHr: 170, importedAt: 1 })
const wo = (date, kind, title, km, o = {}) => ({ id: `r-${date}-${kind}`, planId: 'p-r', date, week: o.week ?? '2026-12-21', phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: [400, 440], effort: 'santai', description: 'Lari pelan.', key: false, strengthTemplateId: null, status: 'planned', ...o })
const shotEl = async (p, sel, n) => { await p.locator(sel).first().scrollIntoViewIfNeeded(); await p.screenshot({ path: `${outDir}/${n}.png` }) }

// ================= A: program aktif, Kamis 24 Des 2026
const a = await open('2026-12-24T07:00:00+07:00')
await put(a, {
  trainingPlans: [{ id: 'p-r', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [
    { id: 'btn', name: 'BTN 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' },
  ], settings: { runDays: [1, 3, 4, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 15, longestKm: 8, runsPerWeek: 4, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] }],
  planWorkouts: [
    wo('2026-12-14', 'easy', 'Lari santai', 4, { week: '2026-12-14' }),
    wo('2026-12-21', 'easy', 'Lari santai', 5),
    wo('2026-12-23', 'quality', 'Tempo', 6),
    wo('2026-12-24', 'easy', 'Lari santai', 5),
    wo('2026-12-27', 'long', 'Long run', 8, { edit: { original: { date: '2026-12-26', kind: 'long', title: 'Long run', distanceKm: 8, durationMin: null, paceSec: [400, 440], effort: 'santai', description: '', key: false, strengthTemplateId: null }, reason: 'moved', rest: false, at: 1 } }),
    wo('2026-12-22', 'easy', 'Lari santai', 3, { status: 'skipped', skip: { reason: 'sick', note: '' } }),
    wo('2026-12-28', 'easy', 'Lari santai', 5, { week: '2026-12-28' }),
  ],
  activities: [act('r1', '2026-12-21', 5.2, 1900)],
  settings: [{ id: 'raceCalendar', key: 'raceCalendar', value: [
    { id: 'c-depok', name: 'Depok 5K', date: '2027-01-31', distanceKm: 5, registered: false, createdAt: 1 },
    { id: 'c-btn', name: 'BTN 5K', date: '2027-01-17', distanceKm: 5, registered: true, createdAt: 1 },
  ] }],
})
await a.reload()
await a.locator('[data-home-readiness]').waitFor()
check('default: Lengkap', (await a.locator('[data-home-view="full"]').count()) === 1 && (await a.locator('[data-view-switch="Beranda"] [data-view="full"]').getAttribute('aria-selected')) === 'true')
const fullCards = await a.locator('[data-home-view="full"] > *').count()
check('Lengkap tetap berisi kartu tata letak', fullCards >= 5, `${fullCards} anak`)
await tapMenu(a, '[data-view-switch="Beranda"] [data-view="compact"]')
await a.locator('[data-home-view="compact"]').waitFor()
check('switch → Ringkas', (await a.locator('[data-home-view="full"]').count()) === 0)
// 15H: deretan chip lomba dihapus dari Ringkas — lomba berikutnya tampil di Status lomba
check('15H: tanpa deretan chip lomba', (await a.locator('[data-ringkas-chip]').count()) === 0)
check('15I: Ringkas tanpa Status lomba (lomba berikutnya di kartu minggu)', (await a.locator('[data-race-status]').count()) === 0)
check('15H: Zona HR 30 hari ada di Ringkas', (await a.locator('[data-home-view="compact"] [data-zones-mini]').count()) === 1)
const label = await a.locator('[data-ringkas-week-label]').textContent()
check('label minggu: 2/3 · Dasar', /Minggu 2\/3/.test(label) && /Dasar/.test(label), label)
check('hari ke lomba utama', /24 hari ke BTN 5K/.test(await a.locator('[data-ringkas-week-race]').textContent()))
const st = await a.locator('[data-ringkas-day]').evaluateAll((els) => els.map((e) => e.getAttribute('data-status')))
check('status 7 hari', st.join(',') === 'done,skipped,missed,planned,rest,rest,planned', st.join(','))
check('hari ini ditandai', (await a.locator('[data-ringkas-day="2026-12-24"]').getAttribute('data-today')) === '1')
const km = (await a.locator('[data-ringkas-tile="km"] [data-ringkas-value]').textContent()).replace(/\s+/g, ' ')
const ss = (await a.locator('[data-ringkas-tile="sessions"] [data-ringkas-value]').textContent()).replace(/\s+/g, ' ')
// 15P tahap 2: penilaian minggu hanya MENGUSULKAN (27 → 25) — rencana belum berubah sebelum "Pakai", Beranda = Jadwal
check('kotak km: aktual / rencana (usulan belum dipakai)', km === '5,2 / 27', km)
check('kotak sesi: selesai / rencana', ss === '1 / 5', ss)
check('15I: 3 kotak bercincin (km · sesi · disiplin)', (await a.locator('[data-ringkas-tile] svg').count()) === 3 && /^\d+$/.test((await a.locator('[data-ringkas-tile="discipline"] [data-ringkas-value]').textContent()).trim()))
await a.screenshot({ path: `${outDir}/01-ringkas.png`, fullPage: true })
await a.locator('[data-ringkas-day="2026-12-23"]').click()
await a.locator('[data-day-sheet="2026-12-23"]').waitFor({ timeout: 3000 }).catch(() => {}) // 0.11.60: kode lembar bisa baru diambil
check('tap hari → DaySheet', await a.locator('[data-day-sheet="2026-12-23"]').isVisible())
await a.keyboard.press('Escape')
await a.locator('[data-day-sheet]').waitFor({ state: 'detached' }).catch(() => {})
await a.reload()
await a.locator('[data-home-readiness]').waitFor()
check('pilihan Ringkas tetap setelah reload', (await a.locator('[data-home-view="compact"]').count()) === 1)
await a.locator('[data-ringkas-full]').click()
await a.locator('[data-home-view="full"]').waitFor()
check('Lihat statistik lengkap → Lengkap', (await a.locator('[data-home-view="compact"]').count()) === 0)
// tidak ada data yang hilang: kartu volume minggu ini sama
const volTxt = await a.locator('[data-home-view="full"]').textContent()
check('Lengkap memuat angka minggu yang sama (5,2 km)', /5,2/.test(volTxt))

// ---- Jadwal Ringkas
await a.goto(`${BASE}/#training/plan`)
await a.locator('[data-days-view="compact"]').waitFor()
check('Jadwal selalu ringkas, tanpa switch Ringkas/Lengkap (Paket G)', (await a.locator('[data-view-switch="Jadwal"]').count()) === 0)
const badges = await a.locator('[data-compact-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-badge')))
check('badge per baris', badges.join(',') === 'done,skipped,missed,today,moved', badges.join(','))
const rows = await a.locator('[data-compact-row]').allTextContents()
check('Dilewati · Sakit', rows.some((t) => /Dilewati · Sakit/.test(t)))
check('Selesai + km aktual, hari benar', /^SEN21/.test(rows[0]) && /Aktual 5,2 km/.test(rows[0]) && /Selesai/.test(rows[0]), rows[0])
check('Dipindah dari Sabtu', (await a.locator('[data-compact-note]').textContent()).includes('Dipindah dari Sabtu'))
await shotEl(a, '[data-days-view="compact"]', '02-jadwal-ringkas')
await a.locator('[data-compact-row="r-2026-12-24-easy"]').click()
check('tap baris → popup kartu lengkap (Paket G)', (await a.locator('[data-day-sheet="r-2026-12-24-easy"] [data-workout]').count()) === 1)
await a.locator('[data-day-sheet] [data-edit-open]').click()
check('Ubah: popup ditutup, sheet edit terbuka', (await a.locator('[data-day-sheet]').count()) === 0 && (await a.getByRole('dialog').isVisible()))
await a.keyboard.press('Escape')

// ---- angka Ringkas = Jadwal setelah volume ditahan
const vol = await a.locator('[data-week-volume]').first().textContent()
const planKm = vol.match(/Rencana ([\d,]+) km/)?.[1]
await a.goto(`${BASE}/`)
await tapMenu(a, '[data-view-switch="Beranda"] [data-view="compact"]')
const km2 = (await a.locator('[data-ringkas-tile="km"] [data-ringkas-value]').textContent()).replace(/\s+/g, ' ')
check('kotak km Ringkas = "Rencana" Jadwal', km2 === `5,2 / ${planKm}`, `${km2} vs ${vol}`)
await tapMenu(a, '[data-view-switch="Beranda"] [data-view="full"]')
await a.locator('[data-home-view="full"]').waitFor()

// ---- backup memuat pilihan tampilan
const backupHas = await a.evaluate(async () => {
  const r = await new Promise((res) => { const o = indexedDB.open('running-analysis-studio'); o.onsuccess = () => res(o.result) })
  const get = (k) => new Promise((res) => { const q = r.transaction('settings').objectStore('settings').get(k); q.onsuccess = () => res(q.result?.value) })
  const v = [await get('homeView')]
  r.close()
  return v.join(',')
})
check('15I: pilihan tampilan tidak disimpan ke database (hanya sesi; dibuka lagi = Ringkas)', backupHas === '' && (await a.evaluate(() => sessionStorage.getItem('rt40-home-view'))) === 'full', backupHas)
await a.close()

// ================= B: tanpa program
const b = await open('2026-12-24T07:00:00+07:00')
await clear(b)
await put(b, { activities: [act('n1', '2026-12-22', 4, 1600), act('n2', '2026-12-24', 3, 1200)], settings: [] })
await b.evaluate(() => sessionStorage.setItem('rt40-home-view', 'compact'))
await b.reload()
await b.locator('[data-home-view="compact"]').waitFor()
check('tanpa program: label "Minggu ini"', (await b.locator('[data-ringkas-week-label]').textContent()) === 'Minggu ini')
const nst = await b.locator('[data-ringkas-day]').evaluateAll((els) => els.map((e) => e.getAttribute('data-status')))
check('tanpa program: hanya hari lari, tanpa "terlewat"', nst.join(',') === 'none,done,none,done,none,none,none', nst.join(','))
check('tanpa program: tanpa cincin/target', (await b.locator('[data-ringkas-tile] svg').count()) === 0)
const nk = (await b.locator('[data-ringkas-tile="km"] [data-ringkas-value]').textContent()).replace(/\s+/g, ' ')
const nr = (await b.locator('[data-ringkas-tile="sessions"] [data-ringkas-value]').textContent()).replace(/\s+/g, ' ')
check('tanpa program: km & jumlah lari', nk === '7 km' && nr === '2 lari', `${nk} · ${nr}`)
check('tanpa lomba: ajakan Jadwal lomba', (await b.locator('[data-ringkas-norace]').count()) === 1)
await b.screenshot({ path: `${outDir}/03-tanpa-program.png`, fullPage: true })
await b.close()

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
