/**
 * Uji end-to-end Phase 10J (header besar → ringkas saat scroll, kartu lomba 2 baris + badge "sub-30", tinggi kartu Volume
 * sama di 3 tab, kartu baru Zona HR, dropdown bulan di Progres) — Pixel 7, jam dipatok Sabtu 19 Des 2026.
 * Data sintetis disuntik ke IndexedDB (lari GPX + rekaman HR 1 dtk, satu lari Strava tanpa rekaman, program aktif). Tanpa data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/zones-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

// 11D: Progres bulanan tersembunyi bawaan — tampilkan semua kartu untuk uji ini
const showAllCards = (p) => p.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction('settings', 'readwrite')
    tx.objectStore('settings').put({ id: 'homeLayout', key: 'homeLayout', value: { order: ['race', 'tiles', 'calendar', 'today', 'dash', 'family', 'volume', 'zones', 'weekly', 'fitness', 'month'], hidden: [] } })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/zones'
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

// data sintetis (sama dengan day-detail-test + 3 lari ber-HR beragam zona) + program aktif + nama sapaan contoh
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
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()
await page.locator('[data-home-card="zones"]').waitFor()
await page.waitForTimeout(500)
const hdr = page.locator('[data-app-header]')
const rect = (sel) => page.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? { top: r.top, bottom: r.bottom, height: r.height } : null }, sel)

// 1) Header besar di posisi paling atas
const h0 = await rect('[data-app-header]')
check('header besar di atas: tinggi ≥ 90 px, belum ringkas', h0.height >= 90 && (await hdr.getAttribute('data-header-collapsed')) === 'false', `${Math.round(h0.height)} px`)
check('header: tanggal, inisial, sapaan, total — tanpa chip lomba (10K)', /Sabtu, 19 Des 2026/.test(await page.locator('[data-header-date]').innerText()) && /^BU$/.test((await page.locator('[data-header-expanded] span[aria-hidden]').first().innerText()).trim()) && /Hi, Budi/.test(await page.locator('h1[data-home-greeting]').innerText()) && /hari lari|Hari ini|Besok|selesai ✓|istirahat/.test(await page.locator('[data-home-totals]').innerText()) && (await page.locator('[data-header-race]').count()) === 0)
await hdr.screenshot({ path: `${outDir}/header-atas.png` })

// 2) Setelah scroll: ringkas, ikon pindah ke baris ringkas, sisa tinggi ±60 px
await page.evaluate(() => window.scrollTo(0, 600))
await page.waitForTimeout(300)
const h1 = await rect('[data-app-header]')
const ico = await rect('[data-header-icons]')
const cmpOp = await page.locator('[data-header-compact]').evaluate((e) => Number(getComputedStyle(e).opacity))
check('header ringkas setelah scroll: terlihat ±60 px, baris ringkas tampil', (await hdr.getAttribute('data-header-collapsed')) === 'true' && h1.bottom >= 55 && h1.bottom <= 70 && cmpOp === 1, `bawah ${Math.round(h1.bottom)} px`)
check('ikon kesiapan/insight/setelan tetap terlihat di baris ringkas', ico.top >= 0 && ico.bottom <= h1.bottom + 1, `${Math.round(ico.top)}–${Math.round(ico.bottom)}`)
const pad = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--app-header-h').trim())
check('--app-header-h = tinggi ringkas (untuk scroll-padding & paskan kartu)', Math.abs(parseFloat(pad) - h1.bottom) <= 1, pad)
await page.screenshot({ path: `${outDir}/header-ringkas.png` })
await page.evaluate(() => window.scrollTo(0, 0))
await page.waitForTimeout(200)
check('kembali ke atas: header besar lagi', (await hdr.getAttribute('data-header-collapsed')) === 'false' && (await page.locator('[data-header-expanded]').evaluate((e) => Number(getComputedStyle(e).opacity))) === 1)

// 3) Kartu lomba: 2 baris + badge kanan
const badge = page.locator('[data-home-race-target]')
const raceText = await page.locator('[data-home-race]').innerText()
check('kartu lomba: badge "sub-30" + "6:00/km", tanpa baris "Target"', (await badge.getAttribute('data-home-race-target')) === 'sub-30' && /sub-30/.test(await badge.innerText()) && /6:00\/km/.test(await badge.innerText()) && !/Target/.test(raceText), raceText.replace(/\n/g, ' | '))
check('kartu lomba: baris kiri "BTN 5K · 5 km" & "29 hari lagi"', /BTN 5K · 5 km/.test(raceText) && /29 hari lagi/.test(raceText))
const rh = await rect('[data-home-race]')
check('kartu lomba ringkas (≤ 60 px)', rh.height <= 60, `${Math.round(rh.height)} px`)
await page.evaluate(() => document.querySelector('[data-home-top="race"]').scrollIntoView({ block: 'center' }))
await page.waitForTimeout(300)
await page.locator('[data-home-top="race"]').screenshot({ path: `${outDir}/kartu-lomba.png` })

// 4) Volume lari: tinggi sama di ketiga tab
const vol = page.locator('[data-home-card="volume"]')
const heights = []
for (const v of ['week', 'month', 'year']) {
  await vol.locator(`[data-volume-tab="${v}"]`).click()
  await page.waitForTimeout(150)
  heights.push(Math.round((await vol.boundingBox()).height))
  if (v === 'week') check('Mingguan: angka besar km + "% dari … km"', /km/.test(await vol.locator('[data-week-km]').innerText()) && /% dari .* km|belum ada pembanding/.test(await vol.locator('[data-week-ref]').innerText()), await vol.locator('[data-week-ref]').innerText())
}
check('Volume lari: tinggi kartu sama di Mingguan/Bulanan/Tahunan', Math.max(...heights) - Math.min(...heights) <= 1, heights.join(' / '))
await vol.locator('[data-volume-tab="week"]').click()

// 5) Zona HR
const zc = page.locator('[data-home-card="zones"]')
const order = await page.locator('[data-home-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-home-card')))
check('kartu Zona HR tampil setelah Volume lari', order.indexOf('zones') === order.indexOf('volume') + 1, order.join(','))
check('0.11.59: dibuka di Bulanan', (await zc.locator('[data-home-zones="month"]').count()) === 1)
await zc.locator('[data-zones-tab="week"]').click()
const zw = zc.locator('[data-home-zones="week"]')
const pcts = await zc.locator('[data-zone-row]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-zone-row'), Number(e.getAttribute('data-zone-pct'))]))
const pz = Object.fromEntries(pcts)
check('Mingguan: urutan Z5→Z1, Z2 77% · Z4 15% · Z5 8% (dari waktu terekam)', pcts.map((x) => x[0]).join('') === '54321' && pz[2] === 77 && pz[4] === 15 && pz[5] === 8 && pz[1] === 0 && pz[3] === 0, JSON.stringify(pz))
const ranges = await zc.locator('[data-zone-range]').allInnerTexts()
check('rentang bpm dari HR maks 190 (% HR maks): Z5 ≥ 171 … Z1 < 114', ranges.join('|') === '≥ 171|152–170|133–151|114–132|< 114', ranges.join('|'))
check('cakupan: 2 dari 3 lari terekam HR (lari Strava tanpa rekaman tidak dihitung)', /2 dari 3 lari/.test(await zc.locator('[data-zones-coverage]').innerText()), await zc.locator('[data-zones-coverage]').innerText())
check('Mudah (Z1–2) 77% + garis pola 80/20', (await zc.locator('[data-zones-easy]').getAttribute('data-zones-easy')) === '77')
check('keyakinan Rendah (baru 2 lari ber-HR minggu ini)', (await zw.getAttribute('data-zones-confidence')) === 'low')
const easyPrev = zc.locator('[data-zones-easy-prev]')
check('v0.10.49: tanpa angka selisih per zona; Mudah dibanding minggu lalu (lebih rendah dari 77%)', (await zc.locator('[data-zone-delta]').count()) === 0 && Number(await easyPrev.getAttribute('data-zones-easy-prev')) < 77 && /minggu lalu \d+%/.test(await easyPrev.innerText()), await easyPrev.innerText())
check('metode zona ditulis (% HR maks)', (await zc.locator('[data-zones-method]').getAttribute('data-zones-method')) === 'hrmax')
await zc.evaluate((e) => e.scrollIntoView({ block: 'center' }))
await page.waitForTimeout(300)
await zc.screenshot({ path: `${outDir}/zona-hr-mingguan.png` })
await zc.locator('[data-zones-tab="month"]').click()
check('Bulanan: 9 dari 10 lari, keyakinan Tinggi', /9 dari 10 lari/.test(await zc.locator('[data-zones-coverage]').innerText()) && (await zc.locator('[data-home-zones="month"]').getAttribute('data-zones-confidence')) === 'high', await zc.locator('[data-zones-coverage]').innerText())
await zc.screenshot({ path: `${outDir}/zona-hr-bulanan.png` })
await zc.locator('[data-zones-tab="year"]').click()
check('Tahunan: tab berpindah', (await zc.locator('[data-home-zones="year"]').count()) === 1)

// 6) Progres bulanan: dropdown bulan (11D: tersembunyi bawaan → tampilkan dulu)
await showAllCards(page)
// pilihan lama yang tersimpan di HP juga tidak dipakai lagi
await page.evaluate(() => localStorage.setItem('rt40-zones-view', 'year'))
await page.reload()
await zc.waitFor()
check('0.11.59: tadi Tahunan, dibuka lagi → Bulanan', (await zc.locator('[data-home-zones="month"]').count()) === 1)
const mc = page.locator('[data-home-card="month"]')
await mc.waitFor()
const sel = mc.locator('[data-month-select]')
const opts = await sel.locator('option').allInnerTexts()
check('dropdown bulan: hanya bulan yang ada larinya, bulan ini "(berjalan)"', opts.join('|') === 'Desember 2026 (berjalan)|November 2026|Desember 2025', opts.join('|'))
check('bawaan = bulan lalu (Nov 2026)', (await sel.inputValue()) === '2026-11' && /3 lari/.test(await mc.locator('[data-home-month]').innerText()))
await sel.selectOption('2025-12')
await page.waitForTimeout(150)
check('pilih Des 2025 → isi berganti (1 lari)', (await mc.locator('[data-home-month]').getAttribute('data-home-month')) === '2025-12' && /1 lari/.test(await mc.locator('[data-home-month]').innerText()))
await sel.selectOption('2026-12')
check('bulan berjalan diberi keterangan', /Bulan masih berjalan/.test(await mc.locator('[data-home-month]').innerText()))
await page.reload()
await page.locator('[data-month-select]').waitFor()
check('pilihan bulan diingat setelah muat ulang', (await page.locator('[data-month-select]').inputValue()) === '2026-12')
await page.locator('[data-home-card="month"]').evaluate((e) => e.scrollIntoView({ block: 'center' }))
await page.waitForTimeout(300)
await page.locator('[data-home-card="month"]').screenshot({ path: `${outDir}/progres-bulan.png` })

// 7) Layar sempit 360 px + tema terang
await page.setViewportSize({ width: 360, height: 780 })
await page.evaluate(() => localStorage.setItem('rt40-theme', 'light'))
await page.reload()
await page.locator('[data-home-card="zones"]').waitFor()
await page.waitForTimeout(400)
check('360 px terang: tanpa overflow horizontal, sapaan & ikon tidak bertumpuk', await page.evaluate(() => {
  const g = document.querySelector('h1[data-home-greeting]').getBoundingClientRect()
  const i = document.querySelector('[data-header-icons]').getBoundingClientRect()
  return document.documentElement.scrollWidth <= 360 && (g.top >= i.bottom - 1 || g.right <= i.left + 1)
}))
await page.locator('[data-app-header]').screenshot({ path: `${outDir}/header-terang.png` })
await page.locator('[data-home-card="zones"]').evaluate((e) => e.scrollIntoView({ block: 'center' }))
await page.waitForTimeout(300)
await page.locator('[data-home-card="zones"]').screenshot({ path: `${outDir}/zona-hr-terang.png` })

check('tanpa error di konsol', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
