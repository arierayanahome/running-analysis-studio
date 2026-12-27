/**
 * Uji end-to-end v0.10.55: (1) check-in untuk hari sebelumnya (s.d. 6 hari lalu) dari form check-in;
 * (2) pratinjau data Tanya AI memuat bagian "fisiologi" (VDOT, VO2max, HR maks/istirahat, zona HR).
 * Data SINTETIS. Jam dipatok 24 Des 2026 07.00 WIB. Tidak memanggil API (hanya pratinjau).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/checkin-past-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/checkin-past'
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
await page.clock.install({ time: new Date('2026-12-24T07:00:00+07:00') })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED|Failed to load resource/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/#journal`)
await page.locator('[data-checkin-today]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'checkins', 'settings'], 'readwrite')
    for (let i = 1; i <= 8; i++) {
      const date = new Date(Date.parse('2026-12-23T00:00:00Z') - i * 3 * 86_400_000).toISOString().slice(0, 10)
      tx.objectStore('activities').put({ id: `cp-${i}`, source: 'strava', dedupeKey: `cp:${i}`, name: `Lari Rahasia ${i}`, sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: 5, movingSec: i === 2 ? 1650 : 2100, elapsedSec: 2200, elevationGainM: 10, avgHr: 150, maxHr: 172, importedAt: 1, ...(i === 2 ? { runType: { type: 'race', at: 1 } } : {}) })
    }
    tx.objectStore('checkins').put({ id: 'checkin-2026-12-21', date: '2026-12-21', sleepHours: 7, sleepQuality: 4, fatigue: 2, soreness: 2, pain: [], notes: '', rhr: 57, hrv: 44, createdAt: 1, updatedAt: 1 })
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 186, restHr: 56, lthr: null, lthrFrom: null, zeppVo2: 44, zeppLt: { hr: 168, paceSec: 352, date: '2026-12-10' }, ltSource: 'zepp', zonesManual: null } })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()

// ---------- 1) check-in kemarin ----------
await page.locator('[data-checkin-today]').click()
await page.locator('[data-checkin-days]').waitFor()
const chips = page.locator('[data-checkin-day]')
check('7 pilihan tanggal: hari ini s.d. 6 hari lalu', (await chips.count()) === 7, String(await chips.count()))
check('urutan: Hari ini, Kemarin, lalu hari & tanggal', (await chips.nth(0).innerText()).trim() === 'Hari ini' && (await chips.nth(1).innerText()).trim() === 'Kemarin' && /^Sen 21/.test((await chips.nth(3).innerText()).trim()))
check('bawaan: hari ini terpilih', (await page.locator('[data-checkin-day="2026-12-24"]').getAttribute('aria-checked')) === 'true')
check('tanggal yang sudah diisi ditandai', (await page.locator('[data-checkin-day="2026-12-21"]').getAttribute('data-filled')) !== null && /sudah diisi/.test(await page.locator('[data-checkin-day="2026-12-21"]').getAttribute('aria-label')))
await page.locator('[data-checkin-day="2026-12-23"]').click()
await page.locator('[data-checkin-past]').waitFor()
check('pilih Kemarin: judul & catatan tanggal', /Check-in 23 Des/i.test(await page.locator('[role=dialog]').innerText()) && /Mengisi untuk 23 Des/i.test(await page.locator('[data-checkin-past]').innerText()))
await page.locator('[data-checkin-field="rhr"]').fill('59')
await page.locator('[data-scale="fatigue"] [data-value="3"]').click()
await page.screenshot({ path: `${outDir}/kemarin.png` })
await page.locator('[data-checkin-form] button[type=submit]').click()
await page.locator('[data-checkin-form]').waitFor({ state: 'detached' })
const saved = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => { const q = r.result.transaction('checkins').objectStore('checkins').getAll(); q.onsuccess = () => { res(q.result); r.result.close() } }
}))
const y = saved.find((c) => c.date === '2026-12-23')
check('tersimpan untuk 23 Des (bukan hari ini)', !!y && y.rhr === 59 && y.fatigue === 3 && !saved.some((c) => c.date === '2026-12-24'), JSON.stringify(saved.map((c) => c.date)))
await page.locator('[data-checkin-row="2026-12-23"]').waitFor()
check('riwayat 14 hari menampilkan 23 Des', await page.locator('[data-checkin-row="2026-12-23"]').isVisible())

// buka lagi → pilih 21 Des → isian lama terbuka (ubah)
await page.locator('[data-checkin-today]').click()
await page.locator('[data-checkin-day="2026-12-21"]').click()
await page.locator('[data-checkin-past]').waitFor()
check('tanggal yang sudah diisi: form berisi angka lama', (await page.locator('[data-checkin-field="rhr"]').inputValue()) === '57' && /Ubah check-in 21 Des/i.test(await page.locator('[role=dialog]').innerText()))
await page.keyboard.press('Escape')
await page.locator('[data-checkin-form]').waitFor({ state: 'detached' })
await page.locator('[data-checkin-today]').click()
await page.locator('[data-checkin-days]').waitFor()
check('dibuka lagi → kembali ke hari ini', (await page.locator('[data-checkin-day="2026-12-24"]').getAttribute('aria-checked')) === 'true' && (await page.locator('[data-checkin-past]').count()) === 0)
check('baris tanggal tidak keluar layar', await page.evaluate(() => document.querySelector('[data-checkin-days]').getBoundingClientRect().right <= window.innerWidth + 1))
await page.keyboard.press('Escape')

// ---------- 2) pratinjau Tanya AI ----------
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-coach-toggle]').click()
check('persetujuan: angka fisiologis tercantum dikirim, umur tidak', /Angka fisiologis: VDOT/.test(await page.locator('[data-coach-consent]').innerText()) && /Umur, tanggal lahir & jenis kelamin/.test(await page.locator('[data-coach-consent]').innerText()))
await page.locator('[data-coach-consent]').getByText('Lihat data yang akan dikirim').click()
await page.locator('[data-coach-raw]').waitFor()
await page.evaluate(() => document.querySelectorAll('[data-coach-raw]').forEach((d) => (d.open = true))) // 15B: JSON mentah terlipat
await page.locator('[data-coach-preview]').filter({ hasNotText: 'Menyiapkan' }).waitFor()
const preview = await page.locator('[data-coach-preview]').innerText()
const js = JSON.parse(preview.slice(preview.indexOf('{'), preview.lastIndexOf('}') + 1))
const f = js.fisiologi
check('ada bagian "fisiologi"', !!f)
check('VDOT terisi + pace latihan', typeof f?.vdot?.nilai === 'number' && f.vdot.nilai > 30 && !!f.vdot.pace_latihan_perkiraan?.threshold, JSON.stringify(f?.vdot ?? null).slice(0, 120))
check('HR maks & istirahat dari isian', f?.hr_maks?.nilai === 186 && f.hr_maks.sumber === 'isian' && f.hr_istirahat?.nilai === 56 && f.hr_cadangan === 130)
check('VO2max Zepp & ambang laktat Zepp', f?.vo2max_jam_zepp === 44 && f.ambang_laktat_zepp?.hr === 168 && f.lthr?.nilai === 168)
check('zona HR 5 baris (LTHR)', f?.zona_hr?.zona?.length === 5 && /LTHR/.test(f.zona_hr.metode))
check('VO2max dari HR: null + alasan (tanpa rekaman)', f?.vo2max_dari_hr?.nilai_ml_kg_mnt === null && typeof f.vo2max_dari_hr.alasan === 'string')
check('tanpa nama lari / umur', !/Rahasia|tanggal_lahir|"umur"/.test(preview))

check('tanpa error halaman', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
