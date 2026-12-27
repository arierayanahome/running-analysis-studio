/**
 * Uji end-to-end 15J — Ringkas v3: tantangan Sesi interval/tempo, tanpa baris "perlu x km/hari", cincin berwarna
 * sesuai progres (angka tidak menempel), lingkaran hari dibedakan tanpa legenda.
 * Pixel 7, data sintetis (sama dengan zones-test). Tanpa data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ringkas15j-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/ringkas15j'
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
    tx.objectStore('settings').put({ id: 'challenges', key: 'challenges', value: { '2026-12': [{ id: 'c1', kind: 'km', target: 100, createdAt: '2026-12-01' }, { id: 'c2', kind: 'quality', target: 4, createdAt: '2026-12-01' }] } })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()
const v = page.locator('[data-home-view="compact"]')
await v.waitFor()
await v.locator('[data-zones-mini]').waitFor()
await page.waitForTimeout(400)

// 1) tantangan
const ch = v.locator('[data-home-challenges="compact"]')
check('tanpa baris "perlu rata-rata x km/hari"', (await ch.locator('[data-home-challenge-perday]').count()) === 0 && !/km\/hari/.test(await ch.innerText()))
const q = ch.locator('[data-home-challenge="quality"]')
check('baris interval/tempo: hanya lari berjenis interval yang dihitung (1/4)', /4× interval\/tempo/.test(await q.innerText()) && (await q.locator('[data-home-challenge-line]').innerText()).trim() === '1/4', (await q.innerText()).replace(/\s+/g, ' '))
await ch.screenshot({ path: `${outDir}/1-tantangan.png` })

// 2) cincin: warna & angka tidak menempel
const tones = Object.fromEntries(await v.locator('[data-ringkas-tile]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-ringkas-tile'), e.getAttribute('data-tone')])))
check('km 15,8/13 (≥ 100%) → hijau', tones.km === 'ok', JSON.stringify(tones))
check('sesi 0/2, belum ada sesi yang lewat → abu-abu (bukan merah)', tones.sessions === 'idle')
check('disiplin belum ada skor → abu-abu', tones.discipline === 'idle')
const stroke = await v.locator('[data-ringkas-tile="km"] svg circle').nth(1).evaluate((c) => getComputedStyle(c).stroke)
check('cincin km berwarna hijau (ok)', /61, 220, 151|rgb\(61 220 151/.test(stroke), stroke)
const gap = await v.locator('[data-ringkas-tile]').evaluateAll((els) => els.map((e) => { const s = e.querySelector('svg').getBoundingClientRect(); const n = e.querySelector('[data-ringkas-value] span').getBoundingClientRect(); const inner = s.width - 2 * 5; return Math.round(inner - n.width) }))
check('angka tidak menempel cincin (sisa ≥ 8 px di dalam cincin)', gap.every((g) => g >= 8), gap.join(','))

// 3) kartu minggu tanpa legenda, bentuk beda
const wk = v.locator('[data-ringkas-week]')
check('kartu minggu tanpa legenda', !/selesai|istirahat|rencana lari|belum tercatat/.test(await wk.innerText()))
const look = await wk.locator('[data-ringkas-day]').evaluateAll((els) => Object.fromEntries(els.map((e) => { const c = getComputedStyle(e.firstElementChild); return [e.getAttribute('data-status'), `${c.borderTopStyle}/${c.borderTopWidth}/${c.backgroundColor}`] })))
check('istirahat: isi abu tanpa garis', /^(none|solid)\/0px\/rgb\(23, 30, 39\)$/.test(look.rest ?? ''), JSON.stringify(look))
check('rencana: garis tegas (bukan putus-putus)', /^solid\/2px/.test(look.planned ?? ''))
check('rencana ≠ istirahat ≠ selesai', new Set([look.rest, look.planned, look.done]).size === 3)
await wk.screenshot({ path: `${outDir}/2-minggu.png` })
await v.locator('[data-ringkas-tiles]').screenshot({ path: `${outDir}/3-kotak.png` })

// 4) sesi lewat tanpa lari (Rab 16 Des; Sel & Kam ada rencana + lari sendiri, jadi tidak dicocokkan lintas hari) → lingkaran merah + ✕, cincin sesi merah karena tertinggal
await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => { const tx = r.result.transaction('planWorkouts', 'readwrite'); const w = (id, date, kind, title, km) => tx.objectStore('planWorkouts').put({ id, planId: 'dd-plan', date, week: '2026-12-14', phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned' }); w('dd-w3', '2026-12-16', 'quality', 'Interval', 6); w('dd-w4', '2026-12-15', 'easy', 'Easy run', 5); w('dd-w5', '2026-12-17', 'easy', 'Easy run', 5); tx.oncomplete = () => { r.result.close(); res() } } }))
await page.reload()
await v.locator('[data-ringkas-day="2026-12-16"][data-status="missed"]').waitFor()
const miss = v.locator('[data-ringkas-day="2026-12-16"]')
const mc = await miss.evaluate((e) => getComputedStyle(e.firstElementChild).borderTopColor)
check('terlewat: garis merah + tanda ✕', (await miss.locator('[data-ringkas-missed-mark]').count()) === 1 && /255, 107, 107/.test(mc), mc)
check('sesi 2/5 (< 50%) & tertinggal 1 sesi → cincin merah', (await v.locator('[data-ringkas-tile="sessions"]').getAttribute('data-tone')) === 'bad')
await v.locator('[data-ringkas-week]').screenshot({ path: `${outDir}/4-terlewat.png` })
await v.locator('[data-ringkas-tiles]').screenshot({ path: `${outDir}/5-kotak-merah.png` })

// 5) halaman Tantangan: lari tanpa jenis disebut terang-terangan
await page.goto(`${BASE}/#runs/progress/tantangan`)
await page.locator('[data-challenges]').waitFor()
const un = page.locator('[data-challenge-untyped]')
check('Tantangan: "2 lari bulan ini belum ada jenisnya"', (await un.count()) === 1 && /^2 lari bulan ini belum ada jenisnya/.test(await un.innerText()), await un.innerText().catch(() => ''))
check('Tantangan: baris km/hari tetap di halaman Tantangan', /km\/hari/.test(await page.locator('[data-challenges]').innerText()))

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
