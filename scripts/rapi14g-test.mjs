/**
 * Uji end-to-end Paket G (grafik Riwayat, Jadwal ringkas + popup, Strength + popup, menu menempel) — Pixel 7.
 * Data sintetis disuntik ke IndexedDB. Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/rapi14g-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/rapi14g'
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
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-24T07:00:00+07:00'))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()

const put = (stores) => page.evaluate((stores) => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(Object.keys(stores), 'readwrite')
    for (const [name, rows] of Object.entries(stores)) for (const row of rows) tx.objectStore(name).put(row)
    tx.oncomplete = () => { db.close(); res() }
  }
}), stores)
const del = (store, key) => page.evaluate(([store, key]) => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => { const tx = r.result.transaction(store, 'readwrite'); tx.objectStore(store).delete(key); tx.oncomplete = () => { r.result.close(); res() } }
}), [store, key])
const act = (id, date, km) => ({ id, source: 'gpx', dedupeKey: id, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: km, movingSec: km * 400, elapsedSec: km * 400 + 20, elevationGainM: 10, avgHr: 150, maxHr: 170, importedAt: 1 })

// Senin/Rabu 5 km, Sabtu 10 km — 1 Sep s.d. 23 Des 2026
const acts = []
for (let t = Date.parse('2026-09-01T00:00:00Z'); t <= Date.parse('2026-12-23T00:00:00Z'); t += 86_400_000) {
  const d = new Date(t)
  if ([1, 3, 6].includes(d.getUTCDay())) { const date = d.toISOString().slice(0, 10); acts.push(act(`r-${date}`, date, d.getUTCDay() === 6 ? 10 : 5)) }
}
const wo = (date, kind, title, km, o = {}) => ({ id: `g-${date}-${kind}`, planId: 'p-g', date, week: o.week ?? '2026-12-21', phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: [420, 460], effort: 'santai', description: 'Lari pelan.', key: false, strengthTemplateId: null, status: 'planned', ...o })
await put({
  activities: acts,
  trainingPlans: [{ id: 'p-g', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-21', races: [{ id: 'g5', name: 'Lomba Uji 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }], settings: { runDays: [1, 3, 6], longRunDay: 6, strengthPerWeek: 1, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 15, longestKm: 8, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] }],
  planWorkouts: [
    wo('2026-12-21', 'easy', 'Easy run', 5),
    wo('2026-12-22', 'strength', 'Strength', null, { strengthTemplateId: 'beginner-bw' }),
    wo('2026-12-23', 'easy', 'Easy run', 5),
    wo('2026-12-24', 'quality', 'Tempo', 6),
    wo('2026-12-26', 'long', 'Long run', 8),
  ],
})
await page.reload()
await page.locator('[data-home-readiness]').waitFor()

// 1) Riwayat + grafik
await page.goto(`${BASE}/#runs/history`)
const chart = page.locator('[data-history-chart]')
await chart.waitFor()
check('grafik di atas Riwayat, bawaan Bulan', (await chart.getAttribute('data-history-chart')) === 'month')
const bars = () => page.locator('[data-history-bar]')
check('Bulan: 12 batang, terakhir Des 2026 terpilih', (await bars().count()) === 12 && (await page.locator('[data-history-pick]').getAttribute('data-history-pick')) === '2026-12')
const decKm = acts.filter((a) => a.date.startsWith('2026-12')).reduce((t, a) => t + a.distanceKm, 0)
check('angka Des = jumlah lari Des', (await page.locator('[data-history-km]').innerText()).startsWith(decKm.toLocaleString('id-ID')), `${await page.locator('[data-history-km]').innerText()} vs ${decKm}`)
check('meta: jumlah lari + pace + vs bulan lalu', /\d+ lari · rata-rata 6:40 \/km/.test(await page.locator('[data-history-meta]').innerText()) && /vs bulan lalu/.test(await page.locator('[data-history-meta]').innerText()), await page.locator('[data-history-meta]').innerText())
check('bulan tanpa lari = 0 km (Jan)', /0 km/.test(await page.locator('[data-history-bar="2026-01"]').getAttribute('aria-label')))
await page.locator('[data-history-bar="2026-10"]').click()
check('ketuk batang → angka Okt 2026', /Okt 2026/.test(await page.locator('[data-history-pick]').innerText()))
await page.screenshot({ path: `${outDir}/01-riwayat-bulan.png` })
await page.locator('[data-history-period="week"]').click()
check('Minggu: 12 batang, berakhir 21 Des', (await bars().count()) === 12 && (await page.locator('[data-history-pick]').getAttribute('data-history-pick')) === '2026-12-21')
await page.locator('[data-history-period="semester"]').click()
check('Semester: mulai dari data pertama (Jul–Des 2026)', (await bars().count()) === 1 && /Jul–Des 2026/.test(await page.locator('[data-history-pick]').innerText()))
await page.locator('[data-history-period="year"]').click()
check('Tahun: 2026', (await bars().count()) === 1 && /2026/.test(await page.locator('[data-history-pick]').innerText()))
await page.reload()
await chart.waitFor()
check('pilihan periode diingat', (await chart.getAttribute('data-history-chart')) === 'year')
await page.locator('[data-history-period="month"]').click()

// 2) Menu Lari menempel, format sama dengan Latihan
const navBox = async () => (await page.locator('[data-subnav]').first().boundingBox())
const hdrH = async () => (await page.locator('[data-app-header]').boundingBox()).height
await page.mouse.wheel(0, 1500)
await page.waitForTimeout(400)
const lariNav = await navBox()
check('Lari: menu menempel di bawah header saat scroll', Math.abs(lariNav.y - (await hdrH())) <= 2, `${Math.round(lariNav.y)} vs ${Math.round(await hdrH())}`)
await page.screenshot({ path: `${outDir}/02-lari-scroll.png` })

// 3) Jadwal ringkas + popup
await page.goto(`${BASE}/#training/plan`)
await page.locator('[data-days-view="compact"]').waitFor()
const rows = page.locator('[data-days] [data-compact-row]')
check('Jadwal: satu baris per sesi (5), tanpa switch Ringkas/Lengkap', (await rows.count()) === 5 && (await page.locator('[data-view-switch="Jadwal"]').count()) === 0)
const rh = await rows.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)))
check('baris pendek (≤ 76 px)', rh.every((h) => h <= 76), rh.join(','))
const latNav0 = await navBox()
check('tinggi menu Latihan = menu Lari', Math.abs(latNav0.height - lariNav.height) <= 1, `${Math.round(latNav0.height)} vs ${Math.round(lariNav.height)}`)
check('menu Latihan: pil tipis (role tab), Jadwal aktif', (await page.getByRole('tab', { name: 'Jadwal' }).getAttribute('aria-selected')) === 'true')
await page.screenshot({ path: `${outDir}/03-jadwal.png` })
await rows.filter({ hasText: 'Tempo' }).click()
const sheet = page.locator('[data-day-sheet]')
await sheet.waitFor()
check('ketuk baris → popup kartu lengkap (pace, deskripsi, tombol)', /Lari pelan/.test(await sheet.innerText()) && (await sheet.getByRole('button', { name: 'Selesai' }).count()) === 1)
await page.screenshot({ path: `${outDir}/04-popup-hari.png` })
await sheet.getByRole('button', { name: 'Selesai' }).click()
await sheet.locator('li[data-status="done"]').waitFor()
await page.keyboard.press('Escape')
await sheet.waitFor({ state: 'detached' })
check('tandai di popup → baris ikut Selesai', (await rows.filter({ hasText: 'Tempo' }).getAttribute('data-status')) === 'done')
await page.mouse.wheel(0, 1500)
await page.waitForTimeout(400)
const latNav = await navBox()
check('Latihan: menu menempel di bawah header saat scroll', Math.abs(latNav.y - (await hdrH())) <= 2, `${Math.round(latNav.y)} vs ${Math.round(await hdrH())}`)

// 4) Strength: baris pendek → popup → Mulai
await page.getByRole('tab', { name: 'Strength' }).click()
await page.locator('[data-template-picker-open]').click()
await page.locator('[data-templates]').waitFor()
const tpl = page.locator('[data-templates] [data-template]').first()
const th = (await tpl.boundingBox()).height
check('template: baris pendek (≤ 64 px), tanpa deskripsi', th <= 64 && !(await tpl.innerText()).includes('\n\n'), `${Math.round(th)} px`)
const id = await tpl.getAttribute('data-template')
await tpl.click()
const ts = page.locator(`[data-template-sheet="${id}"]`)
await ts.waitFor()
check('ketuk → popup isi: gerakan + dosis, belum mulai', (await ts.locator('[data-template-items] li').count()) >= 3 && (await page.locator('[data-session-runner]').count()) === 0)
await page.screenshot({ path: `${outDir}/05-strength-popup.png` })
await page.locator('[data-template-start]').click()
await page.locator('[data-session-runner]').waitFor()
check('Mulai latihan → sesi berjalan', true)

check('tidak ada error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
