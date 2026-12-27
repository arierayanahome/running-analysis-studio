/**
 * Uji end-to-end Paket L (rekor pribadi, evaluasi lomba, masa taper) — Pixel 7, jam dipatok Sabtu 19 Des 2026.
 * Data sintetis saja (fixture repo). Lomba 5K 12 Des cocok dengan fixture fartlek 5,15 km; lomba 10K 26 Des → taper.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/rapi14l-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/rapi14l'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 2, timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const sheet = page.locator('[data-race-review-sheet]')

// 1) Jadwal lomba dulu, lalu import → popup "Lomba terdeteksi"
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-greeting]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['settings'], 'readwrite')
    tx.objectStore('settings').put({ id: 'raceCalendar', key: 'raceCalendar', value: [
      { id: 'c5', name: 'Lomba 5K Uji', date: '2026-12-12', distanceKm: 5, registered: true, targetSec: 1800, createdAt: 1 },
      { id: 'c10', name: 'Lomba 10K Akhir', date: '2026-12-26', distanceKm: 10, registered: true, targetSec: 3600, createdAt: 1 },
    ] })
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.goto(`${BASE}/#runs`)
await page.reload()
check('belum ada lari lomba → tanpa popup', (await sheet.count()) === 0)
await page.getByTestId('activity-input').setInputFiles(['tests/fixtures/strava/monthly-6m.csv', 'tests/fixtures/gpx/zepp-easy-run.gpx', 'tests/fixtures/gpx/zepp-fartlek.gpx', 'tests/fixtures/gpx/zepp-long-run.gpx'].map((f) => resolve(f)))
await page.locator('[data-import-report]').waitFor()
await sheet.waitFor({ timeout: 10000 })
const st = await sheet.innerText()
check('popup "Lomba terdeteksi" untuk Lomba 5K Uji (lari 5,15 km)', (await sheet.getAttribute('data-race-review-sheet')) === 'c5' && /Lomba 5K Uji — benar ini lombanya\?/.test(st) && /5,15 km \(GPS\)/.test(st), st.replace(/\n/g, ' | ').slice(0, 160))
await page.screenshot({ path: `${outDir}/popup.png` })
// "Nanti" → hilang untuk sesi ini
await page.locator('[data-review-later]').click()
check('"Nanti" menutup popup', (await sheet.count()) === 0)
await page.reload()
await sheet.waitFor()
check('muncul lagi setelah dibuka ulang (belum dijawab)', (await sheet.count()) === 1)
await page.locator('[data-answer-official]').fill('27:1x')
check('waktu resmi salah format → tombol nonaktif', await page.locator('[data-review-save]').isDisabled())
await page.locator('[data-answer-official]').fill('27:12')
for (const a of ['rpe:9', 'weather:hot', 'start:fast', 'sleep:5to7', 'pain:none']) await page.locator(`[data-answer="${a}"]`).click()
await page.locator('[data-review-save]').click()
await page.waitForFunction(() => location.hash.includes('race/c5'))
await page.locator('[data-race-eval]').waitFor()
check('simpan → ke halaman lomba, popup tidak muncul lagi', (await sheet.count()) === 0)

// 2) Evaluasi di kartu Hasil lomba
const res = await page.locator('[data-race-result]').innerText()
check('waktu resmi 27:12 dipakai', /27:12/.test(await page.locator('[data-result-time]').innerText()) && /waktu resmi/.test(res))
check('vs target 30:00 → −2:48', /−2:48/.test(await page.locator('[data-result-vs-goal]').innerText()), await page.locator('[data-result-vs-goal]').innerText())
check('rekor 5K baru dari lomba ini', /Rekor baru: .*5K 27:12/.test(await page.locator('[data-race-eval-record]').innerText()))
const answers = await page.locator('[data-race-eval-answers]').innerText()
check('ringkasan jawaban tampil', /RPE 9/.test(answers) && /panas/.test(answers) && /start kecepatan/.test(answers), answers.replace(/\n/g, ' '))
const ins = await page.locator('[data-race-insight]').evaluateAll((els) => els.map((e) => e.getAttribute('data-race-insight')))
check('analisa: GPS beda jarak + lomba berikutnya (10K)', ins.includes('gps') && ins.includes('next') && /Buat Lomba 10K Akhir/.test(await page.locator('[data-race-insight="next"]').innerText()), ins.join(','))
check('lari ditandai lomba', (await page.locator('[data-marked-race]').count()) === 1)
await page.locator('[data-race-eval]').scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/evaluasi.png` })
// ubah jawaban
await page.locator('[data-race-eval-edit]').click()
await page.locator('[data-answer="pain:mild"]').click()
await page.locator('[data-review-save]').click()
await page.locator('[data-race-insight="pain"]').waitFor()
check('ubah jawaban → analisa nyeri (bukan diagnosis)', /bukan diagnosis/.test(await page.locator('[data-race-insight="pain"]').innerText()))

// 3) Rekor pribadi di Progres
await page.goto(`${BASE}/#runs/progress/best`)
await page.locator('[data-records]').waitFor()
const rec = Object.fromEntries(await page.locator('[data-record]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-record'), e.getAttribute('data-record-kind')])))
check('5 jarak: 1K/2K/5K/7K/10K', Object.keys(rec).join(',') === '1,2,5,7,10', JSON.stringify(rec))
check('5K = waktu resmi lomba, bertanda LOMBA & BARU (pecahkan rekor long run)', rec['5'] === 'official' && /27:12/.test(await page.locator('[data-record="5"]').innerText()) && /LOMBA/.test(await page.locator('[data-record="5"]').innerText()) && (await page.locator('[data-record="5"] [data-record-new]').count()) === 1, await page.locator('[data-record="5"]').innerText())
check('rekor pertama (tanpa rekor sebelumnya) tidak bertanda BARU', (await page.locator('[data-record="7"] [data-record-new]').count()) === 0)
check('7K dari segmen GPS', rec['7'] === 'segment')
check('tiap rekor bertautan ke larinya', (await page.locator('[data-records] a').count()) === Object.values(rec).filter((k) => k !== 'none').length)
await page.screenshot({ path: `${outDir}/rekor.png` })

// 4) Masa taper di Beranda (Lengkap & Ringkas)
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-greeting]').waitFor()
check('chip lomba selesai memakai waktu resmi', /27:12 · −2:48|27:12 · 2:48 lebih cepat|27:12/.test(await page.locator('[data-home-race-review]').innerText()), await page.locator('[data-home-race-review]').innerText())
const taper = page.locator('[data-taper]').first()
await taper.waitFor()
const tt = await taper.innerText()
check('taper Lomba 10K Akhir H-7', (await taper.getAttribute('data-taper-days')) === '7' && /Lomba 10K Akhir/i.test(tt), tt.replace(/\n/g, ' | ').slice(0, 200))
check('strip hari sampai LOMBA', (await taper.locator('[data-taper-day]').count()) === 7 && (await taper.locator('[data-taper-day="race"]').count()) === 1)
check('hanya satu panel taper', (await page.locator('[data-taper]').count()) === 1)
await taper.scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/taper.png` })

await page.setViewportSize({ width: 360, height: 780 })
check('360px: tanpa overflow horizontal', (await page.evaluate(() => document.documentElement.scrollWidth)) <= 360)
check('tanpa error konsol', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
