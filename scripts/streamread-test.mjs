/**
 * Uji end-to-end 0.11.17 — rekaman dibaca sekali dan dipakai bersama (allStreams).
 * Tampilan yang ikut berubah sendiri harus SAMA PERSIS dengan hasil reload, setelah rekaman:
 * ditambah dari tab lain, dihapus di tab yang sama. Fixture GPX/ZIP sintetis di tests/fixtures.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/streamread-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/streamread'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } })
await context.addInitScript(() => localStorage.setItem('rt40-progress-open', JSON.stringify(['monthly', 'load', 'physio', 'prediction', 'intensity', 'trend', 'best', 'volume', 'habit', 'weekly'])))
const errors = []
const open = async () => {
  const p = await context.newPage()
  await p.clock.setFixedTime(new Date('2026-12-16T07:00:00+07:00'))
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
  return p
}
const A = await open()
const B = await open()
const streamCount = (p) => p.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => { const q = r.result.transaction('activityStreams').objectStore('activityStreams').count(); q.onsuccess = () => { r.result.close(); res(q.result) } }
}))
const skipRunChecks = async (p) => {
  for (let i = 0; i < 10; i++) {
    const skip = p.locator('[data-check-skip]')
    if (!(await skip.waitFor({ timeout: 1500 }).then(() => true, () => false))) return
    const id = await p.locator('[data-run-check]').getAttribute('data-run-check')
    await skip.click()
    await p.locator(`[data-run-check="${id}"]`).waitFor({ state: 'detached' })
  }
}
const importFiles = async (p, files) => {
  await p.goto(`${BASE}/#runs`)
  await p.getByTestId('activity-input').waitFor({ state: 'attached' })
  await p.getByTestId('activity-input').setInputFiles(files.map((f) => resolve(f)))
  await p.locator('[data-import-report]').waitFor()
  await skipRunChecks(p)
}
const settle = (p) => p.waitForLoadState('networkidle').then(() => p.waitForTimeout(1500))
const text = async (p) => (await settle(p), p.locator('main').innerText())
/** teks halaman sekarang vs setelah reload */
const liveVsFresh = async (p, label) => {
  const live = await text(p)
  await p.reload()
  const fresh = await text(p)
  const i = [...live].findIndex((c, k) => c !== fresh[k])
  check(`${label}: tampilan langsung = hasil reload`, live === fresh, live === fresh ? `${live.length} karakter` : `beda di …${live.slice(Math.max(0, i - 40), i + 40)}… vs …${fresh.slice(Math.max(0, i - 40), i + 40)}…`)
  return fresh
}

// awal: ringkasan Strava + 2 GPX Zepp (dengan rekaman)
await importFiles(B, ['tests/fixtures/strava/strava-export.zip', 'tests/fixtures/gpx/zepp-easy-run.gpx', 'tests/fixtures/gpx/zepp-long-run.gpx'])
const n0 = await streamCount(B)
await A.goto(`${BASE}/#dashboard`)
await A.locator('[data-home-readiness]').waitFor()
const home0 = await text(A)

// 1) tab B menambah rekaman (GPX lari baru + GPX yang ditautkan ke lari Strava) → tab A ikut berubah
await importFiles(B, ['tests/fixtures/gpx/zepp-fartlek.gpx', 'tests/fixtures/strava/dup-of-strava.gpx'])
check('tab B: 2 rekaman bertambah', (await streamCount(B)) === n0 + 2, `${n0} → ${await streamCount(B)}`)
const home1 = await liveVsFresh(A, 'Beranda tab A setelah tab B menambah rekaman')
check('Beranda tab A memang berubah', home1 !== home0)
await A.goto(`${BASE}/#runs/progress`)
await A.waitForTimeout(1000)
const prog1 = await text(A)
await importFiles(B, ['tests/fixtures/strava/zepp-run.gpx'])
await B.goto(`${BASE}/#runs/progress`)
await settle(B)
await A.waitForTimeout(500)
await liveVsFresh(A, 'Progres tab A setelah tab B menambah rekaman')
check('Progres tab A memang berubah', (await text(A)) !== prog1)

// 2) tab A menghapus lari berekaman → Beranda di tab yang sama ikut berubah, tanpa reload
await A.goto(`${BASE}/#runs/history`)
await A.locator('[data-activity][data-has-stream]').first().waitFor()
const before = await streamCount(A)
await A.locator('[data-activity][data-has-stream]').filter({ hasText: 'Long run' }).first().getByRole('link').click()
await A.locator('[data-delete-run]').click()
await A.getByRole('dialog').getByRole('button', { name: 'Hapus lari' }).click()
await A.locator('[data-history-filters]').waitFor()
check('rekaman ikut terhapus', (await streamCount(A)) === before - 1)
await A.locator('nav').getByRole('link').first().click()
await A.locator('[data-home-readiness]').waitFor()
await liveVsFresh(A, 'Beranda setelah hapus lari di tab yang sama')
// tab B (masih di Progres) juga ikut
await liveVsFresh(B, 'Progres tab B setelah tab A menghapus lari')
await A.screenshot({ path: `${outDir}/beranda.png` })

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
