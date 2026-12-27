/**
 * Uji end-to-end Phase 9 tahap 7E (zona HR & profil fisiologis) — Pixel 7, jam dipatok Senin 14 Des 2026.
 * Data sintetis (lari + rekaman HR 1 dtk) disuntik ke IndexedDB. Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/physio-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/physio'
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

// ---- Progres: sebelum isian (HR maks dari tertinggi tercatat, tanpa HR istirahat)
await page.goto(`${BASE}/#runs/progress/physio`)
await page.reload()
const panel = page.locator('[data-physio-panel]')
await panel.waitFor()
const before = await panel.innerText()
console.log('  sebelum:', before.replace(/\n/g, ' | ').slice(0, 400))
check('VDOT tampil dengan rentang & keyakinan', /^\d+,?\d*–\d+,?\d*$/.test((await page.locator('[data-vdot-range]').innerText()).trim()) && (await page.locator('[data-vdot]').getAttribute('data-confidence')) !== 'none')
check('VO2max dari HR: "—" + minta HR istirahat (tanpa angka palsu)', (await page.locator('[data-hr-vo2-range]').innerText()).trim() === '—' && /HR istirahat/.test(await page.locator('[data-hr-vo2]').innerText()))
check('HR maks memakai tertinggi tercatat & diberi keterangan', /HR maks 186 \(tertinggi tercatat\)/.test(before))
check('LTHR otomatis dari usaha keras stabil (keyakinan sedang) + panduan tes', (await page.locator('[data-lthr]').getAttribute('data-lthr-source')) === 'auto' && /Sedang/i.test(await page.locator('[data-lthr]').innerText()) && (await page.locator('[data-lthr-guide]').count()) === 1)
check('threshold pace dari VDOT', /\d:\d\d–\d:\d\d/.test(await page.locator('[data-threshold-pace]').innerText()))
check('zona memakai LTHR otomatis', (await page.locator('[data-zone-method]').getAttribute('data-zone-method')) === 'lthr' && (await page.locator('[data-zone-table] tr').count()) === 5)

const txtOf = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim()
// ---- isian: validasi lalu simpan + LTHR dari tes 30 menit
await page.locator('[data-physio-edit]').click()
const form = page.locator('[data-physio-form]')
await form.waitFor()
await form.locator('[data-physio-input="maxHr"]').fill('300')
await form.locator('[data-physio-save]').click()
check('validasi: HR maks 300 ditolak', /Isi angka 120–230/.test(await form.innerText()))
await form.locator('[data-physio-input="maxHr"]').fill('190')
await form.locator('[data-physio-input="restHr"]').fill('50')
await form.locator('[data-physio-input="zeppVo2"]').fill('48')
await form.locator('[data-lthr-test-open]').click()
const cand = form.locator('[data-lthr-candidate="ph-run-0008"]')
const candText = await cand.innerText()
check('kandidat tes 30 menit: LTHR = rata-rata HR menit 10–30', /172 bpm/.test(candText), candText.replace(/\n/g, ' '))
await cand.click()
check('LTHR analisa app tidak bisa diketik; hasil tes tampil "172 bpm · dari tes"', (await form.locator('[data-physio-input="lthr"]').count()) === 0 && (await form.locator('[data-lthr-app] input').count()) === 0 && /172 bpm/.test(await txtOf(form.locator('[data-lthr-app-value]'))) && (await form.locator('[data-lthr-from]').count()) === 1)
await page.screenshot({ path: `${outDir}/form.png` })
await form.locator('[data-physio-save]').click()
await form.waitFor({ state: 'detached' })
await page.waitForFunction(() => document.querySelector('[data-lthr]')?.getAttribute('data-lthr-source') === 'test')
const after = await panel.innerText()
check('LTHR 172 dari tes (keyakinan tinggi), panduan tes disembunyikan', /172/.test(await page.locator('[data-lthr-value]').innerText()) && /Tinggi/i.test(await page.locator('[data-lthr]').innerText()) && (await page.locator('[data-lthr-guide]').count()) === 0)
check('VO2max dari HR kini terhitung (rentang, ≥ 2 lari stabil)', /^\d+,?\d*(–\d+,?\d*)?$/.test((await page.locator('[data-hr-vo2-range]').innerText()).trim()) && /lari stabil/.test(await page.locator('[data-hr-vo2]').innerText()), (await page.locator('[data-hr-vo2]').innerText()).replace(/\n/g, ' '))
check('catatan panas pada VO2max HR', /panas/i.test(after))
check('angka Zepp tampil sebagai pembanding (kartu Angka dari jam, 15M)', /48/.test(await page.locator('[data-watch-tile="vo2"]').innerText()))
check('zona LTHR (Friel): Z2 146–154, Z5 172–190', /146–154/.test(await page.locator('[data-zone="2"]').innerText()) && /172–190/.test(await page.locator('[data-zone="5"]').innerText()))
check('tidak ada skor keseluruhan / diagnosis', !/skor|score/i.test(after) && /Bukan diagnosis medis/.test(after))
await page.locator('[data-vdot-series] summary').click()
check('arah VDOT 6 bulan: bulan tanpa data "—"', (await page.locator('[data-vdot-series] [data-series-month]').count()) === 6 && /—/.test(await page.locator('[data-vdot-series] [data-series-month="2026-08"]').innerText()))
await panel.scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/progres-profil.png`, fullPage: true })

// ---- distribusi intensitas (Paket D: halaman sendiri)
await page.goto(`${BASE}/#runs/progress/intensity`)
const ip = page.locator('[data-intensity-panel]')
const sum = ip.locator('[data-intensity-summary]')
const low = Number(await sum.getAttribute('data-low-pct'))
check('distribusi 4 minggu: porsi rendah kecil (easy di HR 155 = Z3)', low < 30, `${low}%`)
check('jumlah lari ber-HR ditampilkan', /\d+ dari \d+ lari punya rekaman HR/.test(await sum.innerText()))
check('saran 80/20 muncul (≥ 4 lari ber-HR)', (await ip.locator('[data-intensity-advice="warn"]').count()) === 1)
check('8 minggu per minggu, minggu tanpa lari "—"', (await ip.locator('[data-week]').count()) === 8 && /—/.test(await ip.locator('[data-week="2026-10-26"]').innerText()))
await ip.scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/intensitas.png` })

// ---- detail lari: waktu per zona
await page.goto(`${BASE}/#runs/ph-run-0008`)
const rz = page.locator('[data-run-zones]')
await rz.waitFor()
check('detail lari: tabel zona dengan menit + cakupan HR 100%', (await rz.locator('[data-zone-min]').count()) === 5 && (await rz.locator('[data-zone-coverage]').getAttribute('data-zone-coverage')) === '100')
check('peringatan ≥ 95% HR maks bertahan (kemungkinan sensor)', /3 menit di ≥ 95% HR maks/.test(await rz.innerText()))
await rz.scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/detail-zona.png` })
await page.goto(`${BASE}/#runs/ph-run-0001`)
await page.reload()
await page.locator('[data-run-zones]').waitFor()
check('lari easy tanpa lonjakan: tidak ada peringatan sensor', (await page.locator('[data-zone-high]').count()) === 0)

// ---- Beranda: insight & ringkasan mingguan
await page.goto(`${BASE}/`)
await page.locator('[data-home-weekly]').waitFor()
await tapMenu(page, '[data-insight-icon]')
await page.locator('[data-insight-sheet]').waitFor()
const ins = page.locator('[data-insight="hr-low"]')
check('Beranda: insight intensitas rendah (keyakinan sedang, ada saran Z2)', (await ins.count()) === 1 && (await ins.getAttribute('data-confidence')) === 'medium' && /Z2/.test(await ins.innerText()))
await page.keyboard.press('Escape')
const zb = page.locator('[data-home-weekly] [data-bar="zones"]')
const zbt = await zb.innerText()
check('ringkasan minggu lalu: bar zona HR Z1–Z5 (format kartu lari hari ini) + % per zona + lari ber-HR', (await zb.locator('[data-zone-seg]').count()) === 5 && /Z1 \d+%[\s\S]*Z5 \d+%/.test(zbt) && /Z\d terbanyak/.test(zbt) && /\d+\/\d+ lari ber-HR/.test(zbt), zbt.replace(/\n/g, ' | '))
await page.locator('[data-home-weekly]').locator('xpath=ancestor::section').screenshot({ path: `${outDir}/minggu-lalu.png` })
await page.screenshot({ path: `${outDir}/beranda.png`, fullPage: true })

// ---- 360 px
await page.setViewportSize({ width: 360, height: 780 })
await page.goto(`${BASE}/#runs/progress/physio`)
await page.locator('[data-physio-panel]').waitFor()
const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
check('360 px: tanpa scroll horizontal', over <= 0, `${over}px`)
await page.locator('[data-physio-panel]').scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/progres-360.png` })

check('tanpa error konsol', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lolos`)
process.exit(ok === results.length ? 0 : 1)
