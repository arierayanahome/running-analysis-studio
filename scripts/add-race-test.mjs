/**
 * Uji end-to-end "Tambah lomba tanpa ganti target" (v0.10.56): program 10K PB (14 Mar 2027) → tambah Fun 10K
 * Sabtu 9 Jan 2027 → hanya minggu itu berubah (lari hari itu & long run diganti), target & lomba utama tetap;
 * hapus → jadwal kembali persis. Data sintetis. Jam dipatok 21 Des 2026 (Senin).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/add-race-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/add-race'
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
const norm = (ws) => ws.map(({ id, date, kind, title, distanceKm }) => ({ id, date, kind, title, distanceKm })).sort((a, b) => a.id.localeCompare(b.id))

await page.goto(`${BASE}/#training/plan`)
await page.locator('[data-plan-start]').click()
await page.locator('[data-plan-form]').waitFor()
await page.getByLabel('Tanggal lomba 1').fill('2027-03-14')
await page.locator('[data-plan-step-tab="4"]').click()
await page.getByRole('button', { name: 'Simpan program' }).click()
await page.locator('[data-plan-view]').waitFor()
const plan0 = (await table('trainingPlans'))[0]
const before = await table('planWorkouts')
await page.locator('[data-plan-manage]').click() // 0.11.9: lomba & pengaturan ada di Kelola program

await page.locator('[data-add-race-open]').click()
await page.locator('[data-add-race]').waitFor()
check('sheet: lomba santai, target tidak berubah', /lomba santai/.test(await page.locator('[data-add-race]').innerText()) && /target, tujuan & taper program tidak berubah/.test(await page.locator('[data-add-race]').innerText()))
check('tanggal dibatasi hari ini s.d. akhir program', (await page.locator('[data-add-race-date]').getAttribute('min')) === '2026-12-21' && (await page.locator('[data-add-race-date]').getAttribute('max')) >= '2027-03-14')
check('tombol nonaktif sebelum tanggal diisi', await page.locator('[data-add-race-submit]').isDisabled())
await page.locator('[data-add-race-date]').fill('2027-03-14')
check('tanggal lomba utama ditolak', /Sudah ada lomba/.test(await page.locator('[data-add-race-error]').innerText()) && (await page.locator('[data-add-race-submit]').isDisabled()))
await page.locator('[data-add-race-name]').fill('Fun 10K Kantor')
await page.locator('[data-add-race-date]').fill('2027-01-09')
await page.locator('[data-add-race-dist="10"]').click()
await page.locator('[data-add-race-preview]').waitFor()
const prevText = await page.locator('[data-add-race-preview]').innerText()
check('pratinjau: judul & sesi yang diganti (lari Sabtu + long run)', /Sab, 9 Jan 2027: Fun 10K Kantor — 10 km \(santai\)/.test(prevText) && (await page.locator('[data-add-race-removed] li').count()) === 2 && /Long/i.test(await page.locator('[data-add-race-removed]').innerText()), prevText.replace(/\n/g, ' | '))
await page.locator('[data-add-race-target]').fill('1:2x')
check('target salah format → nonaktif', await page.locator('[data-add-race-submit]').isDisabled())
await page.locator('[data-add-race-target]').fill('1:05:00')
await page.locator('[data-add-race]').screenshot({ path: `${outDir}/sheet.png` })
await page.locator('[data-add-race-submit]').click()
await page.locator('[data-add-race]').waitFor({ state: 'detached' })

const plan1 = (await table('trainingPlans'))[0]
const after = await table('planWorkouts')
const added = plan1.races.find((r) => r.name === 'Fun 10K Kantor')
check('lomba tersimpan sebagai santai + sesi yang diganti', added?.goal === 'fun' && added.targetSec === 3900 && added.added?.removed?.length === 2)
check('target & lomba utama tidak berubah', JSON.stringify(plan1.races.find((r) => r.id !== added?.id)) === JSON.stringify(plan0.races[0]) && JSON.stringify(plan1.goal ?? null) === JSON.stringify(plan0.goal ?? null))
const outside = (ws) => norm(ws.filter((w) => w.week !== '2027-01-04'))
check('minggu lain identik', JSON.stringify(outside(after)) === JSON.stringify(outside(before)))
const raceW = after.filter((w) => w.kind === 'race' && w.date === '2027-01-09')
check('sesi lomba santai di 9 Jan, bukan sesi kunci', raceW.length === 1 && raceW[0].key === false && raceW[0].distanceKm === 10)
check('tidak ada lari lain di 9–10 Jan', !after.some((w) => (w.date === '2027-01-09' || w.date === '2027-01-10') && w.kind !== 'strength' && w.kind !== 'race'))
const item = page.locator(`[data-race-link="${added.id}"]`)
check('kartu Program menampilkan lomba tambahan (Santai)', (await item.count()) === 1 && /Fun 10K Kantor/.test(await item.innerText()))
await page.locator('[data-plan-manage-page]').screenshot({ path: `${outDir}/program.png` })

// hapus → kembali persis
await page.locator(`[data-race-added="${added.id}"] [data-race-remove]`).click()
await page.locator('[data-race-remove-confirm]').click()
await item.waitFor({ state: 'detached' })
const plan2 = (await table('trainingPlans'))[0]
const back = await table('planWorkouts')
check('hapus: lomba hilang dari program', !plan2.races.some((r) => r.id === added.id) && plan2.races.length === 1)
check('hapus: jadwal kembali persis', JSON.stringify(norm(back)) === JSON.stringify(norm(before)))
check('lomba utama tanpa tombol hapus', (await page.locator('[data-race-remove]').count()) === 0)

// susun ulang → lomba tambahan jadi lomba santai biasa (tanpa data "added")
await page.locator('[data-add-race-open]').click()
await page.locator('[data-add-race-date]').fill('2027-01-16')
await page.locator('[data-add-race-preview]').waitFor()
await page.locator('[data-add-race-submit]').click()
await page.locator('[data-add-race]').waitFor({ state: 'detached' })
await page.getByRole('button', { name: /Ubah \/ susun ulang/ }).click()
await page.locator('[data-plan-form]').waitFor()
if (await page.locator('[data-plan-step-tab="4"]').count()) await page.locator('[data-plan-step-tab="4"]').click()
await page.getByRole('button', { name: 'Susun ulang mulai hari ini' }).click()
await page.locator('[data-plan-view]').waitFor()
const plan3 = (await table('trainingPlans'))[0]
const rebuilt = await table('planWorkouts')
const keep = plan3.races.find((r) => r.date === '2027-01-16')
check('susun ulang: lomba tambahan tetap ada sebagai santai, tanpa data pengganti', !!keep && keep.goal === 'fun' && keep.added === undefined && rebuilt.some((w) => w.kind === 'race' && w.date === '2027-01-16'))

check('tanpa error halaman', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
