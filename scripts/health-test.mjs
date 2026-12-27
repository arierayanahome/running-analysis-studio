/**
 * Uji end-to-end Phase 10B (Kesehatan › PAR-Q+ & riwayat cedera) — Pixel 7, jam dipatok 18 Des 2026.
 * Semua data SINTETIS (check-in & cedera karangan) — bukan data siapa pun.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/health-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync, readFileSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/health'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', acceptDownloads: true })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-18T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

const insights = async () => {
  await page.goto(`${BASE}/#dashboard`)
  await page.reload()
  await page.locator('[data-home-readiness]').waitFor()
  await tapMenu(page, '[data-insight-icon]')
  await page.locator('[data-insight-sheet]').waitFor()
  const ids = await page.locator('[data-insight-sheet] [data-insight]').evaluateAll((els) => els.map((e) => e.getAttribute('data-insight')))
  const text = await page.locator('[data-insight-sheet]').innerText()
  await page.keyboard.press('Escape')
  return { ids, text }
}
const go = async (hash, sel) => {
  await page.goto(`${BASE}/${hash}`)
  await page.locator(sel).first().waitFor()
}

// data sintetis: 1 lari + check-in nyeri lutut kiri 3 hari berturut-turut
await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['activities', 'checkins'], 'readwrite')
    tx.objectStore('activities').put({ id: 'h-run-1', source: 'strava', dedupeKey: 'strava:h1', name: 'Lari pagi', sport: 'run', sportRaw: 'Run', startTime: Date.parse('2026-12-10T06:00:00+07:00'), date: '2026-12-10', distanceKm: 5, movingSec: 1800, elapsedSec: 1830, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 1 })
    const ci = (date, pain) => tx.objectStore('checkins').put({ id: `checkin-${date}`, date, sleepHours: 7, sleepQuality: 3, fatigue: 2, soreness: 2, pain, notes: '', createdAt: 1, updatedAt: 1 })
    ci('2026-12-10', [])
    ci('2026-12-15', [{ area: 'knee', side: 'L', score: 4 }])
    ci('2026-12-16', [{ area: 'knee', side: 'L', score: 5 }, { area: 'calf', side: 'R', score: 2 }])
    ci('2026-12-17', [{ area: 'knee', side: 'L', score: 6 }])
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
let ins = await insights()
check('Beranda: insight "Belum mengisi PAR-Q+" & ajakan catat cedera lutut kiri', ins.ids.includes('parq-none') && ins.ids.includes('injury-suggest-knee-L'), ins.ids.join(','))
check('ajakan cedera: skor 4, 5, 6 + "bukan diagnosis"', /4, 5, 6.*bukan diagnosis/s.test(ins.text))
check('insight nyeri lutut kiri tidak dobel (digantikan ajakan catat)', !ins.ids.includes('pain-knee:L'))
check('tanpa penanda cedera aktif', (await page.locator('[data-home-injury]').count()) === 0)

// ---------- PAR-Q+
await go('#health/parq', '[data-parq-due]')
check('tab PAR-Q+ aktif & belum diisi', (await page.locator('[data-health-tab="parq"][aria-current="page"]').count()) === 1 && (await page.locator('[data-parq-due="none"]').count()) === 1)
await page.locator('[data-parq-start]').click()
await page.locator('[data-parq-form]').waitFor()
check('form: 7 pertanyaan', (await page.locator('[data-parq-q]').count()) === 7)
await page.locator('[data-parq-q="0"] [data-answer="no"]').click()
await page.locator('[data-parq-save]').click()
check('validasi: semua harus dijawab', /ketujuh/.test(await page.locator('[data-parq-error]').innerText()))
for (let i = 0; i < 7; i++) await page.locator(`[data-parq-q="${i}"] [data-answer="${i === 5 ? 'yes' : 'no'}"]`).click()
check('penghitung 7/7 dijawab', /7\/7/.test(await page.locator('[data-parq-save]').innerText()))
await page.screenshot({ path: `${outDir}/parq-form.png`, fullPage: true })
await page.locator('[data-parq-save]').click()
await page.locator('[data-parq-result]').waitFor()
check('ada "Ya" → saran konsultasi, bukan larangan/diagnosis', (await page.locator('[data-parq-result="yes"]').count()) === 1 && /berkonsultasi.*bukan larangan dan bukan diagnosis/s.test(await page.locator('[data-parq-result]').innerText()))
check('pertanyaan yang dijawab Ya disebut (no. 6)', /no\. 6/.test(await page.locator('[data-parq-result]').innerText()))
check('riwayat: 1 baris "1 jawaban Ya (no. 6)"', /1 jawaban Ya \(no\. 6\)/.test(await page.locator('[data-parq-row="2026-12-18"]').innerText()))
await page.screenshot({ path: `${outDir}/parq-hasil.png`, fullPage: true })
ins = await insights()
check('Beranda: insight "PAR-Q+: ada jawaban Ya" (warn)', ins.ids.includes('parq-yes') && !ins.ids.includes('parq-none'))
// kondisi berubah → isi ulang
await page.clock.setFixedTime(new Date('2026-12-18T07:10:00+07:00'))
await go('#health/parq', '[data-parq-start]')
check('tombol "Kondisi berubah? Isi ulang"', /Kondisi berubah/.test(await page.locator('[data-parq-start]').innerText()))
await page.locator('[data-parq-start]').click()
await page.locator('[data-parq-form]').waitFor()
for (let i = 0; i < 7; i++) await page.locator(`[data-parq-q="${i}"] [data-answer="no"]`).click()
await page.locator('[data-parq-save]').click()
await page.locator('[data-parq-result="no"]').waitFor()
check('semua Tidak → "menambah aktivitas fisik secara bertahap"', /secara bertahap/.test(await page.locator('[data-parq-result]').innerText()))
check('riwayat 2 pengisian', (await page.locator('[data-parq-row]').count()) === 2)
ins = await insights()
check('Beranda: insight PAR-Q+ hilang setelah semua Tidak', !ins.ids.some((i) => i.startsWith('parq-')))
await go('#health/parq', '[data-parq-row]')
await page.locator('[data-parq-delete]').last().click()
await page.locator('[data-parq-delete-yes]').click()
await page.waitForFunction(() => document.querySelectorAll('[data-parq-row]').length === 1)
check('hapus satu pengisian (dengan konfirmasi)', (await page.locator('[data-parq-row]').count()) === 1)

// ---------- Cedera
await go('#health/injury', '[data-injury-add]')
check('ajakan catat dari check-in tampil di tab Cedera', (await page.locator('[data-injury-suggest="knee-L"]').count()) === 1)
check('kosong: empty state', /Belum ada riwayat cedera/.test(await page.locator('main').innerText()))
await page.locator('[data-injury-suggest-add]').click()
await page.locator('[data-injury-editor="new"]').waitFor()
check('form dari ajakan: area Lutut & sisi kiri terpilih', (await page.locator('[data-injury-area="knee"]').getAttribute('aria-checked')) === 'true' && (await page.locator('[data-injury-side="L"]').getAttribute('aria-checked')) === 'true')
await page.locator('[data-injury-start]').fill('2026-12-19')
await page.locator('[data-injury-save]').click()
check('validasi: mulai di masa depan ditolak', /masa depan/.test(await page.locator('[data-injury-error]').innerText()))
await page.locator('[data-injury-start]').fill('2026-12-15')
await page.locator('[data-injury-label]').fill('Nyeri lutut sisi luar (contoh)')
await page.locator('[data-injury-notes]').fill('Fisio: kurangi volume 1 minggu, latihan penguatan pinggul. (contoh)')
await page.locator('[data-injury-save]').click()
await page.locator('[data-injury-detail]').waitFor()
check('detail: aktif · hari ke-4', /Aktif · hari ke-4/.test(await page.locator('[data-injury-status="active"]').innerText()))
check('grafik nyeri: 3 batang dari check-in (4, 5, 6)', JSON.stringify(await page.locator('[data-pain-bar]').evaluateAll((els) => els.map((e) => e.getAttribute('data-pain-bar')))) === '["4","5","6"]')
check('ringkasan: 3 check-in · tertinggi 6/10 + "data masih sedikit"', /3 check-in · tertinggi 6\/10/.test(await page.locator('[data-pain-summary]').innerText()) && /masih sedikit/.test(await page.locator('main').innerText()))
check('catatan fisio tampil', /penguatan pinggul/.test(await page.locator('[data-injury-notes-view]').innerText()))
await page.screenshot({ path: `${outDir}/cedera-detail.png`, fullPage: true })
ins = await insights()
check('Beranda: insight "Cedera aktif: Lutut kiri · hari ke-4", ajakan hilang', ins.ids.some((i) => i.startsWith('injury-active-')) && !ins.ids.includes('injury-suggest-knee-L') && /Cedera aktif: Lutut kiri · hari ke-4/.test(ins.text))
check('Beranda: penanda cedera aktif', /Cedera aktif: Lutut kiri · hari ke-4/.test(await page.locator('[data-home-injury]').innerText()))
await page.screenshot({ path: `${outDir}/beranda-cedera.png` })
await page.locator('[data-home-injury]').click()
await page.locator('[data-injury-detail]').waitFor()
check('penanda → detail cedera', true)

// cedera lama yang sudah pulih + validasi
await go('#health/injury/new', '[data-injury-editor="new"]')
await page.locator('[data-injury-area="lower-back"]').click()
check('punggung bawah: tanpa pilihan sisi', (await page.locator('[data-injury-side]').count()) === 0)
await page.locator('[data-injury-area="shin"]').click()
await page.locator('[data-injury-side="R"]').click()
await page.locator('[data-injury-start]').fill('2026-10-01')
await page.locator('[data-injury-set-recovered]').click()
await page.locator('[data-injury-recovered]').fill('2026-09-20')
await page.locator('[data-injury-save]').click()
check('validasi: pulih sebelum mulai ditolak', /sebelum/.test(await page.locator('[data-injury-error]').innerText()))
await page.locator('[data-injury-recovered]').fill('2026-10-20')
await page.locator('[data-injury-save]').click()
await page.locator('[data-injury-status="recovered"]').waitFor()
check('cedera pulih: lama 20 hari', /20 hari/.test(await page.locator('[data-injury-status]').innerText()))
check('tanpa check-in di periode: penjelasan, tanpa grafik', (await page.locator('[data-pain-empty]').count()) === 1 && (await page.locator('[data-pain-chart]').count()) === 0)
await go('#health/injury', '[data-injury-row]')
const order = await page.locator('[data-injury-row]').evaluateAll((els) => els.map((e) => e.innerText.split('\n')[0]))
check('daftar: yang aktif di atas, bertanda AKTIF', order.length === 2 && /Lutut kiri.*AKTIF/.test(order[0]) && /Tulang kering kanan/.test(order[1]), order.join(' | '))

// ubah + tandai pulih
await page.locator('[data-injury-row]').first().click()
await page.locator('[data-injury-edit]').click()
await page.locator('[data-injury-editor="edit"]').waitFor()
check('edit: isian lama termuat', (await page.locator('[data-injury-label]').inputValue()) === 'Nyeri lutut sisi luar (contoh)')
await page.locator('[data-injury-label]').fill('Nyeri lutut (diubah, contoh)')
await page.locator('[data-injury-save]').click()
await page.locator('[data-injury-recover]').click()
await page.locator('[data-injury-status="recovered"]').waitFor()
check('ubah tersimpan & tandai pulih hari ini', /diubah/.test(await page.locator('[data-injury-detail]').innerText()) && /Pulih 18 Desember 2026/.test(await page.locator('[data-injury-status]').innerText()))
ins = await insights()
check('Beranda: penanda & insight cedera aktif hilang setelah pulih', (await page.locator('[data-home-injury]').count()) === 0 && !ins.ids.some((i) => i.startsWith('injury-')), `${await page.locator('[data-home-injury]').count()} ${ins.ids.join(',')}`)

// ---------- cadangan
await go('#settings', '[data-settings-health]')
const dl = page.waitForEvent('download')
await page.getByRole('button', { name: 'Export JSON' }).click()
const file = `${outDir}/backup.json`
await (await dl).saveAs(file)
await page.getByText(/catatan cedera \(data kesehatan/).waitFor({ timeout: 5000 }).catch(() => {})
check('pesan export: PAR-Q+ & cedera + peringatan data kesehatan', /1 PAR-Q\+, 2 catatan cedera \(data kesehatan/.test(await page.locator('body').innerText()))
const backup = JSON.parse(readFileSync(file, 'utf8'))
check('file cadangan: 1 PAR-Q+ & 2 cedera', backup.counts.parq === 1 && backup.counts.injuries === 2)
await go('#health/injury', '[data-injury-row]')
await page.locator('[data-injury-row]').last().click()
await page.locator('[data-injury-delete]').click()
await page.locator('[data-injury-delete-yes]').click()
await page.locator('[data-injury-add]').waitFor()
await page.waitForFunction(() => document.querySelectorAll('[data-injury-row]').length === 1)
check('hapus catatan cedera', (await page.locator('[data-injury-row]').count()) === 1)
await go('#settings', '[data-settings-health]')
await page.getByTestId('import-input').setInputFiles(file)
await page.locator('[data-import-report]').waitFor()
check('pulihkan: 1 cedera ditambahkan', (await page.locator('[data-import-report] [data-row="injuries"] td').nth(1).innerText()).trim() === '1')

// ---------- terang + 360px + kontras
await page.evaluate(() => localStorage.setItem('rt40-theme', 'light'))
await page.setViewportSize({ width: 360, height: 780 })
const contrast = () => page.evaluate(() => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const rgba = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return `rgba(${d[0]},${d[1]},${d[2]},${d[3] / 255})` }
  const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const [r, g, b] = m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const mix = (fg, bg) => { const f = fg.match(/[\d.]+/g).map(Number); const b = bg.match(/[\d.]+/g).map(Number); const a = f[3] ?? 1; return `rgb(${[0, 1, 2].map((i) => f[i] * a + b[i] * (1 - a)).join(',')})` }
  const bgOf = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); const a = c.match(/[\d.]+/g).map(Number)[3] ?? 1; if (a > 0) { layers.push(c); if (a >= 1) break } } let out = 'rgb(242,244,247)'; for (const c of layers.reverse()) out = mix(c, out); return out }
  const bad = []; let n = 0
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (w.nextNode()) {
    const t = w.currentNode, el = t.parentElement
    if (!t.textContent.trim() || !el || el.closest('[aria-hidden="true"], svg, [disabled]')) continue
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || Number(cs.opacity) < 1) continue
    const bg = bgOf(el), fg = mix(rgba(cs.color), bg), a = lum(fg), b = lum(bg)
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); n++
    const big = parseFloat(cs.fontSize) >= 18.66 || (parseFloat(cs.fontSize) >= 14 && Number(cs.fontWeight) >= 700)
    if (ratio < (big ? 3 : 4.5)) bad.push(`${t.textContent.trim().slice(0, 24)} ${ratio.toFixed(2)}`)
  }
  return { n, bad }
})
const injId = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => { const q = r.result.transaction('injuries').objectStore('injuries').getAll(); q.onsuccess = () => { r.result.close(); res(q.result.find((x) => x.area === 'knee').id) } }
}))
for (const [hash, sel, name] of [['#health/parq', '[data-parq-result]', 'parq'], ['#health/parq/new', '[data-parq-form]', 'parq-form'], ['#health/injury', '[data-injury-row]', 'cedera'], [`#health/injury/${injId}`, '[data-pain-chart]', 'cedera-detail'], ['#health/injury/new', '[data-injury-editor]', 'cedera-form']]) {
  await page.goto(`${BASE}/${hash}`)
  await page.reload()
  await page.locator(sel).first().waitFor()
  await page.waitForTimeout(250)
  const c = await contrast()
  check(`Terang 360px ${name}: tanpa overflow & kontras ≥ 4,5:1 (${c.n} teks)`, (await page.evaluate(() => document.documentElement.scrollWidth <= 360)) && c.bad.length === 0, c.bad.slice(0, 4).join(' | '))
  await page.screenshot({ path: `${outDir}/terang-360-${name}.png`, fullPage: true })
}

// ---------- hapus semua
await go('#settings', '[data-settings-health]')
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.getByRole('button', { name: 'Hapus semua data lokal' }).click()
await page.locator('#confirm-clear').fill('HAPUS')
await page.getByRole('button', { name: 'Hapus semua', exact: true }).click()
await page.getByText('Semua data lokal dihapus').waitFor()
const left = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['parq', 'injuries'])
    const a = tx.objectStore('parq').count(), b = tx.objectStore('injuries').count()
    tx.oncomplete = () => { r.result.close(); res([a.result, b.result]) }
  }
}))
check('hapus semua data lokal → PAR-Q+ & cedera 0', left[0] === 0 && left[1] === 0)

check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
