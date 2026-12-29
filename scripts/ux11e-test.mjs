/**
 * Uji end-to-end Phase 11E: Keluarga — dua HP (dua konteks browser terpisah, penyimpanan terpisah) saling kirim
 * progres umum lewat tautan, tanpa server & tanpa login. Pixel 7, jam dipatok Sabtu 19 Des 2026. Data sintetis.
 * navigator.share di-stub supaya teks yang "dikirim ke WhatsApp" bisa dibaca tes.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ux11e-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/ux11e'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const gpx = (n) => resolve(`tests/fixtures/gpx/${n}.gpx`)
const errors = []

const browser = await chromium.launch()
async function phone(label) {
  const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
  await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
  await context.addInitScript(() => {
    navigator.share = async (d) => {
      window.__shared = d.text
    }
  })
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
  page.on('pageerror', (e) => errors.push(`${label}: ${e}`))
  page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(`${label}: ${m.text()}`))
  return page
}
const importRuns = async (page, files) => {
  await page.evaluate(() => (location.hash = '#runs'))
  await page.getByTestId('activity-input').setInputFiles(files)
  await page.locator('[data-import-report]').waitFor()
}
const shared = (page) => page.waitForFunction(() => window.__shared).then(() => page.evaluate(() => { const t = window.__shared; window.__shared = undefined; return t }))
const linkOf = (text) => text.match(/https?:\/\/\S+#dashboard\/family\/RAF1[A-Za-z0-9_-]+/)?.[0]
const open = async (page, link) => {
  const url = link.replace(/^https?:\/\/[^/]+/, BASE)
  // tautan yang sama diketuk lagi = halaman dimuat ulang (bukan sekadar ganti hash)
  if (page.url() === url) await page.reload()
  else await page.goto(url)
  await page.locator('[data-family-outcome]').waitFor()
  return page.locator('[data-family-outcome]').getAttribute('data-family-outcome')
}
const payload = (link) => JSON.parse(Buffer.from(link.split('/RAF1')[1], 'base64url').toString('utf8'))
const fake = (id, name) => `${BASE}/#dashboard/family/RAF1${Buffer.from(JSON.stringify([1, id, name, '2026-12-18', [10, 20], [3, null, null, null, null, null, null], 0, 3, [null, null], [null, null], '2026-12-14'])).toString('base64url')}`

const A = await phone('Ayah')
const B = await phone('Bunda')

// 1) Ayah: data + kartu Keluarga kosong → kirim (minta nama panggilan sekali)
await A.goto(`${BASE}/#dashboard`)
await importRuns(A, [resolve('tests/fixtures/strava/monthly-6m.csv'), gpx('zepp-easy-run'), gpx('zepp-fartlek')])
await A.evaluate(() => (location.hash = '#dashboard'))
await A.locator('[data-family-card]').waitFor()
const order = await A.locator('[data-home-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-home-card')))
check('Beranda: kartu Keluarga tampil, tanpa kartu Progres lari (Paket H)', order.includes('family') && !order.includes('dash'), order.join(','))
check('kartu kosong: ajakan + tombol Kirim progres saya', /WhatsApp/.test(await A.locator('[data-family-card]').innerText()) && (await A.locator('[data-family-card] [data-family-member]').count()) === 0)
await A.locator('[data-family-card] button[data-family-send]').click()
await A.locator('[data-family-name]').fill('Ayah')
await A.locator('form button[data-family-send]').click()
const textA = await shared(A)
const linkA = linkOf(textA)
check('pesan WhatsApp: ringkasan + tautan #dashboard/family/RAF1…', !!linkA && /^Progres lari Ayah: [\d,]+ km di Desember, minggu ini \d\/5 lari/.test(textA), textA.slice(0, 90))
const pA = payload(linkA)
check('isi tautan hanya ringkasan umum (11 isian, tanpa GPS/HR/pace)', pA.length === 11 && pA[2] === 'Ayah' && !/lat|lon|hr|pace/i.test(JSON.stringify(pA.filter((_, i) => i !== 1))) /* isian ke-2 = id acak (bisa memuat huruf "hr") */ && linkA.length < 600, `${linkA.length} karakter`)
check('pesan hasil "Terkirim"', (await A.locator('[data-family-msg]').getAttribute('data-family-msg')) === 'shared')

// 2) Bunda (HP lain) membuka tautan → kartu Ayah tersimpan di HP Bunda
await B.goto(`${BASE}/#dashboard`)
await importRuns(B, [gpx('zepp-easy-run')])
check('Bunda membuka tautan Ayah → ditambahkan', (await open(B, linkA)) === 'added')
await B.locator('[data-family-home]').click()
await B.locator('[data-family-card]').waitFor()
const rowsB = await B.locator('[data-family-card] [data-family-member]').evaluateAll((els) => els.map((e) => e.getAttribute('data-family-member')))
check('Beranda Bunda: baris Kamu + Ayah', rowsB.length === 2 && rowsB[0] === 'me' && rowsB[1] === pA[1], rowsB.join(','))
const ayahRow = await B.locator(`[data-family-member="${pA[1]}"]`).innerText()
check('baris Ayah: km bulan ini, lari minggu ini/target, update & lari terakhir', /Ayah/.test(ayahRow) && /km/.test(ayahRow) && /\/5 minggu ini/.test(ayahRow) && /update hari ini/.test(ayahRow) && /Lari /.test(ayahRow), ayahRow.replace(/\n/g, ' · '))
await B.locator('[data-home-card="family"]').screenshot({ path: `${outDir}/bunda-kartu-keluarga.png` })

// 3) Bunda membalas → Ayah melihat Bunda
await B.locator('[data-family-card] button[data-family-send]').click()
await B.locator('[data-family-name]').fill('Bunda')
await B.locator('form button[data-family-send]').click()
const linkB = linkOf(await shared(B))
check('Ayah membuka tautan Bunda → ditambahkan', (await open(A, linkB)) === 'added')

// 4) Ayah import GPX baru → tombol "Kirim update ke keluarga" di hasil import → Bunda dapat data baru
await importRuns(A, [gpx('zepp-long-run')])
// data keluarga dibaca async → tunggu dulu (sebelumnya kadang flaky)
check('setelah import: tawaran kirim update ke keluarga', await A.locator('[data-import-family]').waitFor({ timeout: 5000 }).then(() => true, () => false))
await A.locator('[data-import-family] button[data-family-send]').click()
const linkA2 = linkOf(await shared(A))
check('tautan update: id sama, km bulan ini bertambah', payload(linkA2)[1] === pA[1] && payload(linkA2)[4].at(-1) > pA[4].at(-1), `${pA[4].at(-1)} → ${payload(linkA2)[4].at(-1)} km`)
check('Bunda membuka update → diperbarui (bukan orang baru)', (await open(B, linkA2)) === 'updated')
check('buka tautan yang sama lagi → sudah terbaru', (await open(B, linkA2)) === 'same')
check('tautan lama setelah update → tidak dipakai/tetap', ['same', 'updated', 'older'].includes(await open(B, linkA)))
await open(B, linkA2)

// 5) tautan sendiri, rusak, penuh, hapus
check('tautan progres sendiri → ditandai milik sendiri', (await open(A, linkA2)) === 'self')
check('tautan rusak/terpotong → ditolak', (await open(B, `${BASE}/#dashboard/family/RAF1abc`)) === 'invalid')
check('tautan berisi HTML/nama aneh → ditolak', (await open(B, fake('Orang00001', '<img src=x>'))) === 'invalid')
check('anggota ke-2 (3 orang termasuk saya) → ditambahkan', (await open(B, fake('Orang00002', 'Kakak'))) === 'added')
check('anggota ke-3 → penuh (maks 3 orang)', (await open(B, fake('Orang00003', 'Adik'))) === 'full')
check('halaman Keluarga: Anggota 3/3 orang', /Anggota \(3\/3 orang\)/i.test(await B.locator('main').innerText()))
await B.locator('[data-family-remove="Orang00002"]').click()
await B.locator('[data-family-remove-confirm="Orang00002"]').click()
await B.waitForFunction(() => !document.querySelector('[data-family-member="Orang00002"]'))
check('hapus anggota (2 ketukan) → hilang', (await B.locator('[data-family-member]').count()) === 1)
await B.setViewportSize({ width: 360, height: 780 })
check('360px halaman Keluarga: tanpa overflow horizontal', await B.evaluate(() => document.documentElement.scrollWidth <= 360))
check('penjelasan privasi: yang dibagikan & tidak', /Tidak dibagikan: rute\/GPS/.test(await B.locator('[data-family-privacy]').innerText()))
await B.screenshot({ path: `${outDir}/bunda-kelola.png`, fullPage: true })

// 6) ganti nama panggilan
await A.goto(`${BASE}/#dashboard/family`)
await A.locator('[data-family-rename]').fill('Papa')
await A.getByRole('button', { name: 'Simpan', exact: true }).click()
await A.waitForTimeout(300)
await A.locator('main button[data-family-send]').last().click()
check('ganti nama panggilan → tautan berikutnya pakai nama baru', payload(linkOf(await shared(A)))[2] === 'Papa')

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
