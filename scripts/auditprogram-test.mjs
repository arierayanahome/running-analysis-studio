/**
 * Uji end-to-end 0.11.30 — audit program 31 Des nomor 1 (data tiruan, Pixel 7, WIB).
 * Half marathon / marathon di minggu ini dulu membuat pratinjau program crash → layar hitam (seluruh aplikasi hilang).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/auditprogram-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/auditprogram')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const errors = []
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-16T07:00:00+07:00')) // Rabu
page.on('pageerror', (e) => errors.push(String(e)))
const form = page.locator('[data-plan-form]')

await page.goto(`${BASE}/#training/plan`)
await page.locator('[data-plan-start]').click()
await form.waitFor()
// Half marathon hari Minggu di minggu yang sama
await page.getByLabel('Tanggal lomba 1').fill('2026-12-20')
await form.getByRole('button', { name: 'Half (21,1)' }).first().click()
await page.waitForTimeout(500)
check('HM minggu ini: form program tetap tampil (tidak layar hitam)', (await form.count()) === 1 && (await page.evaluate(() => document.getElementById('root')?.innerHTML.length ?? 0)) > 0)
await page.locator('[data-plan-step-tab="4"]').click({ timeout: 5000 }).catch(() => {})
await page.locator('[data-plan-preview]').waitFor({ timeout: 5000 }).catch(() => {})
check('HM minggu ini: pratinjau 1 minggu tampil', (await page.locator('[data-plan-preview]').count()) === 1, (await page.locator('[data-plan-preview]').innerText().catch(() => '')).replace(/\n/g, ' '))
await page.screenshot({ path: `${outDir}/hm-minggu-ini.png` })

// Marathon di minggu yang sama (ganti jarak)
await page.locator('[data-plan-step-tab="0"]').click({ timeout: 5000 }).catch(() => {})
await form.getByRole('button', { name: 'Full (42,2)' }).first().click({ timeout: 5000 }).catch(() => {})
await page.waitForTimeout(500)
check('FM minggu ini: form tetap tampil', (await form.count()) === 1)
check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
