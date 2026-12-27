/**
 * Uji end-to-end Phase 10F (atur Beranda: urutan drag & drop, ▲▼, sembunyikan, simpan, cadangan) — Pixel 7, jam dipatok 16 Des 2026.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`; fixture: python3 -I scripts/make-monthly-fixture.py
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/layout-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/layout'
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
const editOrder = () => page.locator('[data-layout-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-layout-row')))
const DEFAULT = ['tiles', 'calendar', 'family', 'challenge', 'volume', 'zones', 'weekly', 'month'] // Paket S: Kondisi lari masuk Volume lari · Paket H: tanpa Progres lari; Progres bulanan tersembunyi bawaan · 11E: + Keluarga · 14C: + Tantangan · 14R: Hari ini & Status lomba tetap di atas

// data sintetis: 6 bulan lari
await page.goto(`${BASE}/#runs/import`)
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/strava/monthly-6m.csv')])
await page.locator('[data-import-report]').waitFor()
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-card="calendar"]').waitFor()
const base = await homeOrder()
check('bawaan: urutan kartu Beranda sama seperti sebelumnya', base.join() === DEFAULT.filter((id) => base.includes(id)).join() && base[0] === 'tiles', base.join(','))
check('tombol "Atur Beranda" di bawah', (await page.locator('[data-home-layout-open]').count()) === 1)

// 1) masuk mode edit
await page.locator('[data-home-layout-open]').click()
await page.locator('[data-home-layout-editor]').waitFor()
check('mode edit: 8 kartu, urutan bawaan, #dashboard/layout', (await editOrder()).join() === DEFAULT.join() && page.url().endsWith('#dashboard/layout'))
check('judul "Atur Beranda" = satu-satunya h1', (await page.getByRole('heading', { level: 1 }).allInnerTexts()).join('|') === 'Atur Beranda')
check('belum ada perubahan → Simpan nonaktif', await page.locator('[data-layout-save]').isDisabled())

// 2) drag & drop: Kalender (ke-2) diseret ke paling atas
const drag = async (id, steps) => {
  const h = page.locator(`[data-layout-handle="${id}"]`)
  const b = await h.boundingBox()
  const rows = await page.locator('[data-layout-row]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top))
  const step = rows[1] - rows[0]
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  const target = b.y + b.height / 2 + steps * step
  for (let i = 1; i <= 8; i++) await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + ((target - (b.y + b.height / 2)) * i) / 8)
  await page.mouse.up()
}
await drag('calendar', -1)
check('drag: Kalender ke posisi 1', (await editOrder())[0] === 'calendar', (await editOrder()).join(','))
await page.waitForTimeout(150)
check('jari dilepas: tidak ada baris yang nyangkut dalam posisi diseret', (await page.locator('[data-layout-row][data-dragging]').count()) === 0 && (await page.locator('[data-layout-row="calendar"]').evaluate((e) => e.style.transform || 'none')) === 'none')
await drag('tiles', 3)
check('drag: Prediksi waktu lomba turun 3 posisi (2 → 5)', (await editOrder()).indexOf('tiles') === 4, (await editOrder()).join(','))

// 3) tombol ▲▼
await page.locator('[data-layout-up="month"]').click()
check('▲: Bulan ini naik satu', (await editOrder()).indexOf('month') === 6, (await editOrder()).join(','))
check('▲ kartu teratas nonaktif', await page.locator('[data-layout-up="calendar"]').isDisabled())

// 4) sembunyikan
await page.locator('[data-layout-eye="weekly"]').click()
check('mata: Minggu lalu disembunyikan (dicoret)', (await page.locator('[data-layout-row="weekly"][data-hidden="1"]').count()) === 1 && (await page.locator('[data-layout-eye="weekly"]').getAttribute('aria-pressed')) === 'true')
await page.screenshot({ path: `${outDir}/atur-beranda.png` })
const want = await editOrder()

// 5) batal → tidak tersimpan
await page.locator('[data-layout-cancel]').click()
await page.locator('[data-home-card="calendar"]').waitFor()
check('Batal: Beranda tetap urutan lama', (await homeOrder()).join() === base.join())

// 6) ulangi lalu simpan
await page.locator('[data-home-layout-open]').click()
await page.locator('[data-home-layout-editor]').waitFor()
await drag('calendar', -1)
await drag('tiles', 3)
await page.locator('[data-layout-up="month"]').click()
await page.locator('[data-layout-eye="weekly"]').click()
check('urutan sama seperti percobaan pertama', (await editOrder()).join() === want.join(), (await editOrder()).join(','))
await page.locator('[data-layout-save]').click()
await page.locator('[data-home-card="calendar"]').waitFor()
const saved = await homeOrder()
const visibleWant = want.filter((id) => id !== 'weekly' && saved.includes(id))
check('Simpan: Beranda mengikuti urutan baru, Minggu lalu tersembunyi', saved.join() === visibleWant.join() && saved[0] === 'calendar' && !saved.includes('weekly'), saved.join(','))
check('tombol Atur menyebut 2 disembunyikan (Minggu lalu + Progres bulanan bawaan 11D)', /2 disembunyikan/.test(await page.locator('[data-home-edit-open]').innerText()))
check('kartu kalender di posisi teratas layar Beranda', await page.evaluate(() => { const c = document.querySelector('[data-home-card="calendar"]'); const t = document.querySelector('[data-home-card]'); return c === t }))
await page.screenshot({ path: `${outDir}/beranda-urutan-baru.png` })

// 7) muat ulang → tetap
await page.reload()
await page.locator('[data-home-card="calendar"]').waitFor()
check('muat ulang: urutan tetap (tersimpan di perangkat)', (await homeOrder()).join() === saved.join())

// 8) cadangan memuat tata letak
await page.goto(`${BASE}/#settings`)
const dl = page.waitForEvent('download')
await page.getByRole('button', { name: 'Export JSON' }).click()
const file = `${outDir}/backup.json`
await (await dl).saveAs(file)
const json = JSON.parse(readFileSync(file, 'utf8'))
check('file cadangan berisi tata letak Beranda', json.data.homeLayout?.order?.join() === want.join() && [...json.data.homeLayout.hidden].sort().join() === 'month,weekly', JSON.stringify(json.data.homeLayout))

// 9) kembalikan ke bawaan
await page.goto(`${BASE}/#dashboard/layout`)
await page.locator('[data-home-layout-editor]').waitFor()
// sentuhan jari asli (touch event, bukan mouse): seret "Bulan ini" naik 2 baris
{
  const cdp = await context.newCDPSession(page)
  await page.locator('[data-layout-handle="month"]').evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(300)
  const h = await page.locator('[data-layout-handle="month"]').boundingBox()
  const rows = await page.locator('[data-layout-row]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top))
  const step = rows[1] - rows[0]
  const before = await editOrder()
  const y0s = await page.evaluate(() => scrollY)
  const x = h.x + h.width / 2, y0 = h.y + h.height / 2
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] })
  for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 - (step * 2 * i) / 10 }] }); await page.waitForTimeout(16) }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(200)
  const after = await editOrder()
  check('sentuhan jari: seret pegangan memindah kartu 2 baris, halaman tidak ikut scroll', after.indexOf('month') === before.indexOf('month') - 2 && (await page.evaluate(() => scrollY)) === y0s && (await page.locator('[data-dragging]').count()) === 0, `${before.indexOf('month') + 1} → ${after.indexOf('month') + 1}`)
}
await page.locator('[data-layout-reset]').click()
check('Kembalikan ke bawaan: urutan bawaan, hanya Progres bulanan yang tersembunyi (11D)', (await editOrder()).join() === DEFAULT.join() && (await page.locator('[data-layout-row][data-hidden]').evaluateAll((els) => els.map((e) => e.getAttribute('data-layout-row')))).join() === 'month', (await editOrder()).join(',') + ' | ' + (await page.locator('[data-layout-row][data-hidden]').evaluateAll((els) => els.map((e) => e.getAttribute('data-layout-row')))).join(','))
await page.locator('[data-layout-save]').click()
await page.locator('[data-home-card="calendar"]').waitFor()
check('tersimpan: Beranda kembali ke urutan bawaan', (await homeOrder()).join() === base.join(), (await homeOrder()).join(',') + ' vs ' + base.join(','))

// 10) pulihkan dari cadangan setelah hapus semua → tata letak kembali
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.getByRole('button', { name: 'Hapus semua data lokal' }).click()
await page.locator('#confirm-clear').fill('HAPUS')
await page.getByRole('button', { name: 'Hapus semua', exact: true }).click()
await page.getByText('Semua data lokal dihapus').waitFor()
await page.getByTestId('import-input').setInputFiles(file)
await page.locator('[data-import-report]').waitFor()
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-card="calendar"]').waitFor()
check('pulihkan cadangan: tata letak ikut kembali', (await homeOrder())[0] === 'calendar' && !(await homeOrder()).includes('weekly'), (await homeOrder()).join(','))

// 11) 360 px + Terang
await page.setViewportSize({ width: 360, height: 780 })
await page.evaluate(() => localStorage.setItem('rt40-theme', 'light'))
await page.goto(`${BASE}/#dashboard/layout`)
await page.reload()
await page.locator('[data-home-layout-editor]').waitFor()
await page.waitForTimeout(300)
check('360px mode edit: tanpa overflow horizontal', await page.evaluate(() => document.documentElement.scrollWidth <= 360))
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
check(`Terang mode edit: kontras teks ≥ 4,5:1 (${c.n} teks)`, c.bad.length === 0, c.bad.slice(0, 4).join(' | '))
await page.screenshot({ path: `${outDir}/atur-beranda-terang-360.png` })

check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
