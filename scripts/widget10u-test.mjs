/**
 * Uji end-to-end Phase 10U (isian tanggal lahir & jenis kelamin di Setelan, kartu "Widget Android" di Lari › Progres,
 * tombol "Kirim ke widget" → menu Bagikan dengan satu baris teks RAS1 ≤ 500 karakter) — Pixel 7, jam dipatok Sabtu 19 Des 2026.
 * navigator.share dipalsukan (tidak ada di Chromium headless Linux). Data sintetis saja; tanggal lahir contoh 1990-06-10.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/widget10u-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/widget10u'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const fakeShare = () => {
  window.__shareMode = 'ok'
  window.__shared = []
  window.__copied = []
  navigator.share = async (d) => {
    window.__shared.push(d)
    if (window.__shareMode === 'abort') throw new DOMException('batal', 'AbortError')
    if (window.__shareMode === 'error') throw new DOMException('gagal', 'DataError')
  }
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied.push(t) } }, configurable: true })
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
// 11B: kartu detail Progres terlipat bawaan — uji ini memeriksa isinya, jadi semua bagian dibuka
await context.addInitScript(() => localStorage.setItem('rt40-progress-open', JSON.stringify(['monthly', 'load', 'physio', 'prediction', 'intensity', 'trend', 'best', 'volume', 'habit', 'weekly', 'widget'])))
await context.addInitScript(fakeShare)
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()

await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'activityStreams', 'settings', 'trainingPlans', 'planWorkouts'], 'readwrite')
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
    tx.objectStore('settings').put({ id: 'profileName', key: 'profileName', value: 'Budi' })
    let i = 0
    const gpx = (date, type, segs) => {
      i++
      const id = `wg-run-${String(i).padStart(4, '0')}`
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
      tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: `wg:${i}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime, date, distanceKm: Math.round(d.at(-1)) / 1000, movingSec: sec, elapsedSec: sec, elevationGainM: 0, avgHr: Math.round(hr.reduce((a, b) => a + b, 0) / hr.length), maxHr: Math.max(...hr), importedAt: 1, ...(type ? { runType: { type, confirmedAt: 1 } } : {}) })
      tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: `${id}.gpx`, startTime, t, d, moving, ele: null, hr, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
    // Juli–Nov: beberapa lari easy per bulan
    for (const m of ['07', '08', '09', '10', '11']) for (const dd of ['04', '11', '18', '25']) gpx(`2026-${m}-${dd}`, 'easy', [[40, 430, 142]])
    // minggu lalu (7–13 Des) 5 lari → streak
    for (const dd of ['07', '08', '09', '10', '12']) gpx(`2026-12-${dd}`, 'easy', [[35, 420, 140]])
    // minggu ini (14–19 Des): 5 lari, satu keras
    gpx('2026-12-14', 'easy', [[35, 420, 138]])
    gpx('2026-12-15', 'interval', [[20, 420, 140], [10, 360, 172]])
    gpx('2026-12-16', 'easy', [[30, 420, 136]])
    gpx('2026-12-17', 'easy', [[30, 415, 137]])
    gpx('2026-12-18', 'easy', [[30, 410, 139]])
    const plan = { id: 'wg-plan', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'wg-r1', name: 'Lomba 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }], settings: { runDays: [1, 3, 5, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] }
    tx.objectStore('trainingPlans').put(plan)
    tx.oncomplete = () => { db.close(); res() }
  }
}))

await page.reload()
await page.locator('[data-home-readiness]').waitFor()

// 1) Setelan: isian tanggal lahir & jenis kelamin
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
const body = page.locator('[data-body-form]')
await body.waitFor()
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await body.locator('[data-body-birth]').fill('1990-06-10')
await page.locator('[data-profile-save]').click()
check('validasi: tanpa jenis kelamin ditolak', /jenis kelamin/i.test(await page.locator('[data-profile-msg]').innerText()), await page.locator('[data-profile-msg]').innerText())
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await body.locator('[data-body-birth]').fill('2024-01-01')
await body.locator('label:has([data-body-sex="L"])').click()
await page.locator('[data-profile-save]').click()
check('validasi: umur di luar 7–100 tahun ditolak', /7–100/.test(await page.locator('[data-profile-msg]').innerText()), await page.locator('[data-profile-msg]').innerText())
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await body.locator('[data-body-birth]').fill('1990-06-10')
await page.locator('[data-profile-save]').click()
await page.waitForTimeout(200)
const stored = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => { const g = r.result.transaction('settings').objectStore('settings').get('profileBody'); g.onsuccess = () => { r.result.close(); res(g.result?.value ?? null) } }
}))
check('tersimpan: tanggal lahir & jenis kelamin di perangkat', stored?.birthDate === '1990-06-10' && stored?.sex === 'L', JSON.stringify(stored))
check('pesan privasi: tidak dikirim ke Tanya AI / widget', /Tanya AI/.test(await page.locator('[data-profile-form]').innerText()) && /widget/i.test(await page.locator('[data-profile-form]').innerText()))
await page.locator('[data-profile-form]').screenshot({ path: `${outDir}/setelan-profil.png` })

// 2) Lari › Progres: kartu Widget Android
await page.goto(`${BASE}/#runs/progress/widget`)
const card = page.locator('[data-widget-card]')
await card.locator('[data-widget-preview]').waitFor()
const prev = await card.locator('[data-widget-preview]').innerText()
check('pratinjau: km bulan ini, HR/sesi + zona, VDOT + kelas, prediksi 5K', /Km bulan ini/.test(prev) && /bpm · Z\d/.test(prev) && /VDOT/.test(prev) && /Prediksi 5K/.test(prev), prev.replace(/\n/g, ' | '))
check('pratinjau: minggu ini 5/4 lari (target ikut program 4 hari) + streak', /5\/4 hari lari · streak \d+ minggu/.test(prev), prev)
const lineTxt = await card.locator('[data-widget-line]').textContent()
await page.evaluate(() => document.querySelector('[data-widget-card]').scrollIntoView({ block: 'center' }))
await card.locator('[data-widget-send]').click()
await card.locator('[data-widget-msg]').waitFor()
const shared = await page.evaluate(() => window.__shared)
const text = shared[0]?.text ?? ''
check('Kirim → menu Bagikan dengan satu baris RAS1', shared.length === 1 && text.startsWith('RAS1;') && !text.includes('\n') && text === lineTxt, text)
check('panjang ≤ 500 karakter', text.length > 0 && text.length <= 500, `${text.length}`)
check('berisi km 6 bulan, minggu 7 hari, target 4 (program), hari keras bertanda h', /;km=([^;,]+,){5}[^;,]+;/.test(text) && /;w=([^;,]*,){6}[^;,]*;/.test(text) && /;tg=4$/.test(text) && /;w=[^;]*h/.test(text))
check('VDOT punya kelas age-grade (tgl lahir terisi)', /;vd=[\d.]+,[^,]*,(r|l|rg|n|w),\d+;/.test(text))
check('privasi: tanpa tanggal lahir, nama, umur, GPS', !text.includes('1990') && !/Budi/i.test(text) && !/lat|lon|gps/i.test(text))
check('pesan terkirim tampil', /Terkirim/.test(await card.locator('[data-widget-msg]').innerText()))
await card.locator('summary').click()
await card.screenshot({ path: `${outDir}/kartu-widget.png` })

await page.evaluate(() => { window.__shareMode = 'abort' })
await card.locator('[data-widget-send]').click()
await page.waitForTimeout(150)
check('dibatalkan → pesan "Dibatalkan."', /Dibatalkan/.test(await card.locator('[data-widget-msg]').innerText()))
await page.evaluate(() => { window.__shareMode = 'error' })
await card.locator('[data-widget-send]').click()
await page.waitForTimeout(150)
check('menu Bagikan gagal → teks disalin ke papan klip', /disalin/.test(await card.locator('[data-widget-msg]').innerText()) && (await page.evaluate(() => window.__copied[0])) === text)

// 3) Tanpa profil tubuh: petunjuk ke Setelan + VDOT tanpa kelas
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-body-clear]').click()
await page.locator('[data-profile-save]').click()
check('Kosongkan + Simpan → data dihapus', /dihapus/.test(await page.locator('[data-profile-msg]').innerText()))
await page.goto(`${BASE}/#runs/progress/widget`)
await card.locator('[data-widget-hint]').waitFor()
check('tanpa tgl lahir: petunjuk ke Setelan tampil', (await card.locator('[data-widget-hint] a').getAttribute('href')).endsWith('#settings'))
const line2 = await card.locator('[data-widget-line]').textContent()
check('tanpa tgl lahir: kelas VDOT & kategori VO2max "-"', /;vd=[\d.]+,[^,]*,-,-;/.test(line2) && /;vo=[^;]*,-;/.test(line2), line2.match(/;vo=[^;]*;vd=[^;]*;/)?.[0])

check('tanpa galat konsol / halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
