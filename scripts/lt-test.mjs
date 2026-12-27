/**
 * Uji end-to-end Phase 10O (ambang laktat Zepp vs analisa app) — Pixel 7, jam dipatok Senin 14 Des 2026.
 * Data sintetis (lari + rekaman HR 1 dtk) disuntik ke IndexedDB. Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/lt-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/lt'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
// 11B: kartu detail Progres terlipat bawaan — uji ini memeriksa isinya, jadi semua bagian dibuka
await context.addInitScript(() => localStorage.setItem('rt40-progress-open', JSON.stringify(['monthly', 'load', 'physio', 'prediction', 'intensity', 'trend', 'best', 'volume', 'habit', 'weekly', 'widget'])))
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-14T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()

// ---- data sintetis: 6 lari easy (HR 155 = terlalu tinggi untuk easy), 1 tempo, 1 tes 30 menit
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'activityStreams'], 'readwrite')
    let i = 0
    /** segs: [menit, pace dtk/km, hr] */
    const run = (date, type, segs) => {
      i++
      const id = `ph-run-${String(i).padStart(4, '0')}`
      const t = [0], d = [0], hr = [segs[0][2]], moving = [true]
      for (const [min, pace, h] of segs)
        for (let k = 0; k < min * 60; k++) {
          t.push(t.at(-1) + 1)
          d.push(d.at(-1) + 1000 / pace)
          hr.push(h)
          moving.push(true)
        }
      const sec = t.at(-1)
      const km = Math.round(d.at(-1)) / 1000
      const hrs = hr.filter((x) => x !== null)
      const startTime = Date.parse(`${date}T06:00:00+07:00`)
      tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: `ph:${i}`, name: `${type} ${date}`, sport: 'run', sportRaw: 'running', startTime, date, distanceKm: km, movingSec: sec, elapsedSec: sec, elevationGainM: 0, avgHr: Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length), maxHr: Math.max(...hrs), importedAt: 1, runType: { type, confirmedAt: 1 } })
      tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: `${id}.gpx`, startTime, t, d, moving, ele: null, hr, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
    for (const date of ['2026-11-18', '2026-11-22', '2026-11-25', '2026-11-29', '2026-12-08', '2026-12-11']) run(date, 'easy', [[40, 390, 155]])
    run('2026-12-02', 'tempo', [[10, 380, 140], [20, 300, 168], [5, 400, 135]]) // ph-run-0007
    run('2026-12-09', 'interval', [[10, 380, 140], [25, 290, 172], [3, 280, 186], [5, 400, 135]]) // ph-run-0008 = tes 30 menit
    tx.oncomplete = () => { db.close(); res() }
  }
}))

// ---- Progres: sebelum isian Zepp
await page.goto(`${BASE}/#runs/progress/physio`)
await page.reload()
const panel = page.locator('[data-physio-panel]')
await panel.waitFor()
const txt = async (sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim()
check('tabel Zepp vs Analisa app tampil; Zepp "—" + ajakan isi', (await page.locator('[data-lt-compare]').count()) === 1 && (await txt('[data-lt-zepp-hr]')) === '—' && (await txt('[data-lt-zepp-pace]')) === '—' && (await page.locator('[data-lt-zepp-empty]').count()) === 1)
const appHr = await txt('[data-lthr-value]')
check('Analisa app: LTHR otomatis + keyakinan, threshold pace VDOT', (await page.locator('[data-lthr]').getAttribute('data-lthr-source')) === 'auto' && /^\d{3}$/.test(appHr) && /\d:\d\d–\d:\d\d/.test(await txt('[data-threshold-pace]')) && /VDOT/.test(await txt('[data-lt-app-basis]')), `app ${appHr}`)
check('tanpa Zepp: pilihan sumber tidak tampil, zona "berbasis LTHR analisa app"', (await page.locator('[data-lt-source]').count()) === 0 && /berbasis LTHR analisa app/.test(await txt('[data-zone-method]')))

// ---- isi Zepp: validasi
await page.locator('[data-physio-edit]').click()
const form = page.locator('[data-physio-form]')
await form.waitFor()
check('form punya bagian "Ambang laktat dari Zepp" + pilihan sumber (default Zepp)', (await page.locator('[data-zepp-lt-form]').count()) === 1 && (await page.locator('[data-lt-source-form-opt="zepp"]').getAttribute('aria-checked')) === 'true')
await page.locator('[data-physio-input="zeppLtPace"]').fill('5:45')
await page.locator('[data-physio-save]').click()
check('pace tanpa HR ditolak', /Isi HR ambang dari Zepp/.test(await form.innerText()))
await page.locator('[data-physio-input="zeppLtHr"]').fill('168')
await page.locator('[data-physio-input="zeppLtPace"]').fill('5:75')
await page.locator('[data-physio-save]').click()
check('pace salah ditolak', /Tulis pace seperti 5:45/.test(await form.innerText()))
await page.locator('[data-physio-input="zeppLtPace"]').fill('5:45')
await page.locator('[data-physio-input="zeppLtDate"]').fill('2026-12-10')
await page.screenshot({ path: `${outDir}/lt-form.png` })
await page.locator('[data-physio-save]').click()
await form.waitFor({ state: 'detached' })
await page.waitForFunction(() => document.querySelector('[data-lt-zepp-hr]')?.textContent?.includes('168'))

check('Zepp: HR 168 bpm, pace 5:45 /km, tanggal tes', /^168 bpm$/.test(await txt('[data-lt-zepp-hr]')) && /^5:45 \/km$/.test(await txt('[data-lt-zepp-pace]')) && /10 Des/.test(await txt('[data-lt-zepp-basis]')))
check('default Zepp: zona "berbasis LTHR Zepp", batas Z2 143', /berbasis LTHR Zepp/.test(await txt('[data-zone-method]')) && /143/.test(await txt('[data-zone-table]')) && (await page.locator('[data-lt-source-opt="zepp"]').getAttribute('aria-checked')) === 'true')
check('Analisa app tetap dihitung sendiri walau Zepp diisi', (await txt('[data-lthr-value]')) === appHr)
const diff = await txt('[data-lt-diff]')
check('selisih HR & pace tampil tanpa menilai mana yang benar', /HR Zepp \d+ bpm lebih (tinggi|rendah)|HR sama/.test(diff) && /pace Zepp/.test(diff) && !/benar|salah/i.test(diff), diff)
await panel.locator('[data-physio-threshold]').screenshot({ path: `${outDir}/lt-compare-zepp.png` })

// ---- ganti ke Analisa app
await page.locator('[data-lt-source-opt="app"]').click()
await page.waitForFunction(() => /analisa app/.test(document.querySelector('[data-zone-method]')?.textContent ?? ''))
const appBound = String(Math.round(Number(appHr) * 0.85))
check('pilih Analisa app → zona ikut berubah (Z2 dari LTHR app)', /berbasis LTHR analisa app/.test(await txt('[data-zone-method]')) && (await txt('[data-zone-table]')).includes(appBound), `Z2 ${appBound}`)
await page.reload()
await panel.waitFor()
check('pilihan tersimpan setelah muat ulang', (await page.locator('[data-lt-source-opt="app"]').getAttribute('aria-checked')) === 'true' && /analisa app/.test(await txt('[data-zone-method]')))
await page.locator('[data-lt-source-opt="zepp"]').click()
await page.waitForFunction(() => /LTHR Zepp/.test(document.querySelector('[data-zone-method]')?.textContent ?? ''))

// ---- selisih jauh
await page.locator('[data-physio-edit]').click()
await form.waitFor()
await page.locator('[data-physio-input="zeppLtHr"]').fill('150')
await page.locator('[data-physio-save]').click()
await form.waitFor({ state: 'detached' })
await page.waitForFunction(() => document.querySelector('[data-lt-zepp-hr]')?.textContent?.includes('150'))
check('beda jauh (> 8 bpm) → catatan tes 30 menit sebagai penengah', (await page.locator('[data-lt-diff]').getAttribute('data-lt-far')) === '1' && /tes 30 menit/.test(await txt('[data-lt-diff]')))

// ---- Beranda: kartu zona memakai label sumber
await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
await page.waitForTimeout(800)
const home = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
check('Beranda: kartu Zona HR menyebut "berbasis LTHR Zepp"', /Batas zona berbasis LTHR Zepp/.test(home))

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
