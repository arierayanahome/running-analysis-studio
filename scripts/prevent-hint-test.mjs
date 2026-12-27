/**
 * Uji end-to-end saran pencegahan dari check-in (v0.10.52): nyeri berulang tapi tidak akut → insight Beranda
 * yang membuka program pencegahan; tidak muncul saat nyeri akut. Data check-in SINTETIS. Jam dipatok 23 Des 2026.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/prevent-hint-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/prevent-hint'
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
await page.clock.setFixedTime(new Date('2026-12-23T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

const seed = (days) => page.evaluate((days) => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['activities', 'checkins'], 'readwrite')
    tx.objectStore('checkins').clear()
    tx.objectStore('activities').put({ id: 'ph-run', source: 'strava', dedupeKey: 'strava:ph', name: 'Lari pagi', sport: 'run', sportRaw: 'Run', startTime: Date.parse('2026-12-20T06:00:00+07:00'), date: '2026-12-20', distanceKm: 5, movingSec: 1800, elapsedSec: 1830, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 1 })
    for (const [date, pain] of days) tx.objectStore('checkins').put({ id: `checkin-${date}`, date, sleepHours: 7, sleepQuality: 3, fatigue: 2, soreness: 2, pain, notes: '', createdAt: 1, updatedAt: 1 })
    tx.oncomplete = () => { r.result.close(); res() }
  }
}), days)
const insights = async () => {
  await page.goto(`${BASE}/#dashboard`)
  await page.reload()
  await page.locator('[data-home-readiness]').waitFor()
  await tapMenu(page, '[data-insight-icon]')
  await page.locator('[data-insight-sheet]').waitFor()
  return page.locator('[data-insight-sheet] [data-insight]').evaluateAll((els) => els.map((e) => e.getAttribute('data-insight')))
}
const shin = (score) => [{ area: 'shin', side: 'L', score }]

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
// nyeri tulang kering kiri ringan di 4 hari dalam 4 minggu, terakhir 8 hari lalu
const recurring = [['2026-11-30', shin(3)], ['2026-12-05', shin(4)], ['2026-12-10', shin(3)], ['2026-12-15', shin(2)], ['2026-12-22', []], ['2026-12-23', []]]
await seed(recurring)
let ids = await insights()
check('nyeri berulang tidak akut → saran pencegahan', ids.includes('prevent-shin'), ids.join(','))
const item = page.locator('[data-insight="prevent-shin"]')
const txt = await item.innerText()
check('judul & isi: berulang 4 dari 28 hari, bukan pengobatan, program Cegah shin splint', /Nyeri tulang kering kiri berulang: 4 dari 28 hari/.test(txt) && /bukan pengobatan/.test(txt) && /Cegah shin splint/.test(txt), txt.slice(0, 160))
check('nada info (bukan peringatan)', (await item.getAttribute('data-tone')) === 'info')
await page.locator('[data-insight-sheet]').screenshot({ path: `${outDir}/insight.png` })
await item.locator('a').click()
await page.locator('[data-template-focused="1"]').waitFor()
check('ketuk → Strength, program Cegah shin splint disorot', (await page.locator('[data-template-focused="1"]').getAttribute('data-template')) === 'prevent-shin')

// akut: nyeri 5/10 kemarin → saran nyeri biasa, bukan penguatan
await seed([...recurring.slice(0, 4), ['2026-12-22', shin(5)], ['2026-12-23', []]])
ids = await insights()
check('sedang akut → tidak ada saran pencegahan, saran nyeri tetap ada', !ids.some((i) => i.startsWith('prevent-')) && ids.some((i) => i.startsWith('pain-')), ids.join(','))

// jarang: 2 hari saja → tidak ada
await seed([['2026-12-05', shin(3)], ['2026-12-15', shin(3)], ['2026-12-23', []]])
ids = await insights().catch(() => [])
check('nyeri jarang (2 hari) → tidak ada saran', !ids.some((i) => i.startsWith('prevent-')), ids.join(','))

check('tanpa error halaman', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
