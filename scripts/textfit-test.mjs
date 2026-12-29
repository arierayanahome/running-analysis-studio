/**
 * Uji end-to-end 0.11.19 — teks penting tidak terpotong di layar sempit (360 px).
 * Data sintetis (60 lari, sebagian 1 jam lebih, tanpa jenis → lencana "Cek jenis").
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/textfit-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/textfit'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Jakarta' })
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-29T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/#dashboard`)
await page.waitForTimeout(1200)
await page.evaluate(async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => res(r.result) })
  const end = Date.parse('2026-12-28T06:00:00+07:00')
  const acts = [], streams = []
  for (let i = 0; i < 60; i++) {
    const st = end - i * 1.7 * 86400e3, date = new Date(st + 7 * 3600e3).toISOString().slice(0, 10)
    const km = [5, 8, 6, 12, 5, 16][i % 6], pace = [400, 380, 330, 420, 360, 410][i % 6], sec = km * pace
    acts.push({ id: `a${i}`, source: 'gpx', dedupeKey: `a${i}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime: st, date, distanceKm: km, movingSec: sec, elapsedSec: sec + 60, elevationGainM: 25, avgHr: 135 + (i % 6) * 5, maxHr: 175, avgCadence: 170, importedAt: 1 })
    if (i < 12) {
      const t = [], d = [], mv = [], hr = [], cad = [], ele = []
      for (let k = 0; k < sec; k += 5) { t.push(k); d.push((k * km * 1000) / sec); mv.push(true); hr.push(130 + (k % 7)); cad.push(170); ele.push(10) }
      streams.push({ activityId: `a${i}`, version: 1, source: 'gpx', fileName: `a${i}.gpx`, startTime: st, t, d, moving: mv, ele, hr, cad, quality: { points: t.length, medianSampleSec: 5, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
  }
  for (const [n, rows] of [['activities', acts], ['activityStreams', streams]]) await new Promise((res) => { const tx = db.transaction(n, 'readwrite'); rows.forEach((r) => tx.objectStore(n).put(r)); tx.oncomplete = res })
  db.close()
})

/** elemen yang teksnya lebih lebar daripada kotaknya (terpotong/elipsis) */
const clipped = (sel) => page.locator(sel).evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim()))

// 1) Riwayat: baris lari 1 jam lebih + lencana "Cek jenis"
await page.goto(`${BASE}/#runs/history`)
await page.reload()
await page.locator('[data-history] [data-activity]').first().waitFor()
await page.waitForTimeout(800)
const metas = (await page.locator('[data-history] [data-run-meta]').allInnerTexts()).filter((m) => m.trim()) // bulan yang tertutup: kosong
const long = metas.filter((m) => /^1:\d\d:\d\d/.test(m))
check('ada baris lari 1 jam lebih dengan lencana "Cek jenis"', long.length > 0 && (await page.locator('[data-history] [data-run-type-pending]').count()) > 0, `${long.length} baris`)
check('angka HR utuh di setiap baris (tak ada "HR 1…")', metas.length >= 10 && metas.every((m) => /HR \d{3}$/.test(m.replace(/\s+/g, ' '))), metas.filter((m) => !/HR \d{3}$/.test(m.replace(/\s+/g, ' '))).slice(0, 3).map((m) => JSON.stringify(m)).join(' | '))
const metaClip = await page.locator('[data-history] [data-run-meta]').evaluateAll((els) => els.filter((m) => [...m.querySelectorAll('span')].some((s) => s.getBoundingClientRect().right > m.getBoundingClientRect().right + 1)).length)
check('tak ada bagian ringkasan yang melewati kotaknya', metaClip === 0, `${metaClip} baris`)
const wrapped = await page.locator('[data-history] [data-run-meta]').evaluateAll((els) => els.filter((m) => m.getBoundingClientRect().height > 20).length)
check('baris yang tidak muat turun ke baris kedua (bukan dipotong)', wrapped > 0, `${wrapped} baris 2 tingkat`)
check('setiap bagian (durasi, pace, HR) tidak terbelah', (await page.locator('[data-history] [data-run-meta] > span').evaluateAll((els) => els.every((s) => s.getClientRects().length === 1))))
await page.screenshot({ path: `${outDir}/riwayat.png` })

// 2) Tab Lari: keempat label utuh
const tabClip = await clipped('nav[aria-label="Bagian lari"] a')
check('tab Lari utuh: Ringkasan · Riwayat · Progres · Battle', tabClip.length === 0 && (await page.locator('nav[aria-label="Bagian lari"] a').allInnerTexts()).join('|') === 'Ringkasan|Riwayat|Progres|Battle', tabClip.join(','))

// 3) Progres: tanpa singkatan "mg"
await page.goto(`${BASE}/#runs/progress`)
await page.locator('[data-key-number="volume"]').waitFor()
const vol = await page.locator('[data-key-number="volume"]').innerText()
check('kotak Volume / minggu tidak terpotong dan memakai kata "minggu"', /Volume \/ minggu/.test(vol) && /rata-rata 4 minggu/.test(vol) && (await clipped('[data-key-number="volume"] p')).length === 0, vol.replace(/\n/g, ' · '))
const body = await page.locator('main').innerText()
check('tidak ada singkatan "mg" di halaman Progres', !/\bmg\b/.test(body))
await page.screenshot({ path: `${outDir}/progres.png` })

// 4) Latihan: chip Kesehatan & Jadwal lomba tidak terpotong
await page.goto(`${BASE}/#training/plan`)
await page.locator('[data-health-shortcut]').waitFor()
const chips = await page.locator('[data-health-shortcut] .line-clamp-2, [data-race-calendar-shortcut] .line-clamp-2').evaluateAll((els) => els.map((e) => ({ t: e.textContent.trim(), cut: e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1 })))
check('chip Kesehatan & Jadwal lomba terbaca utuh', chips.length === 2 && chips.every((c) => !c.cut), chips.map((c) => c.t).join(' | '))
const tabsT = await clipped('[role="tablist"] [role="tab"]')
check('tab Latihan utuh', tabsT.length === 0, tabsT.join(','))
await page.screenshot({ path: `${outDir}/latihan.png` })

check('tanpa error di console', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
