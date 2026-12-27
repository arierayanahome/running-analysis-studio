/**
 * Uji end-to-end Phase 10I (kartu Volume lari, kalender bagi rata + ikon kok + cincin api, popup hari dengan split per km,
 * sheet catat badminton, target lomba & latihan) — Pixel 7, jam dipatok Sabtu 19 Des 2026.
 * Data sintetis disuntik ke IndexedDB (lari GPX + rekaman HR 1 dtk, lari Strava tanpa rekaman, program aktif). Tanpa data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/day-detail-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/day-detail'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()

// data sintetis + program aktif + tata letak versi lama (0.10.8: 'week' & 'monthly' terpisah)
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'activityStreams', 'settings', 'trainingPlans', 'planWorkouts'], 'readwrite')
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
    tx.objectStore('settings').put({ id: 'homeLayout', key: 'homeLayout', value: { order: ['calendar', 'monthly', 'race', 'tiles', 'today', 'week', 'weekly', 'fitness', 'month'], hidden: [] } })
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
    gpx('2026-12-10', null, [[18, 420, 138], [18, 390, 150]]) // ±5,3 km, paruh akhir lebih cepat & HR naik
    tx.objectStore('activities').put({ id: 'dd-strava-1', source: 'strava', dedupeKey: 'strava:dd1', name: 'Strava 2026-12-14', sport: 'run', sportRaw: 'Run', startTime: Date.parse('2026-12-14T06:00:00+07:00'), date: '2026-12-14', distanceKm: 6, movingSec: 2520, elapsedSec: 2520, elevationGainM: 12, avgHr: 145, maxHr: 160, importedAt: 1 })
    const plan = { id: 'dd-plan', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'dd-r1', name: 'BTN 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }, { id: 'dd-r2', name: 'Depok 5K', date: '2027-01-31', distanceKm: 5, targetSec: null, goal: 'fun' }], settings: { runDays: [1, 3, 5, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: ['2026-12-14'], holds: [] }
    tx.objectStore('trainingPlans').put(plan)
    const w = (id, date, kind, title, km, pace) => tx.objectStore('planWorkouts').put({ id, planId: 'dd-plan', date, week: '2026-12-14', phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: pace, effort: 'Santai — masih bisa ngobrol', description: '', key: false, strengthTemplateId: null, status: 'planned' })
    w('dd-w1', '2026-12-19', 'easy', 'Easy run', 5, [420, 390])
    w('dd-w2', '2026-12-20', 'long', 'Long run', 8, null)
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()
const cal = page.locator('[data-calendar="2026-12"]')
await cal.waitFor()
await page.waitForTimeout(500)

// 1) Tata letak versi lama dimigrasi: Volume lari di posisi "Mileage bulanan" lama
const homeOrder = await page.locator('[data-home-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-home-card')))
// Paket R: Keluarga & Tantangan (kartu baru sejak 0.10.8) tersisip setelah kalender; race/today keluar dari tata letak
check('tata letak 0.10.8 dimigrasi: Volume lari menggantikan Minggu ini + Mileage (setelah kalender & kartu baru)', homeOrder[0] === 'calendar' && homeOrder.indexOf('volume') === homeOrder.indexOf('challenge') + 1 && !homeOrder.includes('race') && !homeOrder.includes('today') && !homeOrder.includes('week') && !homeOrder.includes('monthly'), homeOrder.join(','))

// 2) Lomba berikutnya: hari saja + target
const race = await page.locator('[data-home-race]').innerText()
check('Lomba berikutnya: "29 hari lagi" tanpa konversi minggu', /29 hari lagi/.test(race) && !/minggu/i.test(race), race.replace(/\n/g, ' | '))
check('Lomba berikutnya: badge target sub-30 · 6:00/km (10J)', /sub-30/.test(await page.locator('[data-home-race-target]').innerText()) && /6:00\/km/.test(await page.locator('[data-home-race-target]').innerText()), await page.locator('[data-home-race-target]').innerText())

// 3) Latihan hari ini: target pace + perkiraan selesai
const tgt = await page.locator('[data-today-card] [data-bar="cad"]').first().innerText()
const tdur = await page.locator('[data-today-card] [data-actual-sub]').first().innerText()
check('Latihan hari ini (10T): baris Cadence "— spm" · nilai belum lari "—"', /Cadence\s*— spm/.test(tgt) && /Durasi — · HR —/.test(tdur.replace(/\s+/g, ' ')), `${tgt.replace(/\n/g, ' ')} | ${tdur}`)

await page.evaluate(() => document.querySelector('[data-home-top="race"]').scrollIntoView({ block: 'center' }))
await page.waitForTimeout(300)
await page.locator('[data-home-top="race"]').screenshot({ path: `${outDir}/kartu-lomba.png` })
await page.locator('[data-home-top="today"]').screenshot({ path: `${outDir}/kartu-latihan.png` })

// 4) Kartu Volume lari: Mingguan → Bulanan → Tahunan (diingat)
const vol = page.locator('[data-home-card="volume"]')
check('Volume lari: bawaan Mingguan, 12 batang minggu', (await vol.locator('[data-volume-view="week"] [data-home-week]').count()) === 1 && (await vol.locator('[data-volume-bar]').count()) === 12)
await vol.locator('[data-volume-tab="month"]').click()
check('Volume lari › Bulanan: 12 bulan', (await vol.locator('[data-home-monthly-km]').count()) === 1 && (await vol.locator('[data-volume-bar]').count()) === 12)
await vol.locator('[data-volume-tab="year"]').click()
const yr = await vol.locator('[data-home-yearly-km]').innerText()
check('Volume lari › Tahunan: tahun 2026, vs 2025 (tanggal yang sama), Jan–Des', /Tahun 2026/.test(yr) && /km vs 2025/.test(yr) && /2025 s\.d\. 19 Des/.test(yr) && (await vol.locator('[data-volume-bar]').count()) === 12, yr.replace(/\n/g, ' | ').slice(0, 160))
await vol.scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/volume-tahunan.png` })
await page.reload()
await page.locator('[data-home-card="volume"]').waitFor()
check('pilihan Tahunan diingat setelah muat ulang', (await page.locator('[data-volume-view="year"]').count()) === 1)
await page.locator('[data-volume-tab="week"]').click()

// 5) Catat badminton lewat ＋ (sheet sendiri) di hari yang ada lari → titik terbelah rata + ikon kok
await page.locator('[data-cal-add-badminton]').click()
await page.locator('[data-badminton-form]').waitFor()
check('sheet Catat badminton: tanggal hari ini, bisa diganti', (await page.locator('[data-badminton-date]').inputValue()) === '2026-12-19')
await page.locator('[data-badminton-date]').fill('2026-12-10')
await page.locator('[data-badminton-minutes]').fill('60')
await page.locator('[data-badminton-save]').click()
await page.locator('[data-badminton-saved]').waitFor()
await page.keyboard.press('Escape')
await page.locator('[data-badminton-form]').waitFor({ state: 'detached' })
await page.waitForTimeout(400)
const day10 = cal.locator('[data-day="2026-12-10"]')
const bg10 = await day10.locator('[data-shuttle]').locator('xpath=..').evaluate((e) => e.style.background)
check('lari + badminton: lingkaran dibagi rata 180°/180° (50%/50%) + ikon kok', (await day10.getAttribute('data-kinds')) === 'run,badminton' && /conic-gradient/.test(bg10) && /50%/.test(bg10) && (await day10.locator('[data-shuttle]').count()) === 1, bg10.slice(0, 120))
check('lari saja: warna penuh, tanpa ikon kok', (await cal.locator('[data-day="2026-12-02"] [data-shuttle]').count()) === 0)
check('lari keras: cincin api; lari easy: tidak', (await cal.locator('[data-day="2026-12-04"] [data-fire]').count()) === 1 && (await cal.locator('[data-day="2026-12-02"] [data-fire]').count()) === 0)
check('tanpa baris hitungan lari/keras/beban', (await page.locator('[data-cal-counts]').count()) === 0)
await cal.scrollIntoViewIfNeeded()
await page.locator('[data-calendar]').locator('xpath=ancestor::section[1]').screenshot({ path: `${outDir}/kalender.png` })

// 6) Popup hari dengan GPX: statistik + split per km (pace & HR), tanpa form badminton
await day10.click()
const sheet = page.locator('[data-day-sheet="2026-12-10"]')
await sheet.waitFor()
await sheet.locator('[data-day-splits]').waitFor()
const stats = await sheet.locator('[data-day-stats]').innerText()
check('popup hari: tanpa form catat badminton', (await sheet.locator('[data-badminton-form]').count()) === 0)
check('popup hari: jarak, waktu, pace, HR rata/maks, elevasi', /km/.test(stats) && /\/km/.test(stats) && /144 \/ 150|14\d \/ 150/.test(stats) && /Elevasi naik/.test(stats), stats.replace(/\n/g, ' | '))
const rows = await sheet.locator('[data-split]').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ')))
check('split per km: 6 baris (5 km penuh + sisa), pace & HR tiap km', rows.length === 6 && /7:00 \/km/.test(rows[0]) && /138/.test(rows[0]) && /6:30 \/km/.test(rows[4]) && /150/.test(rows[4]), rows.join(' || '))
check('split tercepat & terlambat ditandai', (await sheet.locator('[data-split-tag="fast"]').count()) >= 1 && (await sheet.locator('[data-split-tag="slow"]').count()) >= 1)
check('pola paruh: negative split', (await sheet.locator('[data-day-halves="negative"]').count()) === 1)
check('badminton manual tetap tercatat di popup', /60 mnt · dicatat manual/.test(await sheet.locator('[data-day-item="badminton"]').innerText()))
await page.screenshot({ path: `${outDir}/popup-hari-split.png` })
await page.keyboard.press('Escape')
await sheet.waitFor({ state: 'detached' })

// 7) Popup hari tanpa GPX (Strava): split "—" + petunjuk, bukan angka karangan
await cal.locator('[data-day="2026-12-14"]').click()
const s14 = page.locator('[data-day-sheet="2026-12-14"]')
await s14.locator('[data-day-splits-none]').waitFor()
check('lari Strava tanpa GPX: split tidak dikarang, ada petunjuk impor ulang ZIP / GPX Zepp (10L)', (await s14.locator('[data-day-splits]').count()) === 0 && /impor ulang ZIP arsip Strava, atau GPX dari Zepp/.test(await s14.locator('[data-day-splits-none]').innerText()) && /—/.test(await s14.locator('[data-day-stats]').innerText()))
await page.keyboard.press('Escape')
await s14.waitFor({ state: 'detached' })

// 8) Atur Beranda: "Volume lari" satu kartu
await page.goto(`${BASE}/#dashboard/layout`)
await page.locator('[data-layout-row]').first().waitFor()
const rowsL = await page.locator('[data-layout-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-layout-row')))
check('Atur Beranda: 8 kartu (Kondisi lari masuk Volume lari 14S, + Zona HR 10J, + Keluarga 11E, + Tantangan 14C; Progres lari pindah ke menu 14H; Hari ini & Status lomba tetap di atas 14R), "Volume lari" menggantikan dua kartu lama', rowsL.length === 8 && !rowsL.includes('dash') && !rowsL.includes('race') && !rowsL.includes('today') && rowsL.includes('volume') && /Volume lari/.test(await page.locator('[data-layout-row="volume"]').innerText()), rowsL.join(','))

// 9) 360 px + Terang: popup hari
await page.setViewportSize({ width: 360, height: 780 })
await page.evaluate(() => localStorage.setItem('rt40-theme', 'light'))
await page.goto(`${BASE}/#dashboard`)
await page.reload()
await cal.waitFor()
await page.waitForTimeout(400)
check('360px Beranda: tanpa overflow horizontal', await page.evaluate(() => document.documentElement.scrollWidth <= 360))
await cal.locator('[data-day="2026-12-10"]').click()
await page.locator('[data-day-sheet="2026-12-10"] [data-day-splits]').waitFor()
await page.waitForTimeout(300)
const contrast = () => page.evaluate(() => {
  // warna apa pun (oklab/color-mix dari Tailwind) → rgba lewat canvas
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const rgba = (c) => {
    cv.clearRect(0, 0, 1, 1)
    cv.fillStyle = '#000'
    cv.fillStyle = c
    cv.fillRect(0, 0, 1, 1)
    const d = cv.getImageData(0, 0, 1, 1).data
    return `rgba(${d[0]},${d[1]},${d[2]},${d[3] / 255})`
  }
  const lum = (c) => {
    const m = c.match(/[\d.]+/g).map(Number)
    const [r, g, b] = m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
    return { L: 0.2126 * r + 0.7152 * g + 0.0722 * b, a: m[3] ?? 1 }
  }
  const mix = (fg, bg) => { const f = fg.match(/[\d.]+/g).map(Number); const b = bg.match(/[\d.]+/g).map(Number); const a = f[3] ?? 1; return `rgb(${[0, 1, 2].map((i) => f[i] * a + b[i] * (1 - a)).join(',')})` }
  const bgOf = (el) => {
    const layers = []
    for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); const a = c.match(/[\d.]+/g).map(Number)[3] ?? 1; if (a > 0) { layers.push(c); if (a >= 1) break } }
    let out = 'rgb(242,244,247)'
    for (const c of layers.reverse()) out = mix(c, out)
    return out
  }
  const bad = []
  let n = 0
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const t = walker.currentNode
    const el = t.parentElement
    if (!t.textContent.trim() || !el || el.closest('[data-locked="1"], [disabled], [aria-hidden="true"], svg, video, canvas')) continue
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || Number(cs.opacity) < 1) continue
    const bg = bgOf(el)
    const fg = mix(rgba(cs.color), bg)
    const a = lum(fg).L, b = lum(bg).L
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    n++
    const big = parseFloat(cs.fontSize) >= 18.66 || (parseFloat(cs.fontSize) >= 14 && Number(cs.fontWeight) >= 700)
    if (ratio < (big ? 3 : 4.5)) bad.push(`${t.textContent.trim().slice(0, 24)} ${ratio.toFixed(2)} (${cs.color} on ${bg})`)
  }
  return { n, bad }
})
const c = await contrast()
check(`Terang popup hari: kontras teks ≥ 4,5:1 (${c.n} teks)`, c.bad.length === 0, c.bad.slice(0, 4).join(' | '))
await page.screenshot({ path: `${outDir}/popup-hari-terang-360.png` })

check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
