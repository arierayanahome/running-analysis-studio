/**
 * Uji end-to-end 0.11.21 — suhu lari otomatis dari file impor (sensor jam di GPX, cuaca di activities.csv Strava).
 * File SINTETIS dibuat di folder output (tanpa data pribadi). Pixel 7, zona WIB.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/suhuauto-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/suhuauto')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

// GPX jam: 18 Des 06:00 WIB, ±5 km / 30 menit, sensor suhu 33°C
const t0 = Date.parse('2026-12-18T06:00:00+07:00')
const pts = Array.from({ length: 361 }, (_, i) => `<trkpt lat="${(-6.2 + i * 0.0001249).toFixed(7)}" lon="106.8"><time>${new Date(t0 + i * 5000).toISOString().replace('.000', '')}</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${140 + (i % 5)}</gpxtpx:hr><gpxtpx:atemp>${32 + (i % 3)}</gpxtpx:atemp></gpxtpx:TrackPointExtension></extensions></trkpt>`).join('\n')
const gpxPath = `${outDir}/jam-suhu.gpx`
writeFileSync(gpxPath, `<?xml version="1.0"?><gpx version="1.1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"><trk><name>Lari pagi uji</name><type>running</type><trkseg>${pts}</trkseg></trk></gpx>`)
// activities.csv Strava: lari yang sama (28,4°C) + lari lama tanpa GPX (hujan)
const HEAD = 'Activity ID,Activity Date,Activity Name,Activity Type,Elapsed Time,Distance,Moving Time,Distance,Average Heart Rate,Weather Condition,Weather Temperature'
const csv = (temp1) => [HEAD, `90001,"Dec 17, 2026, 11:00:00 PM",Lari pagi,Run,1810,5.00,1800,5000.0,142,partly-cloudy-day,${temp1}`, `90002,"Dec 14, 2026, 11:00:00 PM",Lari santai,Run,2500,6.00,2400,6000.0,138,rain,25.1`].join('\n')
const csvPath = `${outDir}/activities.csv`
writeFileSync(csvPath, csv('28.4'))
const csv2Path = `${outDir}/arsip-baru/activities.csv`
mkdirSync(`${outDir}/arsip-baru`, { recursive: true })
writeFileSync(csv2Path, csv('31'))

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } })
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const runs = () =>
  page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('running-analysis-studio')
    r.onsuccess = () => {
      const q = r.result.transaction('activities').objectStore('activities').getAll()
      q.onsuccess = () => (r.result.close(), res(q.result.sort((a, b) => b.startTime - a.startTime)))
    }
  }))
const closeSheet = async () => {
  const s = page.locator('[data-run-check]')
  if (await s.count()) {
    await s.locator('[data-check-skip], button:has-text("Lewati")').first().click().catch(() => page.keyboard.press('Escape'))
    await s.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
  }
}

// A) GPX jam → Cek lari terisi suhu sensor jam
await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').waitFor({ state: 'attached' })
await page.getByTestId('activity-input').setInputFiles([gpxPath])
const sheet = page.locator('[data-run-check]')
await sheet.waitFor({ timeout: 20000 })
const heatBox = sheet.locator('[data-check-heat]')
const note = sheet.locator('[data-check-heat-auto]')
await note.waitFor({ timeout: 10000 })
const noteText = (await note.innerText()).replace(/\s+/g, ' ')
check('GPX jam: Cek lari terisi ≥ 30°C dari sensor jam (33°C) + peringatan sensor pergelangan', (await heatBox.getAttribute('data-check-heat')) === '3' && (await note.getAttribute('data-check-heat-auto')) === 'watch' && /sensor jam · 33°C/.test(noteText) && /lebih tinggi dari suhu udara/.test(noteText), noteText)
await heatBox.screenshot({ path: `${outDir}/a-cek-lari-jam.png` })
await sheet.locator('[data-check-save]').click()
await sheet.waitFor({ state: 'detached', timeout: 10000 })
await page.locator('[data-summary-done]').click() // 0.11.42: ringkasan lari muncul setelah Simpan
let [r1] = await runs()
check('disimpan tanpa diubah → tetap otomatis (bukan pilihan manual)', r1.heat === undefined && r1.heatAuto?.source === 'watch' && r1.heatAuto?.tempC === 33, JSON.stringify(r1.heatAuto))
check('hasil import: 1 lari mendapat suhu otomatis', (await page.locator('[data-heat-filled]').getAttribute('data-heat-filled').catch(() => null)) === '1')

// B) activities.csv Strava → lari yang sama diganti suhu Strava, lari lama baru (hujan)
await page.getByTestId('activity-input').setInputFiles([csvPath])
await page.locator('[data-import-report]').waitFor({ timeout: 20000 })
await page.waitForTimeout(500)
await closeSheet()
const rep = await page.locator('[data-import-report]').innerText()
let list = await runs()
r1 = list.find((a) => a.date === '2026-12-18')
const r2 = list.find((a) => a.date === '2026-12-15')
check('CSV Strava: lari GPX dikenali sebagai lari yang sama (tidak dobel)', list.length === 2, `${list.length} lari`)
check('suhu sensor jam diganti cuaca Strava 28,4°C (27–29°C)', JSON.stringify(r1.heatAuto) === '{"level":2,"tempC":28.4,"source":"strava"}', JSON.stringify(r1.heatAuto))
check('lari lama dari CSV: kondisi hujan tercatat', r2?.heatAuto?.level === 'rain' && r2.heatAuto.tempC === 25.1, JSON.stringify(r2?.heatAuto))
check('hasil import menyebut 2 lari mendapat suhu otomatis', (await page.locator('[data-heat-filled]').getAttribute('data-heat-filled')) === '2' && /suhu otomatis/.test(rep), rep.replace(/\s+/g, ' ').slice(0, 160))
check('koordinat tidak tersimpan di data lari', !/"lat"|"lon"|-6\.2/.test(JSON.stringify(list)))
await page.locator('[data-import-report]').screenshot({ path: `${outDir}/b-hasil-import.png` })

// C) detail lari: suhu + sumber
await page.goto(`${BASE}/#runs/${r1.id}`)
const feel = page.locator('[data-run-feel-heat]')
await feel.waitFor({ timeout: 20000 })
check('detail lari: "28,4°C (Strava)" di baris rasa badan', (await feel.getAttribute('data-run-feel-heat')) === 'strava' && (await feel.innerText()) === '28,4°C (Strava)', await feel.innerText())
check('kartu rasa badan tetap "Isi sekarang" (suhu otomatis tidak dianggap sudah diisi)', (await page.locator('[data-run-feel]').getAttribute('data-run-feel')) === 'empty')
await page.locator('[data-run-feel]').screenshot({ path: `${outDir}/c-detail.png` })

// D) konfirmasi di Cek lari → jadi pilihan manual
await page.locator('[data-run-feel-edit]').click()
const s2 = page.locator('[data-run-check]')
await s2.waitFor({ timeout: 10000 })
check('Cek lari: terisi 27–29°C "Otomatis dari Strava · 28,4°C"', (await s2.locator('[data-check-heat]').getAttribute('data-check-heat')) === '2' && /Otomatis dari Strava · 28,4°C/.test(await s2.locator('[data-check-heat-auto]').innerText()))
await s2.locator('[data-check-heat-choice="2"]').click()
check('ketuk pilihan yang sama = konfirmasi (tetap terpilih, catatan otomatis hilang)', (await s2.locator('[data-check-heat]').getAttribute('data-check-heat')) === '2' && (await s2.locator('[data-check-heat-auto]').count()) === 0)
await s2.locator('[data-check-save]').click()
await s2.waitFor({ state: 'detached', timeout: 10000 })
r1 = (await runs()).find((a) => a.id === r1.id)
check('tersimpan sebagai pilihan manual 27–29°C', r1.heat === 2)
check('detail lari: suhu manual tampil seperti biasa', (await feel.getAttribute('data-run-feel-heat')) === 'manual' && (await feel.innerText()) === '27–29°C', await feel.innerText())

// E) arsip baru dengan suhu lain → pilihan manual tidak berubah
await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').waitFor({ state: 'attached' })
await page.getByTestId('activity-input').setInputFiles([csv2Path])
await page.locator('[data-import-report]').waitFor({ timeout: 20000 })
await closeSheet()
r1 = (await runs()).find((a) => a.id === r1.id)
check('import ulang: pilihan manual & suhu Strava lama tidak ditimpa', r1.heat === 2 && r1.heatAuto.tempC === 28.4, JSON.stringify({ heat: r1.heat, auto: r1.heatAuto }))
check('tanpa error halaman', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
