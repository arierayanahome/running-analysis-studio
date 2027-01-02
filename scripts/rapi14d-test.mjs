/**
 * Uji end-to-end Paket D (Rapi-rapi UI) — Pixel 7.
 * Data sintetis disuntik ke IndexedDB. Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/rapi14d-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/rapi14d'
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
await put({ activities: acts })
await page.reload()
await page.locator('[data-home-readiness]').waitFor()

// 1) Pill Ringkas | Lengkap (Paket E: di panel tombol menu header)
const pill = page.locator('[data-header-menu-panel] [data-view-switch="Beranda"]')
await page.locator('[data-header-menu]').click()
check('pill Ringkas|Lengkap ada di menu header', (await pill.count()) === 1 && (await pill.isVisible()))
const box = await pill.boundingBox()
check('pill kecil (≤ 80×34 px)', box.width <= 80 && box.height <= 34, `${Math.round(box.width)}×${Math.round(box.height)}`)
check('tidak ada bar switch lebar di isi Beranda', (await page.locator('[data-view-switch]').count()) === 1)
check('label TalkBack Ringkas/Lengkap', (await pill.locator('[data-view="compact"]').getAttribute('aria-label')) === 'Ringkas' && (await pill.locator('[data-view="full"]').getAttribute('aria-label')) === 'Lengkap')
check('bawaan Lengkap aktif', (await pill.locator('[data-view="full"]').getAttribute('aria-selected')) === 'true')
await page.screenshot({ path: `${outDir}/01-beranda-pill.png` })
await pill.locator('[data-view="compact"]').click()
await page.locator('[data-home-view="compact"]').waitFor()
check('ketuk ☰ → Ringkas', (await pill.locator('[data-view="compact"]').getAttribute('aria-selected')) === 'true')
await page.keyboard.press('Escape')
await page.reload()
await page.locator('[data-home-view="compact"]').waitFor()
check('pilihan diingat setelah muat ulang', true)
await page.screenshot({ path: `${outDir}/02-beranda-ringkas.png` })
await page.locator('[data-header-menu]').click()
await pill.locator('[data-view="full"]').click()
await page.locator('[data-home-view="full"]').waitFor()
await page.keyboard.press('Escape')
await page.goto(`${BASE}/#runs`)
await page.waitForTimeout(600)
check('pill tidak muncul di luar Beranda', (await page.locator('[data-view-switch="Beranda"]').count()) === 0)

// 2) Tab Lari muat satu baris + filter Riwayat tanpa garis scrollbar
const nav = page.locator('nav[aria-label="Bagian lari"]')
await nav.locator('a').first().waitFor()
const labels = await nav.locator('a').evaluateAll((els) => els.map((e) => ({ t: e.textContent.trim(), clip: e.scrollWidth > e.clientWidth + 1 })))
check('tab Lari: "Ringkasan" (14U, beda dari mode Ringkas Beranda) & tidak terpotong', labels[0].t === 'Ringkasan' && labels.every((l) => !l.clip), JSON.stringify(labels))
await page.goto(`${BASE}/#runs/history`)
const filters = page.locator('[data-history-filters]')
await filters.waitFor()
const sb = await filters.evaluate((e) => ({ sw: getComputedStyle(e).scrollbarWidth, gap: e.offsetHeight - e.clientHeight, fade: e.dataset.fadeEnd, over: e.scrollWidth > e.clientWidth }))
check('filter Riwayat: scrollbar disembunyikan', sb.sw === 'none' && sb.gap === 0, JSON.stringify(sb))
check('filter Riwayat: tepi kanan memudar bila masih bisa digeser', sb.over ? sb.fade === 'true' : sb.fade === 'false', JSON.stringify(sb))
if (sb.over) {
  await filters.evaluate((e) => { e.scrollLeft = e.scrollWidth })
  await page.waitForTimeout(200)
  check('digeser ke ujung → pudar hilang', (await filters.getAttribute('data-fade-end')) === 'false')
}
await page.screenshot({ path: `${outDir}/03-riwayat.png` })

// 3) Progres: menu ubin + halaman detail
await page.goto(`${BASE}/#runs/progress`)
await page.locator('[data-progress-menu]').waitFor()
await page.waitForTimeout(600)
const groups = await page.locator('[data-progress-group]').evaluateAll((els) => els.map((e) => e.getAttribute('data-progress-group')))
check('4 kelompok menu', JSON.stringify(groups) === JSON.stringify(['Performa', 'Fisiologi & beban', 'Volume & kebiasaan', 'Bagikan & target']), groups.join(' | '))
const ids = await page.locator('[data-progress-tile]').evaluateAll((els) => els.map((e) => e.getAttribute('data-progress-tile')))
check('18 ubin (ada lari tercepat, Peta latihan, Tren check-in pagi, Pengaruh panas)', ids.length === 18 && ids.includes('checkin'), ids.join(' '))
check('4 angka utama tetap di atas', (await page.locator('[data-key-number]').count()) === 4)
check('tidak ada kartu detail dirender di menu', (await page.locator('[data-fold]').count()) === 0)
// 0.11.46: kartu rekap kebugaran mingguan (di atas menu) tidak dihitung; batas ini untuk Ringkasan + ubin
const h = await page.evaluate(() => document.documentElement.scrollHeight - (document.querySelector('[data-weekly-fitness]')?.getBoundingClientRect().height ?? 0))
check('tinggi menu Progres ≤ 1,6 layar (tanpa kartu rekap)', h <= 915 * 1.6, `${h} px`)
await page.screenshot({ path: `${outDir}/04-progres-menu.png`, fullPage: true })
await page.locator('[data-progress-tile="tantangan"]').click()
await page.locator('[data-progress-detail="tantangan"]').waitFor()
check('ubin → #runs/progress/tantangan', (await page.evaluate(() => location.hash)) === '#runs/progress/tantangan')
check('judul & posisi "Bagikan & target · 3 dari 4" (14U: urutan rapor, rekap, tantangan, widget)', /Tantangan bulanan/.test(await page.locator('[data-progress-title]').innerText()) && /3 dari 4/.test(await page.locator('[data-progress-detail]').innerText()))
await page.locator('[data-challenges]').waitFor({ timeout: 10000 }).catch(() => {}) // data dimuat menyusul
check('isi kartu Tantangan tampil', (await page.locator('[data-challenges]').count()) === 1)
await page.screenshot({ path: `${outDir}/05-detail.png` })
await page.locator('[data-progress-next]').click()
await page.locator('[data-progress-detail="widget"]').waitFor()
check('› ke bagian berikutnya (Widget)', true)
await page.locator('[data-progress-prev]').click()
await page.locator('[data-progress-detail="tantangan"]').waitFor()
await page.locator('[data-progress-prev]').click()
await page.locator('[data-progress-detail="rekap"]').waitFor()
check('‹ ke sebelumnya (Rekap)', true)
await page.goto(`${BASE}/#runs/progress/prediction`)
await page.locator('[data-progress-detail="prediction"]').waitFor()
check('bagian pertama (Prediksi) tanpa ‹', (await page.locator('[data-progress-prev]').count()) === 0)
await page.goto(`${BASE}/#runs/progress/widget`)
await page.locator('[data-progress-detail="widget"]').waitFor()
check('bagian terakhir (Widget) tanpa ›', (await page.locator('[data-progress-next]').count()) === 0)
await page.locator('[data-progress-back]').click()
await page.locator('[data-progress-menu]').waitFor()
check('← Progres kembali ke menu', (await page.evaluate(() => location.hash)) === '#runs/progress')
await page.goto(`${BASE}/#runs/progress/tidak-ada`)
await page.locator('[data-progress-menu]').waitFor()
check('bagian tak dikenal → menu', true)

// 4) Tautan lama tetap membuka detail
await page.goto(`${BASE}/`)
await page.locator('[data-home-challenge-empty]').click()
await page.locator('[data-progress-detail="tantangan"]').waitFor()
check('Beranda → ajakan Tantangan membuka detail Tantangan', true)

await page.goto(`${BASE}/#runs/progress`)
check('tidak ada error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
