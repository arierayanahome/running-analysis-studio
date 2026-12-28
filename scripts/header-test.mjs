/**
 * Uji end-to-end Phase 10D/10E (header global menempel di semua menu, scroll pas di batas kartu, nomor versi) — Pixel 7, jam dipatok 16 Des 2026.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`; fixture: python3 -I scripts/make-monthly-fixture.py
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/header-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/header'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const VERSION = JSON.parse(readFileSync('package.json', 'utf8')).version

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-16T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

const MENUS = [['#dashboard', 'Beranda'], ['#runs', 'Lari'], ['#training', 'Latihan'], ['#history', 'Video'], ['#settings', 'Setelan'], ['#health', 'Kesehatan'], ['#runs/progress', 'Progres']]
const snap = () => page.evaluate(() => ({
  // Paket F: tanggal sr-only di dalam sapaan Beranda tidak ikut dibandingkan
  greet: (() => { const g = document.querySelector('[data-home-greeting]')?.cloneNode(true); g?.querySelector('[data-header-date]')?.remove(); return g?.textContent.trim() })(),
  days: document.querySelector('[data-total-days]')?.textContent.trim() ?? null,
  km: document.querySelector('[data-total-km]')?.textContent.trim() ?? null,
  insights: document.querySelector('[data-insight-icon]')?.getAttribute('data-insight-icon'),
  ready: document.querySelector('[data-readiness-icon]')?.getAttribute('data-readiness-icon'),
}))

// 1) App kosong: header tetap ada di semua menu, total "—"
await page.goto(`${BASE}/`)
await page.locator('[data-app-header] [data-home-greeting]').waitFor()
check('kosong: header + total "—" (tanpa angka karangan)', /Total lari: —/.test(await page.locator('[data-home-totals]').innerText()) && (await snap()).insights === '0')

// 2) Data: impor CSV sintetis 6 bulan + nama
await page.goto(`${BASE}/#runs/import`)
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/strava/monthly-6m.csv')])
await page.locator('[data-import-report]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['settings'], 'readwrite')
    tx.objectStore('settings').put({ id: 'profileName', key: 'profileName', value: 'Budi' })
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.goto(`${BASE}/#dashboard`)
await page.reload()
await page.locator('[data-total-days]').waitFor()
const base = await snap()
check('Beranda: sapaan + total lari', /Budi/.test(base.greet) && Number(base.days) > 0 && !!base.km, JSON.stringify(base))
check('Beranda: sapaan = heading level 1', (await page.locator('h1[data-home-greeting]').count()) === 1)

// 3) Semua menu: 11A header tipis (satu baris) dengan sapaan & ikon yang sama; sapaan bukan h1 (judul halaman yang h1)
for (const [hash, name] of MENUS.slice(1)) {
  await page.goto(`${BASE}/${hash}`)
  await page.locator('[data-app-header] [data-header-thin]').waitFor()
  await page.getByRole('heading', { level: 1 }).first().waitFor()
  const s = await snap()
  const h1s = await page.getByRole('heading', { level: 1 }).allInnerTexts()
  const hh = await page.locator('[data-app-header]').evaluate((e) => e.getBoundingClientRect().height - (parseFloat(getComputedStyle(e).paddingTop) || 0))
  check(`${name}: header tipis ≤ 64 px, sapaan/insight/kesiapan sama, tanpa total`, hh <= 64 && s.greet === base.greet && s.insights === base.insights && s.ready === base.ready && s.days === null, `${Math.round(hh)} px ${JSON.stringify(s)}`)
  check(`${name}: satu h1 = judul halaman, sapaan bukan h1`, h1s.length === 1 && !/Budi/.test(h1s[0]) && (await page.locator('p[data-home-greeting]').count()) === 1, h1s.join(' | '))
}
check('judul kecil: tanpa label "Road To 40" di Lari/Latihan', await (async () => {
  for (const h of ['#runs', '#training']) {
    await page.goto(`${BASE}/${h}`)
    await page.getByRole('heading', { level: 1 }).first().waitFor()
    if (/road to 40/i.test(await page.locator('main').innerText())) return false
    if (parseFloat(await page.getByRole('heading', { level: 1 }).first().evaluate((e) => getComputedStyle(e).fontSize)) > 18.5) return false
  }
  return true
})())

// 4) Menempel saat scroll: Beranda besar → mengecil; Lari tipis sejak awal & tetap menempel
// 11B: Ringkasan Lari kini pendek — uji scroll memakai Riwayat lari yang panjang
for (const [hash, name] of [['#runs/history', 'Lari'], ['#dashboard', 'Beranda']]) {
  await page.goto(`${BASE}/${hash}`)
  await page.locator('[data-app-header] [data-home-greeting]').waitFor()
  await page.waitForTimeout(300)
  await page.evaluate(() => window.scrollTo(0, 900))
  await page.waitForTimeout(300)
  const r = await page.locator('[data-app-header]').evaluate((e) => ({ top: e.getBoundingClientRect().top, h: e.getBoundingClientRect().height, collapse: Number(e.dataset.collapse), y: window.scrollY, pos: getComputedStyle(e).position, blur: getComputedStyle(e).backdropFilter }))
  if (name === 'Beranda') {
    // 10J: header besar (14E: ≥ 90 px) yang menempel dengan top negatif — sisa terlihat = baris ringkas ±60 px
    check(`${name}: header menempel di atas saat scroll (mengecil jadi baris ringkas)`, r.y > 300 && r.pos === 'sticky' && r.collapse > 0 && Math.abs(r.top + r.collapse) < 1, JSON.stringify(r))
    check(`${name}: latar semi-transparan + blur, besar ≥ 90 px, ringkas 56–72 px (10J/14E)`, /blur/.test(r.blur) && r.h >= 90 && r.top + r.h >= 56 && r.top + r.h <= 72, `${r.blur} · ${Math.round(r.h)} → ${Math.round(r.top + r.h)} px`)
  } else {
    check(`${name}: header tipis menempel di atas saat scroll (11A)`, r.y > 300 && r.pos === 'sticky' && r.collapse <= 1 && Math.abs(r.top + r.collapse) < 1 && /blur/.test(r.blur) && r.h >= 56 && r.h <= 72, JSON.stringify(r))
    await page.screenshot({ path: `${outDir}/lari-scroll.png` })
  }
}

// 4b) 10E: scroll berhenti pas di batas kartu (atas kartu tepat di bawah header)
for (const [hash, name] of [['#dashboard', 'Beranda'], ['#runs/history', 'Lari'], ['#training/strength', 'Latihan']] /* 11C: Jadwal kosong kini pendek (hanya tombol Buat program) */) {
  await page.goto(`${BASE}/${hash}`)
  await page.locator('[data-app-header] [data-home-greeting]').waitFor()
  await page.waitForTimeout(400)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.mouse.move(200, 400)
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 130); await page.waitForTimeout(40) }
  await page.waitForTimeout(900)
  const r = await page.evaluate(() => {
    const hb = document.querySelector('[data-app-header]').getBoundingClientRect().bottom
    const gaps = [...document.querySelectorAll('main .snap-start')].map((e) => e.getBoundingClientRect().top - hb)
    // useCardSnap tidak memaskan kartu di ujung bawah halaman (10E: ujung halaman bebas)
    const maxY = document.documentElement.scrollHeight - innerHeight
    return { y: scrollY, end: scrollY >= maxY - 2, maxY, snapped: gaps.some((g) => Math.abs(g - 8) <= 2), near: gaps.filter((g) => Math.abs(g - 8) > 2 && Math.abs(g - 8) <= 96).length, pad: getComputedStyle(document.documentElement).scrollPaddingTop }
  })
  // 10J: Beranda kini punya header besar, jadi posisi setelah 4 putaran roda bisa jatuh di tengah kartu panjang (dibiarkan bebas)
  // aturan: ada atas kartu dalam ±96 px → dipaskan 8 px di bawah header; tidak ada → di tengah kartu panjang, dibiarkan bebas
  // halaman pendek (Latihan › Strength) mentok di ujung bawah → bebas juga; dulu lulus hanya bila kebetulan kartu jatuh 8 ± 2 px (tergantung font)
  check(`${name}: setelah scroll, atas kartu mendarat 8 px di bawah header (atau bebas di tengah kartu panjang / ujung halaman)`, r.y > 100 && (r.snapped || r.near === 0 || r.end), JSON.stringify(r)) // 11B: Riwayat lari = satu kartu panjang, boleh bebas
  if (name === 'Beranda') await page.screenshot({ path: `${outDir}/beranda-snap.png` })
}
// snap pasti teruji (tidak tergantung font/tinggi halaman): atas kartu dibuat berhenti 40 px dari posisi ideal → harus ditarik ke 8 px
{
  await page.goto(`${BASE}/#dashboard`)
  await page.locator('[data-app-header] [data-home-greeting]').waitFor()
  await page.waitForTimeout(400)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.mouse.move(200, 400)
  await page.mouse.wheel(0, 400)
  await page.waitForTimeout(900)
  const plan = await page.evaluate(() => {
    const target = document.querySelector('[data-app-header]').getBoundingClientRect().bottom + 8
    const maxY = document.documentElement.scrollHeight - innerHeight
    // kartu yang atasnya bisa dibawa ke target tanpa mentok di ujung halaman
    const tops = [...document.querySelectorAll('main .snap-start')].map((e) => e.getBoundingClientRect().top - target).filter((d) => d > 150 && scrollY + d < maxY - 100)
    return tops.length ? { delta: Math.round(tops[0] - 40), y: scrollY } : null
  })
  let r = null
  if (plan) {
    await page.mouse.wheel(0, plan.delta)
    await page.waitForTimeout(900)
    r = await page.evaluate(() => {
      const hb = document.querySelector('[data-app-header]').getBoundingClientRect().bottom
      const gaps = [...document.querySelectorAll('main .snap-start')].map((e) => Math.round(e.getBoundingClientRect().top - hb))
      return { y: scrollY, gaps: gaps.filter((g) => g > -50 && g < 150) }
    })
  }
  check('Beranda: atas kartu 40 px dari posisi ideal → dipaskan 8 px di bawah header (10E)', !!r && r.gaps.some((g) => Math.abs(g - 8) <= 2), JSON.stringify({ plan, r }))
}
// kartu panjang tetap bisa di-scroll sampai bawah halaman
await page.goto(`${BASE}/#runs`)
await page.locator('[data-app-header] [data-home-greeting]').waitFor()
await page.waitForTimeout(800) // isi halaman selesai dimuat dulu (konten yang tumbuh memicu snap ulang)
await page.mouse.move(200, 400)
for (let i = 0; i < 25; i++) { await page.mouse.wheel(0, 250); await page.waitForTimeout(30) }
await page.waitForTimeout(800)
const bottom = await page.evaluate(() => ({ y: Math.round(scrollY), max: document.documentElement.scrollHeight - innerHeight }))
check('scroll jari/roda sampai paling bawah tetap bisa (paskan kartu tidak mengunci)', Math.abs(bottom.y - bottom.max) <= 3, JSON.stringify(bottom))

// 5) Popup insight & kesiapan dari menu lain
await page.goto(`${BASE}/#training`)
await tapMenu(page, '[data-insight-icon]')
await page.locator('[data-insight-sheet]').waitFor()
check('Latihan: popup insight terbuka (perlu perhatian = angka badge)', (await page.locator('[data-insight-sheet] [data-insight][data-tone="warn"]:not([data-reminder])').count()) === Number(base.insights), `${await page.locator('[data-insight-sheet] [data-insight][data-tone="warn"]:not([data-reminder])').count()} vs ${base.insights}`)
await page.screenshot({ path: `${outDir}/latihan-insight.png` })
await page.keyboard.press('Escape')
await page.locator('[data-insight-sheet]').waitFor({ state: 'detached' })
// popup yang masih terbuka ditutup saat pindah menu
await tapMenu(page, '[data-insight-icon]')
await page.locator('[data-insight-sheet]').waitFor()
await page.goto(`${BASE}/#runs`)
await page.waitForTimeout(300)
check('pindah menu menutup popup yang masih terbuka', (await page.locator('[data-insight-sheet]').count()) === 0)

// 6) Check-in dari menu Lari → ikon berubah di semua menu
await tapMenu(page, '[data-readiness-icon]')
await page.locator('[data-checkin-form]').waitFor()
check('Lari: belum check-in → ikon membuka form check-in', (await page.locator('[data-checkin-form]').count()) === 1)
await page.locator('[data-checkin-sleep]').fill('7')
await page.locator('[data-scale="fatigue"] [data-value="2"]').click()
await page.getByRole('button', { name: 'Simpan check-in' }).click()
await page.locator('[data-checkin-form]').waitFor({ state: 'detached' })
await page.locator('[data-checkin-icon="done"]').waitFor({ state: 'attached' })
check('setelah simpan: tetap di #runs, ikon kesiapan sudah diisi', (await page.evaluate(() => location.hash)) === '#runs')
await tapMenu(page, '[data-readiness-icon]')
await page.locator('[data-readiness-sheet]').waitFor()
check('Lari: popup kesiapan pagi terbuka (tidur 7:00)', /7:00/.test(await page.locator('[data-readiness="sleep"]').innerText()))
await page.screenshot({ path: `${outDir}/lari-kesiapan.png` })
await page.keyboard.press('Escape')
await page.goto(`${BASE}/#health`)
await page.locator('[data-checkin-icon="done"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {})
check('Kesehatan: ikon kesiapan ikut berubah (data bersama)', (await page.locator('[data-checkin-icon="done"]').count()) === 1)

// 7) #dashboard/checkin (aksi cepat) tetap membuka form
await page.goto(`${BASE}/#dashboard/checkin`)
await page.locator('[data-checkin-form]').waitFor()
check('#dashboard/checkin membuka form berisi check-in hari ini', (await page.locator('[data-checkin-sleep]').inputValue()) === '7')
await page.keyboard.press('Escape')
await page.locator('[data-checkin-form]').waitFor({ state: 'detached' })
check('tutup form → #dashboard', (await page.evaluate(() => location.hash)) === '#dashboard')

// 8) Pindah menu tanpa kedip: header tidak hilang (tanpa placeholder memuat)
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-total-days]').waitFor()
const flicker = await page.evaluate(async () => {
  let seen = false
  const mo = new MutationObserver(() => { if (document.querySelector('[data-app-header] [aria-busy="true"]') || !document.querySelector('[data-app-header] [data-home-greeting]')) seen = true })
  mo.observe(document.body, { subtree: true, childList: true })
  for (const h of ['#runs', '#training', '#settings', '#health', '#dashboard']) { location.hash = h; await new Promise((r) => setTimeout(r, 250)) }
  mo.disconnect()
  return seen
})
check('pindah 5 menu: header tidak berkedip/memuat ulang', !flicker)

// 9) Nomor versi di Setelan › Tentang
await page.goto(`${BASE}/#settings`)
await page.locator('[data-about-version]').waitFor() // 14Y: versi kini satu baris di bawah Setelan
const ver = await page.locator('[data-about-version]').innerText()
check(`Setelan: versi ${VERSION} · build`, /^0\.\d+\.\d+$/.test(VERSION) && new RegExp(`${VERSION.replace(/\./g, '\\.')} · build \\S+`).test(ver), ver.replace(/\n/g, ' '))

// 10) 360 px + mode Terang: tanpa overflow, kontras teks header
await page.setViewportSize({ width: 360, height: 780 })
await page.evaluate(() => localStorage.setItem('rt40-theme', 'light'))
await page.reload()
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
for (const [hash, name] of MENUS) {
  await page.goto(`${BASE}/${hash}`)
  await page.locator('[data-app-header] [data-home-greeting]').waitFor()
  await page.waitForTimeout(300)
  check(`360px ${name}: tanpa overflow horizontal`, (await page.evaluate(() => document.documentElement.scrollWidth)) <= 360)
}
check('Terang: data-theme light', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light')
await page.goto(`${BASE}/#runs`)
await page.locator('[data-app-header] [data-home-greeting]').waitFor()
await page.waitForTimeout(400)
const c = await contrast()
check(`Terang Lari: kontras teks ≥ 4,5:1 (${c.n} teks, termasuk header)`, c.bad.length === 0, c.bad.slice(0, 4).join(' | '))
await page.screenshot({ path: `${outDir}/terang-360-lari.png` })
await page.evaluate(() => window.scrollTo(0, 700))
await page.waitForTimeout(300)
await page.screenshot({ path: `${outDir}/terang-360-lari-scroll.png` })

check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
