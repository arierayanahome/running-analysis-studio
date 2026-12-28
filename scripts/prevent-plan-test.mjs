/**
 * Uji end-to-end program pencegahan di jadwal (v0.10.53): Atur program › Strength › pilih "Cegah shin splint" →
 * 1 sesi "Pencegahan" per minggu (bukan taper/lomba), strength biasa tetap, sesi bisa dimulai dari Jadwal.
 * Data sintetis (titik awal manual). Jam dipatok 21 Des 2026 (Senin).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/prevent-plan-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { closeDay } from './lib/plan.mjs'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/prevent-plan'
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
await page.clock.setFixedTime(new Date('2026-12-21T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const table = (name) => page.evaluate((name) => new Promise((res) => {
  const req = indexedDB.open('running-analysis-studio')
  req.onsuccess = () => {
    const r = req.result.transaction(name).objectStore(name).getAll()
    r.onsuccess = () => { req.result.close(); res(r.result) }
  }
}), name)
const form = () => page.locator('[data-plan-form]')
const toStep = (n) => page.locator(`[data-plan-step-tab="${n}"]`).click()

await page.goto(`${BASE}/#training/plan`)
await page.locator('[data-plan-start]').click()
await form().waitFor()
await page.getByLabel('Tanggal lomba 1').fill('2027-03-14')
await toStep(3)
const opts = await page.locator('[data-plan-prevent-opt]').evaluateAll((e) => e.map((x) => x.getAttribute('data-plan-prevent-opt')))
check('pilihan program pencegahan: Tidak ada + 4 program', opts.join(',') === 'none,prevent-shin,prevent-ankle,prevent-knee,prevent-achilles', opts.join(','))
check('bawaan: Tidak ada', (await page.locator('[data-plan-prevent-opt="none"]').getAttribute('aria-pressed')) === 'true')
await page.locator('[data-plan-prevent-opt="prevent-shin"]').click()
check('pilih Cegah shin splint', (await page.locator('[data-plan-prevent-opt="prevent-shin"]').getAttribute('aria-pressed')) === 'true')
check('catatan: tidak menggeser strength biasa, bukan mengobati', /tidak menggeser strength biasa/.test(await page.locator('[data-plan-prevent]').innerText()) && /bukan mengobati/.test(await page.locator('[data-plan-prevent]').innerText()))
await page.locator('[data-plan-prevent]').screenshot({ path: `${outDir}/form.png` })
await toStep(4)
await page.getByRole('button', { name: 'Simpan program' }).click()
await page.locator('[data-plan-view]').waitFor()

const plans = await table('trainingPlans')
const wos = await table('planWorkouts')
const prev = wos.filter((w) => w.kind === 'strength' && w.strengthTemplateId === 'prevent-shin')
const weeks = new Set(prev.map((w) => w.week))
check('tersimpan di pengaturan program', plans[0]?.settings?.preventTemplate === 'prevent-shin')
check('1 sesi Pencegahan per minggu', prev.length >= 10 && prev.length === weeks.size && prev.every((w) => w.title === 'Pencegahan'), `${prev.length} sesi / ${weeks.size} minggu`)
check('strength biasa tetap ada', wos.filter((w) => w.kind === 'strength' && !String(w.strengthTemplateId).startsWith('prevent-')).length > 10)
check('tidak ada di minggu lomba', !prev.some((w) => w.week === '2027-03-08'))
const keyOrNext = prev.filter((p) => wos.some((w) => w.key && (w.date === p.date || (w.kind !== 'quality' && w.date === new Date(Date.parse(`${p.date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)))))
check('tidak di hari sesi kunci / sehari sebelum long run', keyOrNext.length === 0, keyOrNext.map((w) => w.date).join(','))

// tampil di jadwal minggu yang memuatnya & bisa dibuka
const first = prev.sort((a, b) => a.date.localeCompare(b.date))[0]
const row = page.locator('[data-days] [data-compact-row]').filter({ hasText: 'Cegah shin splint' }).first()
for (let i = 0; i < 3 && !(await row.count()); i++) await page.getByRole('button', { name: /Minggu berikutnya/i }).click().catch(() => {})
check('baris program pencegahan tampil di jadwal', (await row.count()) === 1, first?.date)
await page.locator('[data-plan-view]').screenshot({ path: `${outDir}/plan.png` })
await row.click()
const card = page.locator('[data-day-sheet] > li')
await card.waitFor()
check('popup: kartu pencegahan + nama program', /pencegahan/i.test(await card.innerText()) && /Cegah shin splint/.test(await card.innerText()), (await card.innerText()).slice(0, 120))
await closeDay(page)

// ganti ke Tidak ada → sesi hilang
await page.locator('[data-plan-manage]').click() // 0.11.9: Kelola program
await page.getByRole('button', { name: /Ubah \/ susun ulang/ }).first().click()
await form().waitFor()
if (await page.locator('[data-plan-step-tab="3"]').count()) await toStep(3)
check('form ubah: pilihan tersimpan tampil terpilih', (await page.locator('[data-plan-prevent-opt="prevent-shin"]').getAttribute('aria-pressed')) === 'true')
await page.locator('[data-plan-prevent-opt="none"]').click()
if (await page.locator('[data-plan-step-tab="4"]').count()) await toStep(4)
await page.getByRole('button', { name: 'Susun ulang mulai hari ini' }).click()
await page.locator('[data-plan-view]').waitFor()
await page.waitForTimeout(300)
const after = (await table('planWorkouts')).filter((w) => String(w.strengthTemplateId).startsWith('prevent-') && w.date >= '2026-12-21')
check('pilih Tidak ada → sesi pencegahan dihapus dari jadwal', after.length === 0, `${after.length}`)

check('tanpa error halaman', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
