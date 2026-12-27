/**
 * Uji end-to-end 15F — Peta latihan: warna per jenis lari, 3 ukuran, lomba = api, jadwal terlewat, % santai
 * (Pixel 7, data sintetis).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/peta15f-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/peta15f')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

// ---------- data sintetis (tanpa data pribadi); hari ini Sabtu 19 Des 2026
const at = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+07:00`)
const runs = [
  // [id, tanggal, jam, km, jenis terkonfirmasi | null]
  ['e1', '2026-12-14', '06:00', 6, 'easy'],
  ['i1', '2026-12-16', '06:00', 7, 'interval'],
  ['u1', '2026-12-17', '06:00', 4, null], // tanpa jenis → abu-abu
  ['l1', '2026-12-13', '06:00', 12, 'long'],
  ['t1', '2026-12-12', '06:00', 3, 'tempo'],
  ['e2', '2026-12-12', '17:00', 2, 'easy'], // sehari 2 jenis → merah, tanda "2"
  ['r1', '2026-12-07', '06:00', 10, 'race'], // lomba (jenis) → api
]
const workouts = [
  ['w-0', '2026-12-14', 'easy', 6], // 15G: hari lari punya rencana sendiri → lari tidak dipindah ke 15 Des
  ['w-i', '2026-12-16', 'quality', 7],
  ['w-a', '2026-12-15', 'easy', 5], // tanpa lari → terlewat
  ['w-b', '2026-12-18', 'quality', 6, 'skipped'], // dilewati → bukan terlewat
  ['w-c', '2026-12-20', 'long', 14],
  ['w-d', '2026-12-22', 'quality', 8],
  ['w-e', '2026-12-24', 'easy', 4],
  ['w-f', '2027-01-17', 'race', 5],
].map(([id, date, kind, km, status]) => ({ id, planId: 'pp', date, week: date, phase: 'base', kind, title: kind === 'easy' ? 'Easy run' : kind === 'long' ? 'Long run' : kind, distanceKm: km, durationMin: null, paceSec: null, effort: 'Santai', description: '', key: kind === 'long', strengthTemplateId: null, status: status ?? 'planned' }))
const seed = (page) =>
  page.evaluate(
    ({ runs, workouts, starts }) =>
      new Promise((res) => {
        const r = indexedDB.open('running-analysis-studio')
        r.onsuccess = () => {
          const db = r.result
          const tx = db.transaction(['activities', 'trainingPlans', 'planWorkouts'], 'readwrite')
          runs.forEach(([id, date, , km, type], i) =>
            tx.objectStore('activities').put({ id, source: 'strava', dedupeKey: `f:${id}`, name: `Lari ${id}`, sport: 'run', sportRaw: 'Run', startTime: starts[i], date, distanceKm: km, movingSec: km * 360, elapsedSec: km * 370, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 1, checkedAt: 1, ...(type ? { runType: { type, confirmedAt: 1 } } : {}) }),
          )
          tx.objectStore('trainingPlans').put({ id: 'pp', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'r1', name: 'BTN 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }], settings: { runDays: [1, 2, 4, 5], longRunDay: 0, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
          workouts.forEach((w) => tx.objectStore('planWorkouts').put(w))
          tx.oncomplete = () => {
            db.close()
            res()
          }
        }
      }),
    { runs, workouts, starts: runs.map(([, d, t]) => at(d, t)) },
  )

const browser = await chromium.launch()
const errors = []
const context = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 2, timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/#runs`)
await page.waitForTimeout(800)
await seed(page)
await page.goto(`${BASE}/#runs/progress/peta`)
await page.reload()
const tm = page.locator('[data-training-map]')
await tm.locator('[data-map-grid]').waitFor({ timeout: 15000 })
const cell = (root, date) => root.locator(`[data-map-day="${date}"]`).first()
const cat = async (root, date) => (await cell(root, date).locator('[data-map-cat]').getAttribute('data-map-cat').catch(() => null)) ?? null
const width = (root, date) => cell(root, date).locator('[data-map-cat]').evaluate((e) => e.getBoundingClientRect().width)

// ---------- A) warna per jenis lari (12 minggu terakhir)
check('easy = hijau', (await cat(tm, '2026-12-14')) === 'easy')
check('interval = merah + titik putih (tanpa angka)', (await cat(tm, '2026-12-16')) === 'quality' && (await cell(tm, '2026-12-16').locator('.bg-white').count()) === 1)
check('long run = kuning, ≥10 km berangka', (await cat(tm, '2026-12-13')) === 'other' && (await cell(tm, '2026-12-13').innerText()).trim() === '12')
check('jenis belum diketahui = abu-abu', (await cat(tm, '2026-12-17')) === 'unknown')
check('sehari tempo + easy → merah (paling berat) + tanda "2"', (await cat(tm, '2026-12-12')) === 'quality' && (await cell(tm, '2026-12-12').locator('[data-map-badge="2"]').count()) === 1)
check('lari berjenis lomba = api', (await cell(tm, '2026-12-07').getAttribute('data-kind')) === 'race' && (await cell(tm, '2026-12-07').locator('[data-map-race="done"] svg').count()) === 1)
const [w4, w6, w12] = [await width(tm, '2026-12-17'), await width(tm, '2026-12-14'), await width(tm, '2026-12-13')]
check('3 ukuran: < 5 km < 5–10 km < ≥ 10 km', w4 < w6 && w6 < w12 && Math.abs(w12 - 27) < 1.5, `${w4} / ${w6} / ${w12}`)
const short = await tm.locator('[data-map-legend-short]').innerText()
check('15I: legenda ringkas 1 baris, hanya simbol yang ada di peta', (await tm.locator('[data-map-legend-short]').evaluate((e) => e.getBoundingClientRect().height)) <= 20 && !/ukuran/.test(short), short.replace(/\n/g, ' '))
await tm.locator('[data-map-legend-info]').click()
const legend = await tm.locator('[data-map-legend-full]').innerText()
check('legenda: 4 warna + lomba + ukuran', ['easy', 'long/lainnya', 'tempo/interval', 'belum diketahui', 'lomba', '<5 km', '5–10 km', '≥10 km'].every((t) => legend.includes(t)), legend.replace(/\n/g, ' '))
const sub11 = await tm.locator('[data-map-week-sub]').nth(-1).innerText().catch(() => '')
check('minggu ini: santai 35% (6 dari 17 km)', (await tm.locator('[data-map-week="11"] [data-map-week-sub="easy"]').innerText()) === 'santai 35%', sub11)
check('minggu lalu: lomba tidak dihitung → santai 12% (2 dari 17 km)', (await tm.locator('[data-map-week="10"] [data-map-week-sub="easy"]').innerText()) === 'santai 12%')
await tm.screenshot({ path: `${outDir}/peta-warna.png` })

// ---------- B) ubah jenis lari abu-abu → bulatan berwarna
await cell(tm, '2026-12-17').click()
const ds = page.locator('[data-day-sheet="2026-12-17"]')
await ds.waitFor()
await ds.locator('[data-day-type-edit]').click()
await ds.locator('[data-day-type-option="easy"]').click()
await page.waitForTimeout(800)
await page.keyboard.press('Escape')
await page.waitForTimeout(400)
check('pilih jenis "Easy" di popup → bulatan jadi hijau', (await cat(tm, '2026-12-17')) === 'easy')
check('% santai minggu ini ikut naik (10 dari 17 km = 59%)', (await tm.locator('[data-map-week="11"] [data-map-week-sub="easy"]').innerText()) === 'santai 59%')

// ---------- C) Menuju lomba: rencana berwarna + jadwal terlewat
await tm.locator('[data-map-mode="next"]').click()
await page.waitForTimeout(300)
check('jadwal lewat tanpa lari = garis putus-putus abu-abu', (await cell(tm, '2026-12-15').getAttribute('data-kind')) === 'missed' && (await cat(tm, '2026-12-15')) === 'missed')
check('sesi yang ditandai Lewati: bukan terlewat', (await cell(tm, '2026-12-18').getAttribute('data-kind')) === 'empty')
check('rencana long run = garis kuning, interval = garis merah', (await cell(tm, '2026-12-20').getAttribute('data-kind')) === 'plan' && (await cat(tm, '2026-12-20')) === 'other' && (await cat(tm, '2026-12-22')) === 'quality')
check('kolom kanan: "1 terlewat"', (await tm.locator('[data-map-week-sub="missed"]').first().innerText()) === '1 terlewat')
check('lomba nanti = garis oranye + api', (await cell(tm, '2027-01-17').locator('[data-map-race="future"]').count()) === 1)
check('legenda Menuju lomba: rencana + terlewat (baris ringkas)', /rencana/.test(await tm.locator('[data-map-legend-short]').innerText()) && /terlewat/.test(await tm.locator('[data-map-legend-short]').innerText()))
await tm.screenshot({ path: `${outDir}/menuju-lomba.png` })
await cell(tm, '2026-12-15').click()
const ms = page.locator('[data-day-sheet="2026-12-15"] [data-day-item="missed"]')
await ms.waitFor({ timeout: 5000 })
const mt = await ms.innerText()
check('popup jadwal terlewat: label "Terlewat" + arahan Selesai/Lewati di Jadwal', /Terlewat/.test(mt) && /Easy run · 5 km/.test(mt) && /Selesai/.test(mt) && /Lewati/.test(mt), mt.replace(/\n/g, ' '))
await page.screenshot({ path: `${outDir}/popup-terlewat.png` })
await page.keyboard.press('Escape')

// ---------- D) gambar share ikut warna baru (digambar tanpa error)
await tm.locator('[data-map-mode="recent"]').click()
await tm.locator('[data-map-share-open]').click()
const sheet = page.locator('[data-map-share]')
await sheet.waitFor()
await page.waitForTimeout(300)
const greenPx = await sheet.locator('[data-map-canvas]').evaluate((c) => {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
  let n = 0
  for (let i = 0; i < d.length; i += 16) if (d[i] < 90 && d[i + 1] > 190 && d[i + 2] > 120 && d[i + 2] < 180) n++
  return n
})
check('gambar share memakai warna jenis lari (ada piksel hijau)', greenPx > 50, String(greenPx))
await sheet.locator('[data-map-canvas]').evaluate((c) => c.toDataURL()).then(async (url) => {
  const p2 = await context.newPage()
  await p2.setContent(`<img src="${url}" style="width:540px">`)
  await p2.locator('img').screenshot({ path: `${outDir}/share.png` })
  await p2.close()
})
await page.keyboard.press('Escape')

// ---------- E) Jadwal
await page.goto(`${BASE}/#training/plan`)
const card = page.locator('[data-next-race-map="r1"]')
await card.waitFor({ timeout: 15000 })
check('Jadwal: terlewat & rencana berwarna juga tampil', (await cell(card, '2026-12-15').getAttribute('data-kind')) === 'missed' && (await cat(card, '2026-12-22')) === 'quality')
await card.screenshot({ path: `${outDir}/jadwal.png` })

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lolos`)
process.exit(ok === results.length ? 0 : 1)
