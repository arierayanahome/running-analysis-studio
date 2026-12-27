/**
 * Uji end-to-end Phase 9E (metronom lari) — Pixel 7, jam dipasang 18 Des 2026 (bisa dipercepat untuk berhenti otomatis).
 * Data sintetis (rekaman GPX dengan cadence) disuntik ke IndexedDB. Suara di Chromium headless diputar ke perangkat palsu;
 * perilaku layar mati / Bluetooth / musik TIDAK bisa diuji di sini.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/metronome-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/metronome'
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
await page.clock.install({ time: new Date('2026-12-18T06:00:00+07:00') })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const dbg = () => page.evaluate(() => window.__metro())
const bpm = () => page.locator('[data-metro-bpm]').getAttribute('data-metro-bpm')
const toggle = page.locator('[data-metro-toggle]')

await page.goto(`${BASE}/#training/metronome`)
await toggle.waitFor()
check('tab Latihan › Alat aktif, judul Metronom (14W)', (await page.getByRole('tab', { name: 'Alat' }).getAttribute('aria-selected')) === 'true' && /Metronom/.test(await page.locator('[data-tool-back]').innerText()))
await page.evaluate(() => document.querySelectorAll('[data-metro-fold]').forEach((d) => (d.open = true))) // 14W: setelan terlipat
check('bawaan 170 spm, belum berbunyi', (await bpm()) === '170' && (await toggle.getAttribute('data-metro-toggle')) === 'stopped')
await page.locator('[data-metro-ref]').filter({ hasNotText: 'Memuat' }).waitFor()
check('tanpa data cadence: pembanding "—", tanpa tombol persen', /—/.test(await page.locator('[data-metro-ref]').innerText()) && (await page.locator('[data-metro-preset]').count()) === 0)

// atur tempo & suara
await page.locator('[data-metro-bump="5"]').click()
await page.locator('[data-metro-bump="-1"]').click()
check('tombol +5 lalu −1 → 174', (await bpm()) === '174')
for (let i = 0; i < 12; i++) await page.locator('[data-metro-bump="5"]').click()
check('dibatasi maksimum 220', (await bpm()) === '220')
await page.locator('[data-metro-slider]').fill('174')
await page.locator('[data-metro-seg="aksen"] [data-value="4"]').click()
await page.locator('[data-metro-seg="bunyi"] [data-value="wood"]').click()
await page.locator('[data-metro-volume]').fill('50')
await page.reload()
await page.locator('[data-metro-fold]').first().waitFor()
await page.evaluate(() => document.querySelectorAll('[data-metro-fold]').forEach((d) => (d.open = true)))
await toggle.waitFor()
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('rt40-metronome')))
check('setelan tersimpan setelah reload (174, aksen 4, kayu, 50%)', (await bpm()) === '174' && (await page.locator('[data-metro-seg="aksen"] [data-value="4"]').getAttribute('aria-checked')) === 'true' && saved.sound === 'wood' && saved.volume === 0.5)

// mulai (Web Audio)
await toggle.click()
await page.locator('[data-metro-toggle="running"]').waitFor()
let d = await dbg()
check('Mulai → Web Audio loop berjalan', d.engine === 'webaudio' && d.loop === true && d.ctxState === 'running', JSON.stringify(d))
check('potongan = 4 ketukan @174 spm (aksen tiap 4)', Math.abs(d.bufferSec - (4 * 60) / 174) < 0.002, String(d.bufferSec))
check('volume 50% → gain 0,25 (kurva kuadrat)', Math.abs(d.gain - 0.25) < 0.001)
await page.locator('[data-metro-bump="1"]').click()
await page.waitForFunction(() => Math.abs(window.__metro().bufferSec - (4 * 60) / 175) < 0.002)
check('ganti tempo saat berbunyi → potongan baru 175 spm', true)
await page.locator('[data-metro-volume]').fill('100')
check('volume berubah langsung tanpa berhenti', (await dbg()).gain === 1 && (await toggle.getAttribute('data-metro-toggle')) === 'running')
await page.screenshot({ path: `${outDir}/metronom-berbunyi.png` })

// pindah tab tetap berbunyi
await page.getByRole('tab', { name: 'Jadwal' }).click()
await page.waitForTimeout(300)
check('pindah ke tab Jadwal: metronom tetap berbunyi', (await dbg()).engine === 'webaudio')
await page.getByRole('tab', { name: 'Alat' }).click()
await page.locator('[data-tool="metronome"]').click()
await toggle.waitFor()
await page.evaluate(() => document.querySelectorAll('[data-metro-fold]').forEach((d) => (d.open = true)))
check('kembali ke Metronom: status masih berbunyi', (await toggle.getAttribute('data-metro-toggle')) === 'running')
await page.clock.runFor(5000)
check('lama berbunyi tampil', /Berbunyi \d+:\d\d/.test(await page.locator('[data-metro-status]').innerText()))
await toggle.click()
await page.locator('[data-metro-toggle="stopped"]').waitFor()
check('Stop → suara berhenti', (await dbg()).engine === null)

// mode elemen audio (notifikasi)
await page.locator('[data-metro-seg="mode"] [data-value="media"]').click()
check('mode "Kontrol notifikasi": peringatan musik bisa terjeda', /musik dari aplikasi lain bisa ikut terjeda/.test(await page.locator('[data-metro-engine-hint]').innerText()))
await toggle.click()
await page.locator('[data-metro-toggle="running"]').waitFor()
await page.waitForFunction(() => Number.isFinite(window.__metro().bufferSec))
d = await dbg()
check('mode media: WAV loop ≥ 8 dtk (syarat kontrol notifikasi)', d.engine === 'media' && d.loop === true && d.bufferSec >= 8, JSON.stringify(d))
check('Media Session: judul berisi tempo', await page.evaluate(() => navigator.mediaSession?.metadata?.title === 'Metronom 175 spm'))
await toggle.click()
await page.locator('[data-metro-seg="mode"] [data-value="webaudio"]').click()

// berhenti otomatis 10 menit
await page.locator('[data-metro-seg="berhenti"] [data-value="10"]').click()
await toggle.click()
await page.locator('[data-metro-toggle="running"]').waitFor()
check('hitung mundur berhenti otomatis tampil', /berhenti dalam (10:00|9:5\d)/.test(await page.locator('[data-metro-status]').innerText()))
await page.clock.runFor(10 * 60_000 + 2000)
await page.locator('[data-metro-status="auto"]').waitFor({ timeout: 5000 }).catch(() => {})
check('setelah 10 menit → berhenti otomatis', (await page.locator('[data-metro-status]').getAttribute('data-metro-status')) === 'auto' && (await dbg()).engine === null)

// pembanding cadence dari data GPX
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'activityStreams'], 'readwrite')
    ;[['2026-12-03', 160], ['2026-12-10', 164], ['2026-12-16', 168], ['2026-10-01', 140]].forEach(([date, cad], i) => {
      const id = `mt-run-${i}`
      const n = 30 * 60 + 1
      const t = Array.from({ length: n }, (_, k) => k)
      tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: `mt:${i}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: 5, movingSec: n - 1, elapsedSec: n - 1, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 1 })
      tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: `${id}.gpx`, startTime: 0, t, d: t.map((k) => k * 2.8), moving: t.map(() => true), ele: null, hr: null, cad: t.map(() => cad), quality: { points: n, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()
await page.locator('[data-metro-fold]').first().waitFor()
await page.evaluate(() => document.querySelectorAll('[data-metro-fold]').forEach((d) => (d.open = true)))
await page.locator('[data-metro-ref="164"]').waitFor({ timeout: 5000 }).catch(() => {})
check('pembanding: rata-rata 4 minggu 164 spm dari 3 lari (lari lama tidak ikut)', /164 spm.*3 lari/.test(await page.locator('[data-metro-ref]').innerText()))
await page.locator('[data-metro-preset="3"]').click()
check('tombol +3% → 169', (await bpm()) === '169')
await page.locator('[data-metro-preset="5"]').click()
check('tombol +5% → 172', (await bpm()) === '172')

// layar tetap nyala tersimpan
await page.locator('[data-metro-wake]').check()
check('opsi layar tetap nyala tersimpan', await page.evaluate(() => JSON.parse(localStorage.getItem('rt40-metronome')).wakeLock === true))

// aksi cepat
await page.goto(`${BASE}/#dashboard`)
// 11A: Metronom tidak lagi di menu ➕ — dibuka dari tab Latihan › Metronom
await page.getByRole('button', { name: 'Aksi cepat' }).click()
await page.locator('[data-quick-action]').first().waitFor()
check('aksi cepat ➕: 5 aksi, tanpa Metronom', (await page.locator('[data-quick-action]').count()) === 5 && (await page.locator('[data-quick-action="Metronom"]').count()) === 0)
await page.keyboard.press('Escape')
await page.goto(`${BASE}/#training/metronome`)
await page.locator('[data-tool-back]').waitFor()
await page.evaluate(() => document.querySelectorAll('[data-metro-fold]').forEach((d) => (d.open = true)))
check('Latihan › Metronom terbuka', page.url().endsWith('#training/metronome'))
await toggle.waitFor()
await page.screenshot({ path: `${outDir}/metronom.png`, fullPage: true })

// terang + 360px
await page.evaluate(() => localStorage.setItem('rt40-theme', 'light'))
await page.setViewportSize({ width: 360, height: 780 })
await page.reload()
await page.locator('[data-metro-fold]').first().waitFor()
await page.evaluate(() => document.querySelectorAll('[data-metro-fold]').forEach((d) => (d.open = true)))
await toggle.waitFor()
check('360px: tab & panel tanpa overflow horizontal', await page.evaluate(() => document.documentElement.scrollWidth <= 360))
const tabsFit = await page.getByRole('tablist').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
check('360px: 4 tab Latihan muat tanpa terpotong', tabsFit)
await page.screenshot({ path: `${outDir}/metronom-terang-360.png` })
check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
