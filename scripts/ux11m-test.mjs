/**
 * Uji end-to-end Phase 11M: dasar zona HR — HR maks (lonjakan sensor dilewati), HR istirahat (median RHR check-in),
 * HR cadangan; isian manual dari jam didahulukan; zona Z2–Z5 manual menimpa hitungan app. Data sintetis.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ux11m-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/ux11m'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ').trim()
const errors = []
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['iPhone 13'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
await context.addInitScript(() => localStorage.setItem('rt40-progress-open', JSON.stringify(['physio'])))
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-20T09:00:00+07:00'))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'checkins'], 'readwrite')
    const runs = [['2026-12-02', 181], ['2026-12-06', 183], ['2026-12-10', 199], ['2026-12-14', 180], ['2026-12-18', 165]]
    runs.forEach(([date, maxHr], i) => {
      const id = `m-run-${i}`
      tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: `m:${i}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: 6, movingSec: 2400, elapsedSec: 2400, elevationGainM: 0, avgHr: 150, maxHr, importedAt: 1 })
    })
    ;[53, 51, 55, 52, 50, 54, 52].forEach((rhr, i) => {
      const date = `2026-12-${String(20 - i).padStart(2, '0')}`
      tx.objectStore('checkins').put({ id: `checkin-${date}`, date, sleepHours: 7, sleepQuality: 4, fatigue: 2, soreness: 1, pain: [], notes: '', rhr, hrv: null, zeppFatigue: null, zeppFitness: null, createdAt: 1, updatedAt: 1 })
    })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.goto(`${BASE}/#runs/progress/physio`)
await page.reload()
const base = page.locator('[data-physio-base]')
await base.waitFor()
const row = (k) => base.locator(`[data-base-row="${k}"]`)
const attr = (loc, a) => loc.getAttribute(a)

// A. Analisa app
check('HR maks app 183 (199 lonjakan sensor dilewati)', (await attr(row('max').locator('[data-base-app]'), 'data-base-app')) === '183', await txt(row('max')))
check('catatan lonjakan 199 bpm tampil', /199 bpm/.test(await txt(base.locator('[data-maxhr-spike]'))))
check('HR istirahat app = median RHR 7 check-in (52)', (await attr(row('rest').locator('[data-base-app]'), 'data-base-app')) === '52' && /7 check-in/.test(await txt(row('rest'))), await txt(row('rest')))
check('HR cadangan app 131 & dipakai', (await attr(row('reserve'), 'data-base-used')) === '131', await txt(row('reserve')))
const method = page.locator('[data-zone-method]')
check('zona memakai HR cadangan (Karvonen) dari RHR check-in', (await attr(method, 'data-zone-method')) === 'hrr', await txt(method))
check('header zona: istirahat 52', /istirahat 52/.test(await txt(page.locator('[data-physio-zones]'))))
await base.screenshot({ path: `${outDir}/base-app.png` })

// B. Isian manual dari jam
await page.locator('[data-physio-edit]').click()
const form = page.locator('[data-physio-form]')
await form.waitFor()
check('form: petunjuk angka app untuk HR maks & istirahat', /183 bpm/.test(await txt(form.locator('[data-physio-app-hint="maxHr"]'))) && /52 bpm/.test(await txt(form.locator('[data-physio-app-hint="restHr"]'))))
await form.locator('[data-physio-input="maxHr"]').fill('188')
await form.locator('[data-physio-input="restHr"]').fill('48')
await form.locator('[data-physio-save]').click()
await form.waitFor({ state: 'detached' })
// kartu diperbarui lewat live query: tunggu sampai isian manual terbaca (0.11.18)
await base.locator('[data-base-row="rest"][data-base-used="manual"]').waitFor({ timeout: 5000 }).catch(() => {})
check('isian jam dipakai: HR maks 188 manual', (await attr(row('max'), 'data-base-used')) === 'manual' && (await attr(row('max').locator('[data-base-manual]'), 'data-base-manual')) === '188')
check('isian jam dipakai: HR istirahat 48 manual, cadangan 140', (await attr(row('rest'), 'data-base-used')) === 'manual' && (await attr(row('reserve'), 'data-base-used')) === '140', await txt(base))
await base.screenshot({ path: `${outDir}/base-manual.png` })

// C. Zona Z2–Z5 dari jam
await page.locator('[data-physio-edit]').click()
await form.waitFor()
for (const [k, v] of [['z2', '120'], ['z3', '140'], ['z4', '135'], ['z5', '170']]) await form.locator(`[data-physio-input="${k}"]`).fill(v)
await form.locator('[data-physio-save]').click()
check('zona tidak naik ditolak', /harus naik/.test(await txt(form.locator('[data-zones-manual-error]'))))
await form.locator('[data-physio-input="z4"]').fill('155')
await form.locator('[data-physio-save]').click()
await form.waitFor({ state: 'detached' })
const table = page.locator('[data-physio-zones] [data-zone-table]')
check('zona manual dipakai (metode manual, Z2 120–139, Z5 ≥ 170)', (await attr(method, 'data-zone-method')) === 'manual' && /120–139/.test(await txt(table.locator('[data-zone="2"]'))) && /170/.test(await txt(table.locator('[data-zone="5"]'))), await txt(table))
check('petunjuk kembali ke hitungan app tampil', /kosongkan untuk kembali/.test(await txt(method)), await txt(method))
await page.locator('[data-physio-zones]').screenshot({ path: `${outDir}/zones-manual.png` })
await page.locator('[data-physio-edit]').click()
await form.waitFor()
await form.locator('[data-zones-manual-clear]').click()
await form.locator('[data-physio-save]').click()
await form.waitFor({ state: 'detached' })
check('kosongkan zona → kembali ke hitungan app', (await attr(method, 'data-zone-method')) === 'hrr', await txt(method))

check('tanpa error halaman', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} ${ok === results.length ? 'lulus' : 'GAGAL'}`)
process.exit(ok === results.length ? 0 : 1)
