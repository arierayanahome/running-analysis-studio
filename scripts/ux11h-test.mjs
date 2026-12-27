/**
 * Uji end-to-end Phase 11H: tombol "Perbarui" (versi baru) benar-benar memuat ulang ke versi baru, termasuk jalur cadangan
 * untuk iPhone (event "controlling" tidak datang), dan kunci PIN tidak diminta lagi setelah pembaruan dalam sesi yang sama.
 * Versi baru disimulasikan dengan menyajikan sw.js yang sedikit berbeda. Pixel 7.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ux11h-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/ux11h'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()

async function run(label, { breakControlling }) {
  const context = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'allow' })
  await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
  let version = 1
  await context.route('**/sw.js', async (route) => {
    const res = await route.fetch()
    const body = (await res.text()) + `\n// versi uji ${version}\n`
    await route.fulfill({ response: res, body, headers: { ...res.headers(), 'cache-control': 'no-cache' } })
  })
  if (breakControlling) {
    // tiru iPhone: event "controlling" dari workbox-window tidak pernah sampai → updateServiceWorker(true) tidak memuat ulang
    await context.addInitScript(() => {
      const add = ServiceWorkerContainer.prototype.addEventListener
      ServiceWorkerContainer.prototype.addEventListener = function (type, ...rest) {
        if (type === 'controllerchange') return
        return add.call(this, type, ...rest)
      }
    })
  }
  const page = await context.newPage()
  await page.goto(`${BASE}/#settings`)
  await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 30_000 })
  // aktifkan kunci PIN supaya terlihat apakah pembaruan memicu layar PIN lagi
  await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
  await page.locator('[data-applock-enable]').click()
  for (const pin of ['271828', '271828']) {
    for (const d of pin) await page.locator(`[data-applock-card] [data-pin-key="${d}"]`).click()
    await page.waitForTimeout(400)
  }
  await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
  await page.locator('[data-applock-card="on"]').waitFor()
  const navs = []
  page.on('framenavigated', (f) => f === page.mainFrame() && navs.push(f.url()))
  version = 2
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()))
  await page.locator('[data-update-sw]').waitFor({ timeout: 30_000 })
  check(`${label}: prompt "Versi baru tersedia" muncul`, true)
  await page.locator('[data-update-sw]').click()
  check(`${label}: ketukan terasa (Memperbarui…)`, /Memperbarui/.test(await page.locator('[data-update-sw]').innerText().catch(() => 'Memperbarui')))
  await page.waitForFunction(() => document.readyState === 'complete' && !document.querySelector('[data-update-sw]'), null, { timeout: 15_000 }).catch(() => {})
  await page.waitForTimeout(1500)
  check(`${label}: halaman dimuat ulang`, navs.length >= 1, `${navs.length} navigasi`)
  const waiting = await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => !!r?.waiting))
  check(`${label}: versi baru aktif (tidak ada service worker menunggu)`, !waiting && (await page.locator('[data-update-sw]').count()) === 0)
  check(`${label}: tidak diminta PIN lagi setelah pembaruan`, (await page.locator('[data-lock-screen=""]').count()) === 0)
  await context.close()
}

await run('normal', { breakControlling: false })
await run('iPhone (tanpa controlling)', { breakControlling: true })

await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
