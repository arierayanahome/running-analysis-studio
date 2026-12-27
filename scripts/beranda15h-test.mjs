/**
 * Uji end-to-end 15H — Beranda Ringkas: daftar lomba → Zona HR 30 hari, tantangan di bawah Status lomba,
 * cincin di samping angka (Pixel 7, data sintetis — sama dengan zones-test + 2 tantangan).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/beranda15h-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/beranda15h'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 2, timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'activityStreams', 'settings', 'trainingPlans', 'planWorkouts'], 'readwrite')
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
    tx.objectStore('settings').put({ id: 'profileName', key: 'profileName', value: 'Budi' })
    let i = 0
    /** segs: [menit, pace dtk/km, hr] */
    const gpx = (date, type, segs) => {
      i++
      const id = `dd-run-${String(i).padStart(4, '0')}`
      const t = [0], d = [0], hr = [segs[0][2]], moving = [true]
      for (const [min, pace, h] of segs)
        for (let k = 0; k < min * 60; k++) {
          t.push(t.at(-1) + 1)
          d.push(d.at(-1) + 1000 / pace)
          hr.push(h)
          moving.push(true)
        }
      const sec = t.at(-1)
      const startTime = Date.parse(`${date}T06:00:00+07:00`)
      tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: `dd:${i}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime, date, distanceKm: Math.round(d.at(-1)) / 1000, movingSec: sec, elapsedSec: sec, elevationGainM: 0, avgHr: Math.round(hr.reduce((a, b) => a + b, 0) / hr.length), maxHr: Math.max(...hr), importedAt: 1, ...(type ? { runType: { type, confirmedAt: 1 } } : {}) })
      tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: `${id}.gpx`, startTime, t, d, moving, ele: null, hr, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
    for (const date of ['2025-12-10', '2026-11-20', '2026-11-23', '2026-11-26', '2026-12-02']) gpx(date, 'easy', [[40, 420, 140]])
    gpx('2026-12-04', 'interval', [[35, 400, 140]]) // keras (jenis dikonfirmasi)
    gpx('2026-12-08', 'easy', [[30, 420, 128]]) // Z2
    gpx('2026-12-10', null, [[18, 420, 138], [18, 390, 150]]) // Z3
    gpx('2026-12-15', 'easy', [[30, 420, 125], [10, 380, 160]]) // Z2 + Z4
    gpx('2026-12-17', 'easy', [[20, 400, 120], [5, 330, 175]]) // Z2 + Z5
    tx.objectStore('activities').put({ id: 'dd-strava-1', source: 'strava', dedupeKey: 'strava:dd1', name: 'Strava 2026-12-14', sport: 'run', sportRaw: 'Run', startTime: Date.parse('2026-12-14T06:00:00+07:00'), date: '2026-12-14', distanceKm: 6, movingSec: 2520, elapsedSec: 2520, elevationGainM: 12, avgHr: 145, maxHr: 160, importedAt: 1 })
    const plan = { id: 'dd-plan', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'dd-r1', name: 'BTN 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }, { id: 'dd-r2', name: 'Depok 5K', date: '2027-01-31', distanceKm: 5, targetSec: null, goal: 'fun' }], settings: { runDays: [1, 3, 5, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: ['2026-12-14'], holds: [] }
    tx.objectStore('trainingPlans').put(plan)
    const w = (id, date, kind, title, km, pace) => tx.objectStore('planWorkouts').put({ id, planId: 'dd-plan', date, week: '2026-12-14', phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: pace, effort: 'Santai — masih bisa ngobrol', description: '', key: false, strengthTemplateId: null, status: 'planned' })
    w('dd-w1', '2026-12-19', 'easy', 'Easy run', 5, [420, 390])
    w('dd-w2', '2026-12-20', 'long', 'Long run', 8, null)
    sessionStorage.setItem('rt40-home-view', 'compact')
    tx.objectStore('settings').put({ id: 'challenges', key: 'challenges', value: { '2026-12': [{ id: 'c1', kind: 'km', target: 100, createdAt: '2026-12-01' }, { id: 'c2', kind: 'long', target: 2, minKm: 5, createdAt: '2026-12-01' }] } })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()
const v = page.locator('[data-home-view="compact"]')
await v.waitFor()
await v.locator('[data-zones-mini]').waitFor()
await page.waitForTimeout(400)

// urutan isi Ringkas
const order = await v.evaluate((el) => [...el.children].map((c) => c.getAttribute('data-home-challenges') ? 'challenge' : c.hasAttribute('data-ringkas-week') ? 'week' : c.hasAttribute('data-ringkas-tiles') ? 'tiles' : c.hasAttribute('data-zones-mini') ? 'zones' : c.hasAttribute('data-ringkas-full') ? 'link' : c.hasAttribute('data-ringkas-norace') ? 'norace' : c.tagName))
check('urutan: tantangan → minggu → kotak → zona HR → statistik lengkap', order.join(',') === 'challenge,week,tiles,zones,link', order.join(','))
check('tanpa deretan chip lomba', (await page.locator('[data-ringkas-chip]').count()) === 0)
check('15I: Ringkas tanpa Status lomba; BTN 5K di kartu minggu', (await page.locator('[data-race-status]').count()) === 0 && /BTN 5K/.test(await v.locator('[data-ringkas-week-race]').innerText()))

// Zona HR mini
const z = v.locator('[data-zones-mini]')
check('Zona HR: ada rekaman HR → status ok', (await z.getAttribute('data-zones-mini')) === 'ok')
const easy = Number(await z.locator('[data-zones-mini-easy]').getAttribute('data-zones-mini-easy'))
const zt = (await z.innerText()).replace(/\s+/g, ' ')
check('Zona HR: judul 30 hari + keyakinan', /30 hari/i.test(zt) && /keyakinan (tinggi|sedang|rendah)/.test(zt), zt)
check('Zona HR: Z1–Z5 tampil dengan persen', ['Z1', 'Z2', 'Z3', 'Z4', 'Z5'].every((k) => zt.includes(k)))
const zh = await z.evaluate((e) => e.getBoundingClientRect().height)
check('Zona HR: tinggi ≤ 110 px (setara daftar lomba lama)', zh <= 110, `${Math.round(zh)} px`)
check('Zona HR: tautan ke Zona HR lengkap', ((await z.getAttribute('href')) ?? '').includes('physio'))

// kotak minggu (15I): 3 kotak, angka di dalam cincin
const tiles = await v.locator('[data-ringkas-tile]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); const s = e.querySelector('svg')?.getBoundingClientRect(); const n = e.querySelector('[data-ringkas-value]')?.getBoundingClientRect(); return { h: r.height, inside: s && n ? n.left >= s.left - 1 && n.right <= s.right + 1 && n.top >= s.top - 1 && n.bottom <= s.bottom + 1 : false } }))
check('kotak: km · sesi · disiplin, angka di dalam cincin', tiles.length === 3 && tiles.every((t) => t.inside), JSON.stringify(tiles))
check('kotak: tinggi ≤ 115 px', tiles.every((t) => t.h <= 115), tiles.map((t) => Math.round(t.h)).join(','))

// tantangan ringkas
const ch = v.locator('[data-home-challenges="compact"]')
const rows = await ch.locator('[data-home-challenge]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)))
check('tantangan: 2 baris, masing-masing satu baris (≤ 24 px)', rows.length === 2 && rows.every((h) => h <= 24), rows.join(','))
check('tantangan: sisa hari di judul', /13 hari lagi/.test(await ch.innerText()), (await ch.innerText()).replace(/\s+/g, ' '))
check('tantangan: angka progres faktual (x/100)', /\/100/.test(await ch.locator('[data-home-challenge="km"] [data-home-challenge-line]').innerText()))
await page.screenshot({ path: `${outDir}/1-ringkas.png`, fullPage: true })

// zona HR mini = kartu Zona HR Lengkap (Bulanan)
await page.evaluate(() => localStorage.setItem('rt40-zones-view', 'month'))
await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => { const tx = r.result.transaction('settings', 'readwrite'); sessionStorage.setItem('rt40-home-view', 'full'); tx.objectStore('settings').put({ id: 'homeLayout', key: 'homeLayout', value: { order: ['zones'], hidden: [] } }); tx.oncomplete = () => { r.result.close(); res() } } }))
await page.reload()
await page.locator('[data-home-zones="month"]').waitFor()
const fullEasy = Number(await page.locator('[data-zones-easy]').getAttribute('data-zones-easy'))
check('angka Mudah sama dengan kartu Zona HR (Bulanan)', fullEasy === easy, `${easy} vs ${fullEasy}`)

// tanpa rekaman HR (HR maks belum diisi & lari Strava saja)
const p2 = await context.newPage()
await p2.goto(`${BASE}/`)
await p2.evaluate(() => new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => { const db = r.result; const tx = db.transaction(['activities', 'activityStreams', 'settings'], 'readwrite'); tx.objectStore('activityStreams').clear(); tx.objectStore('settings').delete('physio'); sessionStorage.setItem('rt40-home-view', 'compact'); tx.oncomplete = () => { db.close(); res() } } }))
await p2.reload()
const z2 = p2.locator('[data-home-view="compact"] [data-zones-mini]')
await z2.waitFor()
const s2 = await z2.getAttribute('data-zones-mini')
check('tanpa rekaman HR: "—" + alasan, tanpa angka palsu', (s2 === 'none' || s2 === 'no-hr') && !/\d+%/.test(await z2.innerText()), `${s2}: ${(await z2.innerText()).replace(/\s+/g, ' ')}`)
await z2.screenshot({ path: `${outDir}/2-zona-kosong.png` })

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
