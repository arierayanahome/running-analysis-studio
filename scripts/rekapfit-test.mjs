// 0.11.46: rekap kebugaran mingguan di Lari › Progres. Data sintetis, jam dipatok.
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const out = process.argv[2] ?? 'rekapfit-out'
mkdirSync(out, { recursive: true })
let gagal = 0
const check = (n, ok, info = '') => { if (!ok) gagal++; console.log(`${ok ? '✓' : '✗'} ${n}${info ? ` — ${info}` : ''}`) }
const br = await chromium.launch()
const cx = await br.newContext({ ...devices['Pixel 7'], viewport: { width: 360, height: 800 }, timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
const p = await cx.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
const card = p.locator('[data-weekly-fitness]')
const buka = async (t, kosong = false) => { await p.clock.setFixedTime(new Date(t)); await p.goto(`${BASE}/#runs/progress`); await p.reload(); if (!kosong) await p.locator('[data-key-numbers]').waitFor() }
const teks = async () => (await card.innerText()).replace(/\s+/g, ' ')
/** lari: [id, tanggal, jenis, [[menit, pace, hr]]] */
const isi = (runs) => p.evaluate((runs) => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'activityStreams', 'settings'], 'readwrite')
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: 50, lthr: null, zeppVo2: null, lthrFrom: null } })
    for (const [id, date, type, segs] of runs) {
      const t = [0], d = [0], hr = [segs[0][2]], moving = [true]
      for (const [min, pace, h] of segs) for (let k = 0; k < min * 60; k++) { t.push(t.at(-1) + 1); d.push(d.at(-1) + 1000 / pace); hr.push(h); moving.push(true) }
      const startTime = Date.parse(`${date}T06:00:00+07:00`)
      const avg = Math.round(hr.reduce((a, b) => a + b, 0) / hr.length)
      tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: id, name: `${type} ${date}`, sport: 'run', sportRaw: 'running', startTime, date, distanceKm: Math.round(d.at(-1)) / 1000, movingSec: t.at(-1), elapsedSec: t.at(-1), elevationGainM: 0, avgHr: avg, maxHr: Math.max(...hr), importedAt: 1, checkedAt: 1, runType: { type, confirmedAt: 1 } })
      tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: id, startTime, t, d, moving, ele: null, hr, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
    tx.oncomplete = () => { db.close(); res() }
  }
}), runs)

await buka('2027-01-03T06:30:00+07:00', true)
await p.waitForTimeout(700)
check('tanpa data: kartu tidak tampil', (await card.count()) === 0)
const easy = ['2026-11-04', '2026-11-08', '2026-11-11', '2026-11-15', '2026-11-22', '2026-11-29', '2026-12-06', '2026-12-10', '2026-12-16', '2026-12-23', '2026-12-27'].map((d, i) => [`e${i}`, d, 'easy', [[42, 390, d < '2026-12-01' ? 152 : 147]]])
await isi([...easy, ['tt1', '2026-12-20', 'race', [[23.55, 282.6, 176]]]])

await buka('2027-01-03T06:30:00+07:00')
await card.waitFor()
check('Minggu 06.30 tanpa lari: masih rekap Minggu lalu', (await card.getAttribute('data-weekly-fitness')) === '2026-12-27' && /Kebugaran minggu lalu/.test(await teks()))
await buka('2027-01-03T09:00:00+07:00')
await card.waitFor()
let t = await teks()
check('Minggu 09.00 tanpa lari: rekap baru', (await card.getAttribute('data-weekly-fitness')) === '2027-01-03' && /Kebugaran minggu ini 28 Des – 3 Jan/.test(t) && /tanpa lari hari itu/.test(t), t)
check('VDOT tetap + dasar 5K 20 Des berlaku s.d. 31 Jan', (await p.locator('[data-fitness-num="vdot"]').getAttribute('data-dir')) === 'same' && /Dasar VDOT: 5K 23:3\d, 20 Des s\.d\. 31 Jan/.test(t))
await isi([['long', '2027-01-03', 'long', [[90, 400, 149]]]])
await buka('2027-01-03T08:45:00+07:00')
await card.waitFor()
t = await teks()
check('lari Minggu masuk sebelum jam 9: rekap langsung muncul', (await card.getAttribute('data-weekly-fitness')) === '2027-01-03' && /termasuk long run 13,5 km/.test(t))
check('kartu di atas Ringkasan progres, muat di layar', await p.evaluate(() => { const a = document.querySelector('[data-weekly-fitness]').getBoundingClientRect(), b = document.querySelector('[data-key-numbers]').getBoundingClientRect(); return a.bottom < b.top && document.documentElement.scrollWidth <= 360 }))
await card.screenshot({ path: `${out}/1-biasa.png` })
// angka VDOT rekap = angka yang dihitung halaman lain pada hari yang sama
const rekapV = (await p.locator('[data-fitness-num="vo2"] p').nth(1).innerText()).trim()
const utama = (await p.locator('[data-key-numbers]').innerText()).replace(/\s+/g, ' ')
check('VO2max sama dengan Ringkasan progres di hari Minggu', utama.includes(rekapV.replace(/,0$/, '')), `${rekapV} | ${utama.slice(0, 60)}`)

await isi([['tt2', '2027-01-13', 'race', [[22.9, 274.8, 177]]]])
await buka('2027-01-16T12:00:00+07:00')
await card.waitFor()
check('tengah minggu: rekap tidak ikut berubah oleh lari baru', (await card.getAttribute('data-weekly-fitness')) === '2027-01-10' && /20 Des/.test(await teks()))
await buka('2027-01-17T09:10:00+07:00')
await card.waitFor()
t = await teks()
check('VDOT naik: disebut lari penyebabnya', (await p.locator('[data-fitness-num="vdot"]').getAttribute('data-dir')) === 'up' && /VDOT naik berkat 5K hari Rabu/.test(t) && /s\.d\. 24 Feb/.test(t), t)
await card.screenshot({ path: `${out}/2-naik.png` })
await buka('2027-02-21T09:10:00+07:00')
await card.waitFor()
t = await teks()
check('hampir habis: sisa hari + saran time trial', (await p.locator('[data-fitness-basis]').getAttribute('data-fitness-basis')) === 'warn' && /sisa 3 hari/.test(t) && /time trial 5K/.test(t), t)
await card.screenshot({ path: `${out}/3-habis.png` })
await p.goto(`${BASE}/#dashboard`)
await p.waitForTimeout(600)
check('Dashboard tidak berisi kartu ini', (await card.count()) === 0)
check('tanpa error halaman', !errs.length, errs.join('; '))
await br.close()
console.log(gagal ? `${gagal} gagal` : 'semua lulus')
process.exit(gagal ? 1 : 0)
