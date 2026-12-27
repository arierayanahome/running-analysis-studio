/**
 * Uji end-to-end Phase 10A (Kesehatan › medical checkup tahunan) — Pixel 7.
 * Semua data SINTETIS (pasien fiktif, angka karangan) — bukan hasil checkup siapa pun.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/checkup-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync, readFileSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/checkup'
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

const field = (key, f) => page.locator(`[data-item="${key}"] [data-field="${f}"]`)
const openGroup = async (g) => {
  const d = page.locator(`details[data-group="${g}"]`)
  if (!(await d.evaluate((e) => e.open))) await d.locator('summary').click()
}
const fill = async (g, key, vals) => {
  await openGroup(g)
  for (const [f, v] of Object.entries(vals)) await field(key, f).fill(v)
}
const insightIds = async () => {
  await page.goto(`${BASE}/#dashboard`)
  await page.reload()
  await tapMenu(page, '[data-insight-icon]')
  await page.locator('[data-insight-sheet]').waitFor()
  const t = await page.locator('[data-insight-sheet]').innerText()
  await page.keyboard.press('Escape')
  return t
}

// 1) masuk dari quick action ➕
await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
check('app kosong: tanpa insight checkup (tanpa insight karangan)', await page.locator('[data-insight-icon]').count() === 0 || !/checkup/i.test(await insightIds()))
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['activities'], 'readwrite')
    tx.objectStore('activities').put({ id: 'ck-run-1', source: 'strava', dedupeKey: 'strava:ck1', name: 'Lari pagi', sport: 'run', sportRaw: 'Run', startTime: Date.parse('2026-12-10T06:00:00+07:00'), date: '2026-12-10', distanceKm: 5, movingSec: 1800, elapsedSec: 1830, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 1 })
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
check('sudah ada lari: insight "belum ada checkup" di popup', /checkup/i.test(await insightIds()))
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-readiness]').waitFor()
// 11A: Kesehatan tidak lagi di menu ➕ — dibuka dari Setelan
await page.goto(`${BASE}/#settings`)
await page.locator('[data-settings-health]').click()
await page.locator('[data-checkup-due]').waitFor()
check('Setelan → halaman Kesehatan', page.url().endsWith('#health'))
check('kosong: pengingat "none" + empty state', (await page.locator('[data-checkup-due="none"]').count()) === 1 && /Belum ada hasil checkup/.test(await page.locator('main').innerText()))
await page.screenshot({ path: `${outDir}/kesehatan-kosong.png` })

// 2) checkup pertama (baseline) — diketik manual
await page.locator('[data-checkup-add]').click()
await page.locator('[data-checkup-editor="new"]').waitFor()
await page.locator('[data-checkup-save]').click()
check('validasi: tanggal wajib', /[Tt]anggal/.test(await page.locator('[data-checkup-error]').innerText()))
await page.locator('[data-checkup-date]').fill('2027-01-05')
await page.locator('[data-checkup-save]').click()
check('validasi: tanggal di masa depan ditolak', /depan|hari ini/i.test(await page.locator('[data-checkup-error]').innerText()), await page.locator('[data-checkup-error]').innerText())
await page.locator('[data-checkup-date]').fill('2026-04-23')
await page.locator('[data-checkup-save]').click()
check('validasi: minimal satu hasil', /hasil|item/i.test(await page.locator('[data-checkup-error]').innerText()))
await page.locator('[data-checkup-place]').fill('Klinik Contoh Sehat')
check('satuan terisi dari katalog (Hb: g/dL)', (await field('hb', 'unit').inputValue()) === 'g/dL')
await fill('vital', 'bp-sys', { value: '128', lo: '90', hi: '120' })
await fill('anthro', 'height', { value: '170' })
await fill('anthro', 'weight', { value: '80,5' })
await page.locator('[data-calc-bmi]').click()
check('hitung IMT dari tinggi & berat: 27,85', (await field('bmi', 'value').inputValue()) === '27,85')
await fill('blood', 'hb', { value: '14,2', lo: '13', hi: '17' })
await fill('lipid', 'chol', { value: '230', hi: '200' })
await fill('lipid', 'ldl', { value: 'abc' })
await page.locator('[data-checkup-save]').click()
check('validasi: hasil non-angka ditolak', /LDL.*angka/.test(await page.locator('[data-checkup-error]').innerText()))
await fill('lipid', 'ldl', { value: '150', hi: '130' })
await fill('glucose', 'fpg', { value: '92', lo: '70', hi: '100' })
await fill('urine', 'u-color', { text: 'Kuning', reftext: 'Kuning' })
await fill('blood', 'plt', { value: '300', lo: '400', hi: '150' })
await page.locator('[data-checkup-save]').click()
check('validasi: rujukan bawah > atas ditolak', /rujukan/i.test(await page.locator('[data-checkup-error]').innerText()))
await fill('blood', 'plt', { lo: '150', hi: '400' })
// item tambahan
await openGroup('other')
await page.locator('[data-new-label]').fill('Vitamin D')
await page.getByLabel('Satuan item tambahan').fill('ng/mL')
await page.locator('[data-new-add]').click()
await fill('other', 'custom-vitamin-d', { value: '25', lo: '30', hi: '100' })
await page.locator('[data-checkup-notes]').fill('Kolesterol sedikit tinggi. Saran: kurangi gorengan, olahraga teratur.')
check('tombol simpan menghitung item terisi (11)', /11 item/.test(await page.locator('[data-checkup-save]').innerText()), await page.locator('[data-checkup-save]').innerText())
await page.screenshot({ path: `${outDir}/checkup-form.png`, fullPage: true })
await page.locator('[data-checkup-save]').click()
await page.locator('[data-checkup-row="2026-04-23"]').waitFor()
check('tersimpan → kembali ke ringkasan, ditandai BASELINE', /BASELINE/.test(await page.locator('[data-checkup-row="2026-04-23"]').innerText()))
check('pengingat: berikutnya ±4 bulan (perkiraan 23 Apr 2027)', (await page.locator('[data-checkup-due="ok"]').count()) === 1 && /23 April 2027/.test(await page.locator('[data-checkup-due]').innerText()), await page.locator('[data-checkup-due]').innerText())
// 10F: halaman utama = daftar ringkas (tanpa daftar item); detail per checkup di halaman sendiri
check('daftar: tanpa daftar item panjang di halaman utama', (await page.locator('[data-item-row]').count()) === 0 && (await page.locator('[data-checkup-filter]').count()) === 0)
check('daftar: ikon penanda kuning + jumlah 4 (di luar rujukan laporan)', (await page.locator('[data-checkup-row="2026-04-23"] [data-checkup-indicator="warn"]').count()) === 1 && /4 item di luar rujukan/.test(await page.locator('[data-checkup-row="2026-04-23"] [data-checkup-indicator]').getAttribute('aria-label')))
const dot = (k) => page.locator(`[data-checkup-row="2026-04-23"] [data-group-dot="${k}"]`).getAttribute('data-indicator')
check('daftar: titik kelompok — Lemak kuning, Darah hijau, Hati abu-abu (tanpa rujukan)', (await dot('lipid')) === 'warn' && (await dot('blood')) === 'ok' && (await dot('liver')) === 'none', `${await dot('lipid')}/${await dot('blood')}/${await dot('liver')}`)
const sum1 = await page.locator('[data-checkup-row="2026-04-23"] [data-checkup-summary]').innerText()
check('daftar: ringkasan menyebut item di atas & di bawah rujukan', /di atas rujukan/.test(sum1) && /Vitamin D di bawah rujukan/.test(sum1), sum1)
await page.screenshot({ path: `${outDir}/kesehatan-daftar.png` })
await page.locator('[data-checkup-row="2026-04-23"]').click()
await page.locator('[data-checkup-detail="2026-04-23"]').waitFor()
check('ketuk baris → halaman detail checkup', page.url().includes('#health/checkup/') && (await page.getByRole('heading', { level: 1 }).innerText()) === 'Hasil checkup')
const outside1 = async (k) => page.locator(`[data-item-row="${k}"] [data-ref-status]`).getAttribute('data-ref-status').catch(() => null)
check('badge rujukan: kolesterol tinggi, vit D rendah, sistolik tinggi', (await outside1('chol')) === 'high' && (await outside1('custom-vitamin-d')) === 'low' && (await outside1('bp-sys')) === 'high')
check('dalam rujukan / tanpa rujukan: tanpa badge', (await page.locator('[data-item-row="hb"] [data-ref-status]').count()) === 0 && (await page.locator('[data-item-row="weight"] [data-ref-status]').count()) === 0)
check('satu checkup: perubahan = baseline', (await page.locator('[data-item-row="chol"] [data-item-change]').innerText()).trim() === 'baseline')
check('catatan dokter tampil', /kurangi gorengan/.test(await page.locator('[data-doctor-notes]').innerText()))
check('tanpa skor kesehatan / diagnosis otomatis', !/skor kesehatan|health score|anda (sehat|sakit)|diagnosis:/i.test(await page.locator('main').innerText()))
await page.locator('[data-filter="outside"]').click()
const outKeys = await page.locator('[data-item-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-item-row')))
check('saringan "di luar rujukan" → 4 item (sistolik, kolesterol, LDL, vit D)', outKeys.length === 4, outKeys.join(','))
await page.locator('[data-filter="changed"]').click()
check('checkup pertama: saringan "berubah" → tanpa pembanding', /baseline/i.test(await page.locator('[data-checkup-detail]').innerText()))
await page.locator('[data-filter="all"]').click()
await page.screenshot({ path: `${outDir}/kesehatan-baseline.png`, fullPage: true })

// 3) pengingat ±30 hari sebelum ulang tahun checkup
await page.clock.setFixedTime(new Date('2027-04-01T07:00:00+07:00'))
const soon = await insightIds()
check('1 Apr 2027: insight "Checkup tahunan ±22 hari lagi"', /Checkup tahunan ±22 hari lagi/i.test(soon), soon.slice(0, 200))
await page.clock.setFixedTime(new Date('2027-05-10T07:00:00+07:00'))
check('10 Mei 2027 tanpa checkup baru: lewat jatuh tempo', /lewat|terlambat/i.test(await insightIds()))

// 4) checkup kedua — template satuan & rujukan dari checkup terakhir
await page.goto(`${BASE}/#health/checkup/new`)
await page.reload()
await page.locator('[data-checkup-editor="new"]').waitFor()
check('template: rujukan Hb 13–17 & tempat disalin, hasil kosong', (await field('hb', 'lo').inputValue()) === '13' && (await field('hb', 'hi').inputValue()) === '17' && (await field('hb', 'value').inputValue()) === '' && (await page.locator('[data-checkup-place]').inputValue()) === 'Klinik Contoh Sehat')
check('template: item tambahan Vitamin D ikut (rujukan 30–100)', (await field('custom-vitamin-d', 'lo').inputValue()) === '30' && (await field('custom-vitamin-d', 'unit').inputValue()) === 'ng/mL')
await page.locator('[data-checkup-date]').fill('2027-05-08')
await fill('vital', 'bp-sys', { value: '118' })
await fill('anthro', 'weight', { value: '76' })
await fill('blood', 'hb', { value: '14,2' })
await fill('lipid', 'chol', { value: '205' })
await fill('lipid', 'ldl', { value: '128' })
await fill('urine', 'u-color', { text: 'Kuning muda' })
await fill('other', 'custom-vitamin-d', { value: '34' })
await page.locator('[data-checkup-notes]').fill('Kolesterol membaik. Lanjutkan pola makan.')
await page.locator('[data-checkup-save]').click()
await page.locator('[data-checkup-row="2027-05-08"]').waitFor()
const listDates = await page.locator('[data-checkup-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-checkup-row')))
check('daftar: terbaru di atas', listDates.join() === '2027-05-08,2026-04-23', listDates.join())
const sum2 = await page.locator('[data-checkup-row="2027-05-08"] [data-checkup-summary]').innerText()
check('daftar: checkup kedua menyebut jumlah item berubah vs sebelumnya', /\d+ item berubah vs sebelumnya/.test(sum2), sum2)
check('dua checkup: baseline tetap yang pertama', /BASELINE/.test(await page.locator('[data-checkup-row="2026-04-23"]').innerText()) && !/BASELINE/.test(await page.locator('[data-checkup-row="2027-05-08"]').innerText()))
await page.locator('[data-checkup-row="2027-05-08"]').click()
await page.locator('[data-checkup-detail="2027-05-08"]').waitFor()
const change = async (k) => (await page.locator(`[data-item-row="${k}"] [data-item-change]`).innerText()).trim()
check('kolesterol: −25 vs 23 Apr', /−25 vs 23 Apr/.test(await change('chol')), await change('chol'))
check('berat: −4,5 vs 23 Apr', /−4,5/.test(await change('weight')), await change('weight'))
check('Hb sama → "0" / sama', /0 vs|sama/.test(await change('hb')), await change('hb'))
check('teks berubah: warna urin "sebelumnya Kuning"', /sebelumnya Kuning/.test(await change('u-color')))
check('detail per checkup: glukosa (tidak diperiksa lagi) tidak tampil di checkup kedua', (await page.locator('[data-item-row="fpg"]').count()) === 0)
check('vit D kini dalam rujukan, kolesterol masih di atas', (await outside1('custom-vitamin-d')) === null && (await outside1('chol')) === 'high')
check('catatan dokter = checkup ini', /membaik/.test(await page.locator('[data-doctor-notes]').innerText()))
await page.locator('[data-filter="changed"]').click()
const changedKeys = await page.locator('[data-item-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-item-row')))
check('saringan "berubah": tanpa Hb, dengan kolesterol & warna urin', !changedKeys.includes('hb') && changedKeys.includes('chol') && changedKeys.includes('u-color'), changedKeys.join(','))
await page.locator('[data-filter="all"]').click()
await page.locator('[data-item-row="chol"]').click()
await page.locator('[data-item-sheet]').waitFor()
check('detail item: grafik tren 2 titik + pita rujukan', (await page.locator('[data-item-sheet] [data-sparkline] circle').count()) === 2 && (await page.locator('[data-item-sheet] [data-item-point]').count()) === 2)
await page.screenshot({ path: `${outDir}/kesehatan-item-sheet.png` })
await page.keyboard.press('Escape')
await page.goto(`${BASE}/#health`)
await page.locator('[data-checkup-due]').waitFor()
check('pengingat: berikutnya 2028', /2028/.test(await page.locator('[data-checkup-due]').innerText()))
await page.locator('[data-checkup-row="2026-04-23"]').click()
await page.locator('[data-checkup-detail="2026-04-23"]').waitFor()
check('detail checkup pertama: glukosa 92 & catatan dokter lama', (await page.locator('[data-item-row="fpg"] [data-item-latest]').innerText()).includes('92') && /gorengan/.test(await page.locator('[data-doctor-notes]').innerText()))
check('Beranda: insight checkup hilang setelah checkup baru', !/Checkup tahunan|belum ada hasil checkup/i.test(await insightIds()))

// 5) ubah checkup
await page.goto(`${BASE}/#health`)
await page.locator('[data-checkup-row="2026-04-23"]').click()
await page.locator('[data-checkup-edit]').click()
await page.locator('[data-checkup-editor="edit"]').waitFor()
check('edit: hasil lama termuat', (await field('chol', 'value').inputValue()) === '230' && (await field('custom-vitamin-d', 'value').inputValue()) === '25')
await page.locator('[data-checkup-place]').fill('Klinik Contoh Sehat (paket A)')
await page.locator('[data-checkup-save]').click()
await page.locator('[data-checkup-detail="2026-04-23"]').waitFor()
check('edit tersimpan → kembali ke detail checkup itu', /paket A/.test(await page.locator('[data-checkup-detail]').innerText()))

// 6) cadangan memuat checkup + peringatan data kesehatan
await page.goto(`${BASE}/#settings`)
await page.locator('[data-settings-health]').waitFor()
check('Setelan: tautan Kesehatan', (await page.locator('[data-settings-health]').getAttribute('href')).endsWith('#health'))
const dl = page.waitForEvent('download')
await page.getByRole('button', { name: 'Export JSON' }).click()
const file = `${outDir}/backup.json`
await (await dl).saveAs(file)
const backup = JSON.parse(readFileSync(file, 'utf8'))
await page.getByText(/medical checkup \(data kesehatan/).waitFor({ timeout: 5000 }).catch(() => {})
check('pesan export: peringatan data kesehatan', /2 medical checkup \(data kesehatan/.test(await page.locator('body').innerText()), (await page.locator('body').innerText()).match(/Cadangan[^\n]*/)?.[0])
check('file cadangan: 2 checkup', backup.counts.checkups === 2 && backup.data.checkups.length === 2)

// 7) hapus satu checkup lalu pulihkan
await page.goto(`${BASE}/#health`)
await page.locator('[data-checkup-row="2027-05-08"]').click()
await page.locator('[data-checkup-edit]').click()
await page.locator('[data-checkup-delete]').click()
await page.locator('[data-checkup-delete-yes]').click()
await page.locator('[data-checkup-row="2026-04-23"]').waitFor()
await page.locator('[data-checkup-row="2027-05-08"]').waitFor({ state: 'detached' })
const rowsLeft = await page.locator('[data-checkup-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-checkup-row')))
check('hapus checkup (dengan konfirmasi)', rowsLeft.length === 1, rowsLeft.join(',') + ' ' + page.url())
await page.goto(`${BASE}/#settings`)
await page.getByTestId('import-input').setInputFiles(file)
await page.locator('[data-import-report]').waitFor()
check('pulihkan: 1 checkup ditambahkan, 1 sudah ada', (await page.locator('[data-import-report] [data-row="checkups"] td').nth(1).innerText()).trim() === '1')
await page.goto(`${BASE}/#health`)
await page.locator('[data-checkup-row="2027-05-08"]').waitFor()
check('setelah pulih: 2 checkup lagi', (await page.locator('[data-checkup-row]').count()) === 2)

// 8) terang + 360px + kontras
await page.evaluate(() => localStorage.setItem('rt40-theme', 'light'))
await page.setViewportSize({ width: 360, height: 780 })
await page.reload()
await page.locator('[data-checkup-row]').first().waitFor()
await page.waitForTimeout(300)
check('360px: tanpa overflow horizontal (ringkasan)', await page.evaluate(() => document.documentElement.scrollWidth <= 360))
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
let c = await contrast()
check(`Terang ringkasan: kontras teks ≥ 4,5:1 (${c.n} teks)`, c.bad.length === 0, c.bad.slice(0, 4).join(' | '))
await page.screenshot({ path: `${outDir}/kesehatan-terang-360.png`, fullPage: true })
await page.locator('[data-checkup-row="2027-05-08"]').click()
await page.locator('[data-checkup-detail]').waitFor()
await page.waitForTimeout(300)
check('360px: tanpa overflow horizontal (detail)', await page.evaluate(() => document.documentElement.scrollWidth <= 360))
c = await contrast()
check(`Terang detail: kontras teks ≥ 4,5:1 (${c.n} teks)`, c.bad.length === 0, c.bad.slice(0, 4).join(' | '))
await page.locator('[data-checkup-edit]').click()
await page.locator('[data-checkup-editor="edit"]').waitFor()
await openGroup('blood')
await openGroup('other')
check('360px: tanpa overflow horizontal (form)', await page.evaluate(() => document.documentElement.scrollWidth <= 360))
c = await contrast()
check(`Terang form: kontras teks ≥ 4,5:1 (${c.n} teks)`, c.bad.length === 0, c.bad.slice(0, 4).join(' | '))
await page.screenshot({ path: `${outDir}/checkup-form-terang-360.png` })

// 9) hapus semua data → checkup ikut terhapus
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.getByRole('button', { name: 'Hapus semua data lokal' }).click()
await page.locator('#confirm-clear').fill('HAPUS')
await page.getByRole('button', { name: 'Hapus semua', exact: true }).click()
await page.getByText('Semua data lokal dihapus').waitFor()
const left = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => { const q = r.result.transaction('checkups').objectStore('checkups').count(); q.onsuccess = () => { r.result.close(); res(q.result) } }
}))
check('hapus semua data lokal → checkup 0', left === 0)

check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
