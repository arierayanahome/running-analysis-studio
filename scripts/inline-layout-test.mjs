/**
 * Uji end-to-end Phase 10G (atur Beranda langsung di kartu: pegangan ⠿, ▲▼, mata, gulir otomatis) — Pixel 7.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`; fixture: python3 -I scripts/make-monthly-fixture.py
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/inline-layout-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/inline-layout'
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
await page.clock.setFixedTime(new Date('2026-12-16T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))


const homeOrder = () => page.locator('[data-home-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-home-card')))
const editOrder = () => page.locator('[data-edit-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-edit-card')))
const DEFAULT = ['tiles', 'calendar', 'family', 'challenge', 'volume', 'zones', 'weekly', 'month'] // Paket S: Kondisi lari masuk Volume lari · Paket H: tanpa Progres lari; Progres bulanan tersembunyi bawaan · 11E: + Keluarga · 14C: + Tantangan · 14R: Hari ini & Status lomba tetap di atas (tidak diatur)

await page.goto(`${BASE}/#runs/import`)
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/strava/monthly-6m.csv')])
await page.locator('[data-import-report]').waitFor()
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-card="calendar"]').waitFor()
check('Beranda: tombol "Atur Beranda" + "Daftar"', (await page.locator('[data-home-edit-open]').count()) === 1 && (await page.locator('[data-home-layout-open]').count()) === 1)

// 1) masuk mode atur langsung
await page.locator('[data-home-edit-open]').click()
await page.locator('[data-home-inline-editor]').waitFor()
await page.waitForTimeout(300)
check('mode atur: #dashboard/edit, 8 kartu urutan bawaan', page.url().endsWith('#dashboard/edit') && (await editOrder()).join() === DEFAULT.join(), (await editOrder()).join(','))
check('tiap kartu punya pegangan ⠿, ▲▼, mata', (await page.locator('[data-edit-handle]').count()) === 8 && (await page.locator('[data-edit-up]').count()) === 8 && (await page.locator('[data-edit-eye]').count()) === 8)
check('isi kartu tampil sebagai pratinjau (tak bisa diketuk, maks 200 px)', await page.locator('[data-edit-preview]').first().evaluate((e) => e.inert && e.getBoundingClientRect().height <= 201))
// 14R: di data uji ini semua kartu yang bisa diatur punya isi (dulu hanya "Lomba berikutnya" yang kosong); penomoran kartu kosong dites unit (shownNumbers)
check('satu h1 saja', (await page.locator('h1').count()) === 1)
check('Simpan nonaktif sebelum ada perubahan', await page.locator('[data-edit-save]').isDisabled())

// 2) drag mouse: Bulan ini (terakhir) ke atas Kalender — melewati kartu tinggi & gulir otomatis
const dragTo = async (id, targetId, where = 'above', touch = false) => {
  await page.locator(`[data-edit-handle="${id}"]`).scrollIntoViewIfNeeded()
  const b = await page.locator(`[data-edit-handle="${id}"]`).boundingBox()
  const x = b.x + b.width / 2, y0 = b.y + b.height / 2
  if (!touch) {
    await page.mouse.move(x, y0)
    await page.mouse.down()
  }
  let y = y0
  for (let n = 0; n < 400; n++) {
    const order = await editOrder()
    const i = order.indexOf(id), t = order.indexOf(targetId)
    if (where === 'above' ? i === t - 1 || (i < t && i === t - 1) || i < t : i > t) break
    y += where === 'above' ? -12 : 12
    const vh = page.viewportSize().height
    // 10J: header membesar di dekat puncak halaman — jari/mouse tidak masuk ke area header
    const hb = await page.evaluate(() => document.querySelector('[data-app-header]').getBoundingClientRect().bottom)
    y = Math.max(90, hb + 10, Math.min(vh - 10, y))
    if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] })
    else await page.mouse.move(x, y)
    await page.waitForTimeout(16)
  }
  if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  else await page.mouse.up()
  await page.waitForTimeout(150)
}
await dragTo('month', 'calendar', 'above')
let o = await editOrder()
check('seret mouse: Bulan ini dipindah ke atas Kalender', o.indexOf('month') === o.indexOf('calendar') - 1, o.join(','))
check('setelah dilepas: tidak ada kartu nyangkut', (await page.locator('[data-edit-card][data-dragging]').count()) === 0 && (await page.locator('[data-edit-card="month"]').evaluate((e) => e.style.transform || 'none')) === 'none')

// 3) ▲▼ & mata
await page.locator('[data-edit-down="tiles"]').click()
o = await editOrder()
check('▼: Prediksi waktu lomba turun satu', o.indexOf('tiles') === 1, o.join(','))
await page.locator('[data-edit-eye="weekly"]').click()
check('mata: Minggu lalu disembunyikan (dicoret, isi diganti keterangan)', /Disembunyikan dari Beranda/.test(await page.locator('[data-edit-card="weekly"]').innerText()) && (await page.locator('[data-edit-card="weekly"] [data-edit-preview]').count()) === 0)
await page.locator('[data-edit-card="month"]').scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/atur-langsung.png` })

// 4) Batal tidak menyimpan
await page.locator('[data-edit-cancel]').click()
await page.locator('[data-home-card="calendar"]').waitFor()
check('Batal: urutan Beranda tetap', (await homeOrder())[0] === 'tiles' && (await homeOrder()).at(-1) === 'weekly')

// 5) seret dengan jari (CDP touch) lalu simpan
await page.goto(`${BASE}/#dashboard/edit`)
await page.locator('[data-home-inline-editor]').waitFor()
await page.waitForTimeout(300)
var cdp = await context.newCDPSession(page)
await page.locator('[data-edit-handle="month"]').scrollIntoViewIfNeeded()
const hb = await page.locator('[data-edit-handle="month"]').boundingBox()
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 }] })
await dragTo('month', 'tiles', 'above', true)
o = await editOrder()
check('seret jari: Bulan ini ke paling atas (gulir otomatis)', o[0] === 'month', o.join(','))
check('setelah jari dilepas: tidak ada kartu nyangkut', (await page.locator('[data-edit-card][data-dragging]').count()) === 0)
await page.locator('[data-edit-eye="weekly"]').click()
// 11D: Progres bulanan tersembunyi bawaan → tampilkan lagi lewat mata
await page.locator('[data-edit-eye="month"]').click()
await page.locator('[data-edit-save]').click()
await page.locator('[data-home-card]').first().waitFor()
const saved = await homeOrder()
check('Simpan: Beranda mengikuti urutan baru, kartu disembunyikan hilang', saved[0] === 'month' && !saved.includes('weekly'), saved.join(','))
await page.reload()
await page.locator('[data-home-card]').first().waitFor()
check('muat ulang: urutan tetap', (await homeOrder())[0] === 'month')
check('tombol Atur menyebut disembunyikan', /disembunyikan/.test(await page.locator('[data-home-edit-open]').innerText()))
await page.screenshot({ path: `${outDir}/beranda-setelah-atur.png` })

// 5b) nomor di daftar = posisi kartu di Beranda (10H): kartu tersembunyi / tanpa isi tidak dinomori
const shownHome = await homeOrder()
await page.goto(`${BASE}/#dashboard/layout`)
await page.locator('[data-layout-row]').first().waitFor()
const numbered = await page.locator('[data-layout-row]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-layout-row'), e.querySelector('[data-layout-num]').textContent.trim()]))
const listShown = numbered.filter(([, n]) => n !== '–')
check('daftar: nomor 1..N sama persis dengan urutan kartu di Beranda', listShown.map(([id]) => id).join() === shownHome.join() && listShown.every(([, n], i) => n === `${i + 1}.`), numbered.map((x) => x.join(' ')).join(', ') + ' | home ' + shownHome.join(','))
check('daftar: tanpa Latihan hari ini & Lomba berikutnya (tetap di atas, Paket R)', (await page.locator('[data-layout-row="race"], [data-layout-row="today"]').count()) === 0)
check('nama di daftar = judul kartu (Progres bulanan, Prediksi waktu lomba)', /Progres bulanan/.test(await page.locator('[data-layout-row="month"]').innerText()) && /Prediksi waktu lomba/.test(await page.locator('[data-layout-row="tiles"]').innerText()))
await page.screenshot({ path: `${outDir}/daftar-nomor.png` })

// 6) tampilan daftar dari mode atur, kembali bawaan
await page.goto(`${BASE}/#dashboard/edit`)
await page.locator('[data-edit-list]').click()
await page.locator('[data-home-layout-editor]').waitFor()
check('tautan "Tampilan daftar" membuka #dashboard/layout', page.url().endsWith('#dashboard/layout'))
await page.goto(`${BASE}/#dashboard/edit`)
await page.locator('[data-edit-reset]').click()
o = await editOrder()
check('Kembalikan ke bawaan', o.join() === DEFAULT.join())

// 7) 360 px terang
await page.setViewportSize({ width: 360, height: 780 })
await page.evaluate(() => localStorage.setItem('rt40-theme', 'light'))
await page.reload()
await page.locator('[data-home-inline-editor]').waitFor()
await page.waitForTimeout(300)
check('360px mode atur: tanpa overflow horizontal', await page.evaluate(() => document.documentElement.scrollWidth <= 360))
const contrast = () => page.evaluate(() => {
  // warna apa pun (oklab/color-mix dari Tailwind) → rgba lewat canvas
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const rgba = (c) => {
    cv.clearRect(0, 0, 1, 1)
    cv.fillStyle = '#000'
    cv.fillStyle = c
    cv.fillRect(0, 0, 1, 1)
    const d = cv.getImageData(0, 0, 1, 1).data
    return `rgba(${d[0]},${d[1]},${d[2]},${d[3] / 255})`
  }
  const lum = (c) => {
    const m = c.match(/[\d.]+/g).map(Number)
    const [r, g, b] = m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
    return { L: 0.2126 * r + 0.7152 * g + 0.0722 * b, a: m[3] ?? 1 }
  }
  const mix = (fg, bg) => { const f = fg.match(/[\d.]+/g).map(Number); const b = bg.match(/[\d.]+/g).map(Number); const a = f[3] ?? 1; return `rgb(${[0, 1, 2].map((i) => f[i] * a + b[i] * (1 - a)).join(',')})` }
  const bgOf = (el) => {
    const layers = []
    for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); const a = c.match(/[\d.]+/g).map(Number)[3] ?? 1; if (a > 0) { layers.push(c); if (a >= 1) break } }
    let out = 'rgb(242,244,247)'
    for (const c of layers.reverse()) out = mix(c, out)
    return out
  }
  const bad = []
  let n = 0
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const t = walker.currentNode
    const el = t.parentElement
    if (!t.textContent.trim() || !el || el.closest('[data-locked="1"], [disabled], [aria-hidden="true"], svg, video, canvas')) continue
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || Number(cs.opacity) < 1) continue
    const bg = bgOf(el)
    const fg = mix(rgba(cs.color), bg)
    const a = lum(fg).L, b = lum(bg).L
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    n++
    const big = parseFloat(cs.fontSize) >= 18.66 || (parseFloat(cs.fontSize) >= 14 && Number(cs.fontWeight) >= 700)
    if (ratio < (big ? 3 : 4.5)) bad.push(`${t.textContent.trim().slice(0, 24)} ${ratio.toFixed(2)} (${cs.color} on ${bg})`)
  }
  return { n, bad }
})
const c = await contrast()
check(`Terang mode atur: kontras teks ≥ 4,5:1 (${c.n} teks)`, c.bad.length === 0, c.bad.slice(0, 4).join(' | '))
await page.screenshot({ path: `${outDir}/atur-langsung-terang-360.png` })

check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
