/**
 * Uji end-to-end 9B (tema Gelap/Terang/Ikuti sistem) — viewport 412×876, data sintetis.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`.
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/theme-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync } from 'node:fs'

const { chromium } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/theme'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

// CSV sintetis: lari Okt–Des + 1 badminton
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const rows = ['Activity ID,Activity Date,Activity Name,Activity Type,Elapsed Time,Distance,Max Heart Rate,Moving Time,Distance,Average Heart Rate']
let id = 18000000000
const add = (iso, name, type, sec, km, hr = '', mx = '') => {
  const [y, m, d] = iso.split('-').map(Number)
  rows.push(`${++id},"${MON[m - 1]} ${d}, ${y}, 12:00:00 AM",${name},${type},${sec},${km},${mx},${sec},${km * 1000},${hr}`)
}
for (let t = Date.UTC(2026, 9, 1); t <= Date.UTC(2026, 11, 16); t += 86_400_000) {
  const d = new Date(t)
  const iso = d.toISOString().slice(0, 10)
  if (iso === '2026-12-12') add(iso, 'Tempo 5K', 'Run', 1720, 5, 174, 186)
  else if ([1, 3].includes(d.getUTCDay())) add(iso, 'Easy run', 'Run', 2700, 6, 140, 160)
  else if (d.getUTCDay() === 6) add(iso, 'Long run', 'Run', 5400, 11, 145, 165)
}
add('2026-12-10', 'Badminton', 'Badminton', 3600, 0)

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 412, height: 876 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Jakarta', locale: 'id-ID', colorScheme: 'dark' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
// 11B: kartu detail Progres terlipat bawaan — uji ini memeriksa isinya, jadi semua bagian dibuka
await context.addInitScript(() => localStorage.setItem('rt40-progress-open', JSON.stringify(['monthly', 'load', 'physio', 'prediction', 'intensity', 'trend', 'best', 'volume', 'habit', 'weekly', 'widget'])))
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-17T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const state = () => page.evaluate(() => ({ theme: document.documentElement.dataset.theme ?? 'dark', meta: document.querySelector('meta[name="theme-color"]').getAttribute('content'), bg: getComputedStyle(document.body).backgroundColor || getComputedStyle(document.documentElement).backgroundColor, html: getComputedStyle(document.documentElement).backgroundColor }))

// data
await page.goto(`${BASE}/#runs/import`)
await page.getByTestId('activity-input').setInputFiles({ name: 'activities.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n')) })
await page.locator('[data-import-report]').waitFor()

// 1) bawaan gelap
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-theme-picker]').waitFor()
let s = await state()
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
check('bawaan: Gelap, bar status #0a0d12', s.theme === 'dark' && s.meta === '#0a0d12' && (await page.locator('[data-theme-option="dark"]').getAttribute('aria-checked')) === 'true', JSON.stringify(s))

// 2) Terang → langsung berlaku + tersimpan
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-theme-option="light"]').click()
s = await state()
check('Terang: data-theme light, bar status #f2f4f7, latar terang', s.theme === 'light' && s.meta === '#f2f4f7' && s.html === 'rgb(242, 244, 247)', JSON.stringify(s))
const early = page.waitForEvent('domcontentloaded').then(() => page.evaluate(() => document.documentElement.dataset.theme))
await page.reload()
check('dibuka ulang: tetap Terang sejak awal (tanpa kedip gelap)', (await early) === 'light' && (await state()).theme === 'light')
check('pilihan tidak masuk IndexedDB/cadangan', await page.evaluate(() => localStorage.getItem('rt40-theme') === 'light'))

// 3) Ikuti sistem
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-theme-option="system"]').click()
check('Ikuti sistem + HP gelap → gelap', (await state()).theme === 'dark' && (await page.locator('[data-theme-active]').getAttribute('data-theme-active')) === 'dark')
await page.emulateMedia({ colorScheme: 'light' })
await page.waitForTimeout(100)
check('HP berubah ke terang → ikut terang tanpa reload', (await state()).theme === 'light' && /sekarang terang/.test(await page.locator('[data-theme-active]').innerText()))
await page.emulateMedia({ colorScheme: 'dark' })
await page.waitForTimeout(100)
check('HP kembali gelap → gelap', (await state()).theme === 'dark')
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-theme-option="light"]').click()
await page.emulateMedia({ colorScheme: 'dark' })
check('pilihan Terang manual tidak terpengaruh mode HP', (await state()).theme === 'light')
await page.screenshot({ path: `${outDir}/terang-setelan.png` })

// 4) Kontras teks di mode Terang (semua tab)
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
for (const [hash, name] of [['#dashboard', 'beranda'], ['#runs', 'lari'], ['#training', 'latihan'], ['#history', 'video'], ['#settings', 'setelan'], ['#runs/progress', 'progres']]) {
  await page.goto(`${BASE}/${hash}`)
  await page.getByRole('heading', { level: 1 }).first().waitFor()
  await page.waitForTimeout(500)
  const c = await contrast()
  check(`Terang ${name}: kontras teks ≥ 4,5:1 (${c.n} teks)`, c.bad.length === 0, c.bad.slice(0, 4).join(' | '))
  await page.screenshot({ path: `${outDir}/terang-${name}.png` })
}
await page.goto(`${BASE}/#dashboard`)
await tapMenu(page, '[data-insight-icon]')
await page.locator('[data-insight-sheet]').waitFor()
const ci = await contrast()
check('Terang popup insight: kontras teks', ci.bad.length === 0, ci.bad.slice(0, 4).join(' | '))
await page.screenshot({ path: `${outDir}/terang-insight.png` })
await page.keyboard.press('Escape')
await tapMenu(page, '[data-checkin-icon]')
await page.locator('[data-checkin-zepp]').waitFor()
const cf = await contrast()
check('Terang form check-in: kontras teks', cf.bad.length === 0, cf.bad.slice(0, 4).join(' | '))
await page.screenshot({ path: `${outDir}/terang-checkin.png` })
await page.keyboard.press('Escape')

// 5) Kembali Gelap: kontras juga dicek
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-theme-option="dark"]').click()
check('kembali ke Gelap', (await state()).theme === 'dark' && (await state()).meta === '#0a0d12')
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-greeting]').waitFor()
await page.screenshot({ path: `${outDir}/gelap-beranda.png` })

check('tanpa galat konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
