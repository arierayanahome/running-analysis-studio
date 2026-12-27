/**
 * Uji end-to-end Paket B (Rekap tahunan + Story PNG) — Pixel 7.
 * Data sintetis disuntik ke IndexedDB. Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/rekap14b-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/rekap14b'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const errors = []
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', acceptDownloads: true })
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
const act = (id, date, km, sec, elev = 20) => ({ id, source: 'gpx', dedupeKey: id, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: km, movingSec: sec, elapsedSec: sec + 20, elevationGainM: elev, avgHr: 150, maxHr: 170, importedAt: 1 })

// ---- data sintetis: Senin/Rabu/Sabtu sepanjang 2026 s.d. 23 Des, km naik per bulan; 2025: 3 lari
const DAY = 86_400_000
const acts = []
const monthKm = Array(12).fill(0)
for (let t = Date.parse('2026-01-01T00:00:00Z'); t <= Date.parse('2026-12-23T00:00:00Z'); t += DAY) {
  const d = new Date(t)
  const dow = d.getUTCDay()
  if (![1, 3, 6].includes(dow)) continue
  const date = d.toISOString().slice(0, 10)
  const m = d.getUTCMonth()
  const km = dow === 6 ? 8 + Math.floor(m / 2) : 4 + (m >= 9 ? 1 : 0)
  acts.push(act(`y-${date}`, date, km, km * 400))
  monthKm[m] += km
}
// lomba: 5K 4 Okt (Minggu) & 10K 15 Nov (Minggu)
acts.push(act('race-5k', '2026-10-04', 5, 1700), act('race-10k', '2026-11-15', 10, 3680))
monthKm[9] += 5
monthKm[10] += 10
const prev = [act('p1', '2025-04-01', 6, 2500), act('p2', '2025-12-01', 5, 2100), act('p3', '2025-12-30', 7, 2900)]
const totalKm = Math.round(monthKm.reduce((a, b) => a + b, 0) * 10) / 10
const runs = acts.length
// GPS: satu lari 6 km di 2026-09-12 dengan 5 km tercepat 27:30 (330 dtk/km)
const gpsId = 'y-2026-09-12'
const t = [0], d = [0], moving = [true]
for (let k = 0; k < 6 * 330; k++) { t.push(t.at(-1) + 1); d.push(d.at(-1) + 1000 / 330); moving.push(true) }
const stream = { activityId: gpsId, version: 1, source: 'gpx', fileName: 'x.gpx', startTime: Date.parse('2026-09-12T06:00:00+07:00'), t, d, moving, ele: null, hr: null, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 }
const best = monthKm.indexOf(Math.max(...monthKm))

const a = await open('2026-12-24T07:00:00+07:00')
await put(a, {
  activities: [...acts, ...prev],
  activityStreams: [stream],
  checkins: [{ id: 'checkin-2026-06-01', date: '2026-06-01', sleepHours: 7, sleepQuality: 3, fatigue: 2, soreness: 2, pain: [], notes: '', rhr: 55, createdAt: 1, updatedAt: 1 }],
  settings: [{ id: 'raceCalendar', key: 'raceCalendar', value: [
    { id: 'c5', name: 'Fun Run 5K', date: '2026-10-04', distanceKm: 5, targetSec: 1800, registered: true, createdAt: 1 },
    { id: 'c10', name: 'Kota 10K', date: '2026-11-15', distanceKm: 10, targetSec: 3600, registered: true, createdAt: 1 },
  ] }],
})
await a.reload()
await a.locator('[data-home-readiness]').waitFor()
check('chip Beranda "Rekap 2026 siap" (Lengkap)', (await a.locator('[data-home-rekap="2026"]').count()) === 1)
await tapMenu(a, '[data-view-switch="Beranda"] [data-view="compact"]')
check('chip juga di Ringkas', (await a.locator('[data-home-rekap="2026"]').count()) === 1)
await a.locator('[data-home-rekap]').click()
await a.locator('[data-rekap="2026"] [data-rekap-km]').waitFor({ timeout: 20000 })
check('tap chip → Progres › Rekap tahunan terbuka', (await a.locator('[data-fold="rekap"][data-open="true"]').count()) === 1)
const kmTxt = (await a.locator('[data-rekap-km]').textContent()).replace(/\s+/g, ' ')
check('km total = jumlah lari 2026', kmTxt === `${Math.round(totalKm).toLocaleString('id-ID')} km`, `${kmTxt} vs ${totalKm}`)
check('label s.d. 24 Des', /Rekap 2026 · s\.d\. 24 Des/.test(await a.locator('[data-rekap-label]').textContent()))
const tile = async (id) => (await a.locator(`[data-rekap-tile="${id}"] p`).first().textContent()).trim()
check('jumlah lari & hari aktif', (await tile('runs')) === String(runs) && Number(await tile('days')) === runs, `${await tile('runs')} / ${await tile('days')}`)
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
check('bulan terbaik', (await a.locator('[data-rekap-best-month]').textContent()).includes(`${MON[best]} · ${monthKm[best].toLocaleString('id-ID')} km`), await a.locator('[data-rekap-best-month]').textContent())
const row = async (id) => (await a.locator(`[data-rekap-row="${id}"]`).textContent()).replace(/\s+/g, ' ')
check('rekor 5K dari segmen GPS (lebih cepat dari lomba)', /segmen GPS · 12 Sep/.test(await row('best-5k')) && /27:30/.test(await row('best-5k')), await row('best-5k'))
check('rekor 10K dari lomba', /lomba · 15 Nov/.test(await row('best-10k')) && /1:01:40/.test(await row('best-10k')), await row('best-10k'))
check('lomba + selisih target', /−1:20 dari target/.test(await row('race-2026-10-04')) && /\+1:40 dari target/.test(await row('race-2026-11-15')))
check('pembanding tahun lalu', /Dibanding 2025/.test(await row('vslast')) && /11 km · 2 lari/.test(await row('vslast')), await row('vslast'))
check('konsistensi: minggu ada lari', /Minggu ada lari\s*5[12]\/52/.test(await row('weeks')), await row('weeks'))
check('kesehatan tampil di kartu', /7 j/.test(await row('sleep')))
await a.locator('[data-fold="rekap"]').screenshot({ path: `${outDir}/01-rekap-kartu.png` })

// ---- Story
await a.locator('[data-rekap-share]').click()
await a.locator('[data-rekap-canvas][data-ready="1"]').waitFor()
const info = async () => a.evaluate(() => { const c = document.querySelector('[data-rekap-canvas]'); const p = c.getContext('2d').getImageData(5, 5, 1, 1).data; return { w: c.width, h: c.height, px: [...p].slice(0, 3).join(',') } })
const dark = await info()
check('Story 1080×1920, tema gelap', dark.w === 1080 && dark.h === 1920 && dark.px === '10,13,18', JSON.stringify(dark))
const savePng = async (n) => { const url = await a.evaluate(() => document.querySelector('[data-rekap-canvas]').toDataURL('image/png')); writeFileSync(`${outDir}/${n}.png`, Buffer.from(url.split(',')[1], 'base64')) }
await savePng('02-story-gelap')
const fontOk = await a.evaluate(() => document.fonts.check('800 100px "Barlow Condensed"'))
check('font Barlow Condensed termuat (lokal)', fontOk)
await a.locator('[data-rekap-theme="volt"]').click()
await a.waitForFunction(() => document.querySelector('[data-rekap-canvas]')?.dataset.ready === '1' && document.querySelector('[data-rekap-canvas]').getContext('2d').getImageData(5, 5, 1, 1).data[0] === 215)
check('tema volt', (await info()).px === '215,255,58')
await savePng('03-story-volt')
await a.locator('[data-rekap-health]').check()
await a.waitForTimeout(300)
await savePng('04-story-volt-kesehatan')
const [dl] = await Promise.all([a.waitForEvent('download'), a.locator('[data-rekap-save]').click()])
check('Simpan PNG: nama file', dl.suggestedFilename() === 'rekap-lari-2026-volt.png', dl.suggestedFilename())
await a.keyboard.press('Escape')

// ---- pindah tahun
await a.locator('[data-rekap-prev]').click()
await a.locator('[data-rekap="2025"] [data-rekap-km]').waitFor()
const l25 = (await a.locator('[data-rekap-label]').textContent()).trim()
const k25 = (await a.locator('[data-rekap-km]').textContent()).replace(/\s+/g, ' ').trim()
check('tahun 2025: penuh, 18 km', l25 === 'Rekap 2025' && k25 === '18 km', `${l25} · ${k25}`)
check('tombol tahun sebelumnya mati di tahun pertama', await a.locator('[data-rekap-prev]').isDisabled())

// ---- chip hilang setelah dibuka
await a.goto(`${BASE}/`)
await a.locator('[data-home-readiness]').waitFor()
await a.waitForTimeout(300)
check('chip hilang setelah rekap dibuka', (await a.locator('[data-home-rekap]').count()) === 0)
await a.close()

// ---- Februari: tidak ada chip
const b = await open('2027-02-02T07:00:00+07:00')
check('Februari: tanpa chip rekap', (await b.locator('[data-home-rekap]').count()) === 0)
await b.close()

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
