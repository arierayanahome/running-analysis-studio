/**
 * Uji end-to-end Phase 10V: tombol "Kirim ke widget" di hasil import, catatan terkirim, dan pengingat di Beranda
 * ("Widget belum memuat N lari terbaru") — Pixel 7, jam dipatok Sabtu 19 Des 2026. GPX sintetis dari tests/fixtures/gpx.
 * navigator.share dipalsukan (tidak ada di Chromium headless Linux).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/widget10v-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/widget10v'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const fakeShare = () => {
  window.__shared = []
  navigator.share = async (d) => {
    window.__shared.push(d)
  }
}
const sentSetting = (page) =>
  page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('running-analysis-studio')
    r.onsuccess = () => { const g = r.result.transaction('settings').objectStore('settings').get('widgetSent'); g.onsuccess = () => { r.result.close(); res(g.result?.value ?? null) } }
  }))

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
// 11B: kartu detail Progres terlipat bawaan — uji ini memeriksa isinya, jadi semua bagian dibuka
await context.addInitScript(() => localStorage.setItem('rt40-progress-open', JSON.stringify(['monthly', 'load', 'physio', 'prediction', 'intensity', 'trend', 'best', 'volume', 'habit', 'weekly', 'widget'])))
await context.addInitScript(fakeShare)
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

const importGpx = async (name) => {
  await page.goto(`${BASE}/#runs`)
  await page.getByTestId('activity-input').setInputFiles([resolve(`tests/fixtures/gpx/${name}`)])
  await page.locator('[data-import-report]').waitFor()
}
const home = async () => {
  await page.goto(`${BASE}/#dashboard`)
  await page.locator('[data-home-readiness]').waitFor()
  await page.waitForTimeout(400)
}

// 1) Import pertama: tombol Kirim ke widget di hasil import; belum pernah mengirim → tanpa pengingat
await importGpx('zepp-easy-run.gpx')
const box = page.locator('[data-import-widget]')
check('hasil import: tombol "Kirim ke widget" tampil', await box.isVisible())
check('nama widget "Progres Lari"', /Progres Lari/.test(await box.innerText()))
const btn = box.locator('[data-widget-send]')
await page.waitForFunction(() => !document.querySelector('[data-import-widget] [data-widget-send]')?.disabled)
await page.locator('[data-import-report]').screenshot({ path: `${outDir}/hasil-import.png` })
await btn.click()
await box.locator('[data-widget-msg]').waitFor()
const shared = await page.evaluate(() => window.__shared)
check('satu tap → menu Bagikan dengan baris RAS1', shared.length === 1 && shared[0].text.startsWith('RAS1;t=2026-12-19;'), shared[0]?.text)
check('pesan menyebut widget "Progres Lari"', /Progres Lari/.test(await box.locator('[data-widget-msg]').innerText()))
const sent1 = await sentSetting(page)
check('waktu terkirim dicatat di HP', sent1?.at === Date.parse('2026-12-19T07:00:00+07:00'), JSON.stringify(sent1))

await home()
check('Beranda: tanpa pengingat setelah terkirim', (await page.locator('[data-widget-nudge]').count()) === 0)

// 2) Import lari berikutnya tanpa mengirim → pengingat di Beranda
await page.clock.setFixedTime(new Date('2026-12-19T09:00:00+07:00'))
await importGpx('zepp-long-run.gpx')
await home()
const nudge = page.locator('[data-widget-nudge]')
await nudge.waitFor()
check('Beranda: pengingat "belum memuat 1 lari terbaru"', (await nudge.getAttribute('data-widget-nudge')) === '1' && /1 lari/.test(await nudge.innerText()), await nudge.innerText())
await nudge.screenshot({ path: `${outDir}/pengingat-beranda.png` })
await page.waitForFunction(() => !document.querySelector('[data-widget-nudge] [data-widget-send]')?.disabled)
await nudge.locator('[data-widget-send]').click()
await page.waitForTimeout(400)
check('kirim dari pengingat → menu Bagikan', (await page.evaluate(() => window.__shared.length)) === 2)
check('pengingat hilang setelah terkirim', (await page.locator('[data-widget-nudge]').count()) === 0)

// 3) Kartu Widget Android di Lari › Progres tetap jalan
await page.goto(`${BASE}/#runs/progress/widget`)
const card = page.locator('[data-widget-card]')
await card.locator('[data-widget-preview]').waitFor()
check('kartu Widget Android menyebut "Progres Lari"', /Progres Lari/.test(await card.innerText()))

check('tanpa galat konsol / halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
