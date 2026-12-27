/**
 * Uji end-to-end 15I — Beranda Ringkas v2: aplikasi selalu dibuka di Ringkas (Lengkap hanya untuk sesi itu), Ringkas tanpa
 * Status lomba kecuali taper/pemulihan, Latihan hari ini tanpa baris "Besok" & program, kotak disiplin, tombol "Kembali ke Ringkas".
 * Pixel 7, data sintetis (sama dengan zones-test). Tanpa data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ringkas15i-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/ringkas15i'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 2, timezoneId: 'Asia/Jakarta' })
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
    tx.objectStore('settings').put({ id: 'challenges', key: 'challenges', value: { '2026-12': [{ id: 'c1', kind: 'km', target: 100, createdAt: '2026-12-01' }, { id: 'c2', kind: 'long', target: 2, minKm: 5, createdAt: '2026-12-01' }] } })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()
const v = page.locator('[data-home-view="compact"]')
await v.waitFor()
await v.locator('[data-zones-mini]').waitFor()
await page.waitForTimeout(400)

// 1) dibuka di Ringkas (tanpa setelan apa pun)
check('aplikasi dibuka di Ringkas', (await page.locator('[data-home-view="full"]').count()) === 0)
// 2) Status lomba disembunyikan di luar taper/pemulihan
check('Ringkas: tanpa Status lomba (29 hari ke BTN 5K, bukan taper)', (await page.locator('[data-race-status]').count()) === 0)
// 3) Latihan hari ini tanpa baris Besok & program
const today = page.locator('[data-home-top="today"]')
check('Latihan hari ini: tanpa baris "Besok …"', (await today.locator('[data-today-next]').count()) === 0)
check('Latihan hari ini: tanpa baris "Program minggu … disiplin"', (await today.locator('[data-home-program]').count()) === 0)
// 4) kotak disiplin: program minggu pertama → "—", bukan angka palsu
const disc = v.locator('[data-ringkas-tile="discipline"]')
check('kotak ke-3 disiplin ada', (await disc.count()) === 1)
check('skor belum bisa dihitung → "—"', (await disc.locator('[data-ringkas-value]').textContent()).trim() === '—', (await disc.innerText()).replace(/\s+/g, ' '))
check('kotak disiplin → Jadwal', ((await v.locator('[data-ringkas-discipline]').getAttribute('href')) ?? '').includes('training'))
const row = await v.locator('[data-ringkas-tile]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
check('3 kotak sebaris', row.length === 3 && new Set(row).size === 1, row.join(','))
await page.screenshot({ path: `${outDir}/1-ringkas.png`, fullPage: true })

// 5) Lengkap: semua kembali + tombol balik di paling bawah
await page.locator('[data-ringkas-full]').click()
await page.locator('[data-home-view="full"]').waitFor()
check('Lengkap: Status lomba tampil (BTN 5K)', /BTN 5K/.test(await page.locator('[data-race-status] [data-home-race]').innerText()))
check('Lengkap: baris "Besok" & program tetap ada', (await today.locator('[data-today-next]').count()) === 1 && (await today.locator('[data-home-program]').count()) === 1)
const last = await page.locator('[data-home-view="full"]').evaluate((e) => e.lastElementChild?.hasAttribute('data-home-back-compact'))
check('Lengkap: "Kembali ke Ringkas" paling bawah', last === true)
await page.locator('[data-home-back-compact]').scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/2-lengkap-bawah.png` })
// pilihan bertahan saat muat ulang (sesi sama)…
await page.reload()
await page.locator('[data-home-view]').first().waitFor()
check('muat ulang di sesi yang sama: tetap Lengkap', (await page.locator('[data-home-view="full"]').count()) === 1)
await page.locator('[data-home-back-compact]').click()
await page.locator('[data-home-view="compact"]').waitFor()
check('"Kembali ke Ringkas" → Ringkas, gulir ke atas', (await page.evaluate(() => window.scrollY)) < 5)
// …tetapi tidak setelah aplikasi ditutup (sesi baru)
await page.locator('[data-ringkas-full]').click()
await page.locator('[data-home-view="full"]').waitFor()
const p2 = await context.newPage()
await p2.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
await p2.goto(`${BASE}/`)
await p2.locator('[data-home-view]').first().waitFor()
check('dibuka lagi (sesi baru) → Ringkas', (await p2.locator('[data-home-view="compact"]').count()) === 1)
check('pilihan tampilan tidak disimpan ke database', (await p2.evaluate(() => new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => { const q = r.result.transaction('settings').objectStore('settings').get('homeView'); q.onsuccess = () => { r.result.close(); res(q.result?.value ?? null) } } }))) === null)
await p2.close()

// 6) masa taper (H-5): Status lomba tetap tampil di Ringkas, tanpa kartu lomba berikutnya
const p3 = await context.newPage()
await p3.clock.setFixedTime(new Date('2027-01-12T07:00:00+07:00'))
await p3.goto(`${BASE}/`)
await p3.locator('[data-home-view="compact"]').waitFor()
await p3.waitForTimeout(400)
const st = await p3.locator('[data-race-status]').getAttribute('data-race-status').catch(() => null)
check('taper: Status lomba tampil di Ringkas (aturan aman)', st === 'taper', String(st))
check('taper: tanpa kartu lomba berikutnya', (await p3.locator('[data-race-status] [data-home-race]').count()) === 0)
await p3.locator('[data-race-status]').screenshot({ path: `${outDir}/3-taper.png` }).catch(() => {})
await p3.close()

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
