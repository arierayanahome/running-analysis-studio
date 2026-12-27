/**
 * Uji end-to-end Phase 14Z — Kesehatan lebih rapi (Pixel 7, data SINTETIS):
 * status singkat di tab, disclaimer satu baris, form Checkup: hanya Tanda vital & Antropometri terbuka (juga saat Ubah),
 * Cari item membuka kategori & fokus ke kolom, PAR-Q+ "Isi ulang" bergaris, tombol kembali & menu bawah mengikuti asal.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/health14z-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/health14z')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-18T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['injuries'], 'readwrite')
    tx.objectStore('injuries').put({ id: 'inj-1', area: 'knee', side: 'L', label: 'Nyeri lutut (contoh)', startDate: '2026-12-15', recoveredDate: null, notes: '', createdAt: 1, updatedAt: 1 })
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.reload()

// 1) masuk dari Setelan
await page.goto(`${BASE}/#settings`)
await page.locator('[data-settings-health]').click()
await page.waitForFunction(() => location.hash === '#health')
await page.locator('[data-health-tab-status="injury"]').waitFor()
await page.waitForTimeout(300)
const back = page.locator('header a, main a').filter({ hasText: /^← / }).first()
check('dari Setelan: tombol kembali "← Setelan"', (await back.innerText()).trim() === '← Setelan', await back.innerText())
const navOn = await page.locator('nav[aria-label="Navigasi utama"] [aria-current="page"]').innerText()
check('dari Setelan: menu bawah Beranda yang menyala', /Beranda/.test(navOn), navOn)
const st = async (t) => (await page.locator(`[data-health-tab-status="${t}"]`).innerText()).trim()
check('status tab awal: Checkup "belum ada", PAR-Q+ "belum diisi", Cedera "1 aktif"', (await st('checkup')) === 'belum ada' && (await st('parq')) === 'belum diisi' && (await st('injury')) === '1 aktif', `${await st('checkup')} | ${await st('parq')} | ${await st('injury')}`)
check('tanpa skor di status tab', !/\/100|skor/i.test(await page.locator('nav[aria-label="Bagian kesehatan"]').innerText()))
const dis = page.locator('[data-health-disclaimer]')
check('disclaimer satu baris, tertutup, isi lengkap tetap ada', (await dis.count()) === 1 && !(await dis.evaluate((d) => d.open)) && /Bukan diagnosis/.test(await dis.locator('summary').innerText()) && /tidak mendiagnosis/.test(await dis.evaluate((d) => d.textContent)))
await page.screenshot({ path: `${outDir}/01-kosong.png`, fullPage: true })

// 2) form Checkup baru
await page.locator('[data-checkup-add]').click()
await page.locator('[data-checkup-editor="new"]').waitFor()
const openGroups = () => page.locator('[data-group]').evaluateAll((ds) => ds.filter((d) => d.open).map((d) => d.dataset.group).join(','))
check('form baru: hanya Tanda vital & Antropometri terbuka', (await openGroups()) === 'vital,anthro', await openGroups())
const h0 = await page.evaluate(() => document.documentElement.scrollHeight)
check('form baru ≤ 2200 px', h0 <= 2200, `${h0} px`)
await page.locator('[data-checkup-date]').fill('2026-04-23')
await page.locator('[data-item="bp-sys"] [data-field="value"]').fill('128')
await page.locator('[data-checkup-search]').fill('koles')
await page.locator('[data-search-results]').waitFor()
const res = await page.locator('[data-search-result]').evaluateAll((bs) => bs.map((b) => b.dataset.searchResult))
check('cari "koles" → item kolesterol muncul', res.length >= 2 && res.every((k) => /chol|ldl|hdl/i.test(k)), res.join(','))
await page.screenshot({ path: `${outDir}/02-cari.png` })
const target = res.find((k) => /ldl/i.test(k)) ?? res[0]
await page.locator(`[data-search-result="${target}"]`).click()
await page.waitForTimeout(250)
check('pilih hasil → kategori Profil lemak terbuka, kolom terfokus, kotak cari kosong', (await openGroups()).includes('lipid') && (await page.evaluate((k) => document.activeElement?.closest('[data-item]')?.dataset.item === k, target)) && (await page.locator('[data-checkup-search]').inputValue()) === '')
await page.keyboard.type('150')
await page.locator('[data-checkup-search]').fill('zzzz')
check('cari tanpa hasil → arahkan ke Item tambahan', /Item tambahan/.test(await page.locator('[data-search-results]').innerText()))
await page.locator('[data-checkup-search]').fill('')
const lipidCount = await page.locator('[data-group="lipid"] [data-group-count]').innerText()
check('hitungan kategori ikut terisi', /^1\/\d+ terisi$/.test(lipidCount), lipidCount)
const saveBtn = page.locator('[data-checkup-save]')
check('tombol Simpan menempel & terlihat', await saveBtn.isVisible() && /Simpan \(2 item\)/.test(await saveBtn.innerText()))
await page.screenshot({ path: `${outDir}/03-form.png`, fullPage: true })
await saveBtn.click()
await page.waitForFunction(() => location.hash === '#health')
await page.locator('[data-health-tab-status="checkup"]').waitFor()
await page.waitForTimeout(300)
check('setelah simpan: status Checkup "4 bln lagi"', (await st('checkup')) === '4 bln lagi', await st('checkup'))

// 3) Ubah checkup → tetap hanya 2 kategori terbuka
const detailHref = await page.locator('a[href^="#health/checkup/"]').filter({ hasNotText: 'Tambah' }).first().getAttribute('href')
await page.goto(`${BASE}/${detailHref}/edit`)
await page.locator('[data-checkup-editor="edit"]').waitFor()
check('Ubah: kategori berisi tidak terbuka otomatis (hanya Tanda vital & Antropometri)', (await openGroups()) === 'vital,anthro', await openGroups())
check('Ubah: Profil lemak menunjukkan "1/… terisi" di judul', /^1\/\d+ terisi$/.test(await page.locator('[data-group="lipid"] [data-group-count]').innerText()))
check('label kecil "Kesehatan" di samping judul detail dihapus', !(await page.locator('header').first().innerText()).includes('Kesehatan\n'))

// 4) PAR-Q+
await page.goto(`${BASE}/#health/parq`)
await page.locator('[data-parq-start]').click()
await page.locator('[data-parq-form]').waitFor()
for (let i = 0; i < 7; i++) await page.locator(`[data-parq-q="${i}"] [data-answer="${i === 5 ? 'yes' : 'no'}"]`).click()
await page.locator('[data-parq-save]').click()
await page.locator('[data-parq-result]').waitFor()
await page.waitForTimeout(300)
check('status PAR-Q+ "1 jawaban Ya"', (await st('parq')) === '1 jawaban Ya', await st('parq'))
const cls = await page.locator('[data-parq-start]').getAttribute('class')
check('"Kondisi berubah? Isi ulang" bergaris, bukan tombol utama', /border/.test(cls) && !/bg-volt/.test(cls) && /Isi ulang/.test(await page.locator('[data-parq-start]').innerText()))
await page.screenshot({ path: `${outDir}/04-parq.png`, fullPage: true })

// 5) masuk dari Latihan → kembali ke Latihan
await page.goto(`${BASE}/#training`)
await page.locator('[data-health-shortcut]').first().click()
await page.waitForFunction(() => location.hash.startsWith('#health'))
await page.waitForTimeout(300)
const back2 = page.locator('header a, main a').filter({ hasText: /^← / }).first()
check('dari Latihan: "← Latihan" & menu Latihan menyala', (await back2.innerText()).trim() === '← Latihan' && /Latihan/.test(await page.locator('nav[aria-label="Navigasi utama"] [aria-current="page"]').innerText()))

await context.close()
check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
