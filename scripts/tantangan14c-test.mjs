/**
 * Uji end-to-end Paket C (Tantangan bulanan pribadi) — Pixel 7.
 * Data sintetis disuntik ke IndexedDB. Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/tantangan14c-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/tantangan14c'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const errors = []
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-24T07:00:00+07:00'))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()

const put = (stores) => page.evaluate((stores) => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(Object.keys(stores), 'readwrite')
    for (const [name, rows] of Object.entries(stores)) for (const row of rows) tx.objectStore(name).put(row)
    tx.oncomplete = () => { db.close(); res() }
  }
}), stores)
const del = (store, key) => page.evaluate(([store, key]) => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => { const tx = r.result.transaction(store, 'readwrite'); tx.objectStore(store).delete(key); tx.oncomplete = () => { r.result.close(); res() } }
}), [store, key])
const act = (id, date, km) => ({ id, source: 'gpx', dedupeKey: id, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: km, movingSec: km * 400, elapsedSec: km * 400 + 20, elevationGainM: 10, avgHr: 150, maxHr: 170, importedAt: 1 })

// Senin/Rabu 5 km, Sabtu 10 km — 1 Sep s.d. 23 Des 2026
const acts = []
for (let t = Date.parse('2026-09-01T00:00:00Z'); t <= Date.parse('2026-12-23T00:00:00Z'); t += 86_400_000) {
  const d = new Date(t)
  if ([1, 3, 6].includes(d.getUTCDay())) { const date = d.toISOString().slice(0, 10); acts.push(act(`r-${date}`, date, d.getUTCDay() === 6 ? 10 : 5)) }
}
const decKm = acts.filter((a) => a.date.startsWith('2026-12')).reduce((s, a) => s + a.distanceKm, 0)
const novKm = acts.filter((a) => a.date.startsWith('2026-11')).reduce((s, a) => s + a.distanceKm, 0)
await put({ activities: acts, settings: [{ id: 'challenges', key: 'challenges', value: { '2026-11': [{ id: 'ch-nov', kind: 'km', target: 200, createdAt: '2026-11-01' }] } }] })
await page.reload()
await page.locator('[data-home-readiness]').waitFor()

// 1) Beranda Lengkap: kartu ajakan
const empty = page.locator('[data-home-challenge-empty]')
check('Beranda Lengkap: ajakan "Pasang tantangan bulan ini"', (await empty.count()) === 1 && /Pasang tantangan bulan ini/.test(await empty.innerText()))
await tapMenu(page, '[data-view-switch="Beranda"] [data-view="compact"]')
await page.locator('[data-home-view="compact"]').waitFor()
check('Ringkas tanpa tantangan: tidak ada strip', (await page.locator('[data-home-challenges]').count()) === 0)
await tapMenu(page, '[data-view-switch="Beranda"] [data-view="full"]')
await page.locator('[data-home-view="full"]').waitFor()

// 2) buka kelola dari kartu
await empty.click()
await page.locator('[data-challenges="2026-12"]').waitFor()
check('Tap ajakan membuka Progres › Tantangan bulanan', /#runs\/progress\/tantangan/.test(page.url()) && (await page.locator('[data-challenge-none]').count()) === 1)

// 3) tambah: km dengan usulan & peringatan
await page.locator('[data-challenge-add]').click()
const target = page.locator('[data-challenge-target]')
check('Usulan km dari rata-rata 3 bulan', (await target.inputValue()) === '90' && (await page.locator('[data-challenge-suggest="1"]').count()) === 1, await target.inputValue())
check('Usulan 90 km: tanpa peringatan kenaikan', (await page.locator('[data-challenge-ramp]').count()) === 0)
await target.fill('120')
const ramp = page.locator('[data-challenge-ramp]')
check('120 km: peringatan naik 35% (info)', (await ramp.count()) === 1 && /naik 35%/.test(await ramp.innerText()) && /20 km\/minggu/.test(await ramp.innerText()), await ramp.innerText().catch(() => ''))
await target.fill('0')
check('Target 0 tidak bisa disimpan', await page.locator('[data-challenge-save]').isDisabled())
await target.fill('120')
await page.locator('[data-challenge-save]').click()
await page.locator('[data-challenge-item="km"]').waitFor()
const kmLine = await page.locator('[data-challenge-item="km"] [data-challenge-line]').innerText()
const perDay = Math.round(((120 - decKm) / 8) * 10) / 10
check('Progres km faktual', kmLine === `${decKm}/120 km · 8 hari lagi · rata-rata perlu ${perDay.toLocaleString('id-ID')} km/hari`, kmLine)

// 4) lari panjang (tercapai) & minggu konsisten
await page.locator('[data-challenge-add]').click()
await page.selectOption('[data-challenge-kind]', 'long')
await page.locator('[data-challenge-minkm]').fill('10')
await target.fill('2')
await page.locator('[data-challenge-save]').click()
const longIt = page.locator('[data-challenge-item="long"]')
await longIt.waitFor()
check('Lari panjang: tercapai + tanggalnya', (await longIt.getAttribute('data-done')) === '1' && (await longIt.locator('[data-challenge-line]').innerText()) === '3/2 lari · tercapai 12 Des', await longIt.locator('[data-challenge-line]').innerText())
await page.locator('[data-challenge-add]').click()
await page.selectOption('[data-challenge-kind]', 'weeks')
check('Jenis yang sudah dipakai tidak ditawarkan lagi', !(await page.locator('[data-challenge-kind] option').allInnerTexts()).some((t) => /Jarak sebulan|Lari panjang/.test(t)))
await page.locator('[data-challenge-perweek]').fill('3')
await target.fill('4')
await page.locator('[data-challenge-save]').click()
await page.locator('[data-challenge-item="weeks"]').waitFor()
const wl = await page.locator('[data-challenge-item="weeks"] [data-challenge-line]').innerText()
// minggu Senin 7 & 14 Des: 3 lari; minggu 21 Des baru 2 lari s.d. 23 Des
check('Minggu konsisten: 2 minggu (Senin di Desember) dengan ≥ 3 lari', /^2\/4 minggu/.test(wl), wl)
check('Maks 3: tombol tambah hilang', (await page.locator('[data-challenge-add]').count()) === 0)
await page.screenshot({ path: `${outDir}/01-kelola.png`, fullPage: false })

// 5) diubah di hari yang sama: tanpa catatan; dua hari kemudian: dicatat. Hapus dengan konfirmasi
await page.locator('[data-challenge-item="km"] [data-challenge-edit]').click()
await page.locator('[data-challenge-editor="edit"]').waitFor()
await target.fill('110')
await page.locator('[data-challenge-save]').click()
await page.locator('[data-challenge-item="km"]').waitFor()
check('Diubah di hari dibuat: tanpa catatan', !/target diubah/.test(await page.locator('[data-challenge-item="km"] [data-challenge-line]').innerText()))
await page.clock.setFixedTime(new Date('2026-12-26T07:00:00+07:00'))
await page.reload()
await page.locator('[data-challenge-item="km"]').waitFor()
await page.locator('[data-challenge-item="km"] [data-challenge-edit]').click()
await page.locator('[data-challenge-editor="edit"]').waitFor()
await target.fill('100')
await page.locator('[data-challenge-save]').click()
await page.locator('[data-challenge-item="km"]').waitFor()
const edited = await page.locator('[data-challenge-item="km"] [data-challenge-line]').innerText()
check('Target diubah: 100 km + "target diubah 26 Des"', edited.startsWith(`${decKm}/100 km · 6 hari lagi`) && /target diubah 26 Des/.test(edited), edited)
await page.clock.setFixedTime(new Date('2026-12-24T07:00:00+07:00'))
await page.locator('[data-challenge-item="weeks"] [data-challenge-delete]').click()
await page.locator('[data-challenge-delete-yes]').click()
await page.waitForFunction(() => !document.querySelector('[data-challenge-item="weeks"]'))
check('Hapus dengan konfirmasi', (await page.locator('[data-challenge-item]').count()) === 2)

// 6) riwayat November
const nov = page.locator('[data-challenge-month="2026-11"]')
check('Riwayat November: 0 dari 1 tercapai', (await nov.count()) === 1 && /0 dari 1 tercapai/.test(await nov.innerText()) && (await nov.innerText()).includes(`${novKm}/200 km · belum tercapai`), await nov.innerText().catch(() => ''))

// 7) Beranda Lengkap & Ringkas
await page.goto(`${BASE}/#dashboard`)
await page.reload()
await page.locator('[data-home-view="full"]').waitFor()
const homeKm = page.locator('[data-home-view="full"] [data-home-challenge="km"] [data-home-challenge-line]')
const perDay100 = Math.round(((100 - decKm) / 8) * 10) / 10
check('Kartu Beranda Lengkap: progres km', (await homeKm.innerText()) === `${decKm}/100 km · 8 hari lagi · rata-rata perlu ${perDay100.toLocaleString('id-ID')} km/hari`, await homeKm.innerText())
check('Kartu Beranda: lari panjang "Tercapai"', (await page.locator('[data-home-view="full"] [data-home-challenge="long"][data-done="1"]').count()) === 1)
await page.locator('[data-home-view="full"] [data-home-challenge="km"]').scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/02-beranda-lengkap.png` })
await tapMenu(page, '[data-view-switch="Beranda"] [data-view="compact"]')
const strip = page.locator('[data-home-challenges="compact"]')
await strip.waitFor()
check('Ringkas: strip tantangan 2 baris', (await strip.locator('[data-home-challenge]').count()) === 2)
await strip.scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/03-beranda-ringkas.png` })

// 8) cedera aktif → catatan pemulihan
await put({ injuries: [{ id: 'inj-1', area: 'shin', side: 'L', label: '', startDate: '2026-12-20', recoveredDate: null, notes: '', createdAt: 1, updatedAt: 1 }] })
await page.reload()
await page.locator('[data-home-view="compact"]').waitFor()
check('Cedera aktif: "tidak perlu dikejar"', (await page.locator('[data-home-challenges] [data-home-challenge-rest]').count()) === 1)
await del('injuries', 'inj-1')

// 9) rapor bulanan
await page.goto(`${BASE}/#runs/progress/rapor`)
await page.locator('[data-rapor-section="challenges"]').waitFor({ timeout: 15000 }).catch(() => {})
const rs = page.locator('[data-rapor-section="challenges"]')
check('Rapor bulanan: bagian Tantangan', (await rs.count()) === 1 && (await rs.locator('[data-rapor-row]').count()) === 2 && /Tercapai/.test(await rs.innerText()) && /Berjalan/.test(await rs.innerText()))

// 10) tersimpan setelah muat ulang
await page.goto(`${BASE}/#runs/progress/tantangan`)
await page.reload()
await page.locator('[data-challenge-item="km"]').waitFor()
check('Tersimpan setelah muat ulang', (await page.locator('[data-challenge-item]').count()) === 2)

check('Tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
