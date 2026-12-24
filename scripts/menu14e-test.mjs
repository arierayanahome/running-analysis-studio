/**
 * Uji end-to-end Paket E (tombol menu header) — Pixel 7.
 * Data sintetis disuntik ke IndexedDB. Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/menu14e-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/menu14e'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const errors = []
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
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
const menuBtn = page.locator('[data-header-menu]')
const panel = page.locator('[data-header-menu-panel]')
const isOpen = async () => (await panel.isVisible())

// 1) Tertutup bawaan: header ringkas, 1 tombol, badge gabungan
check('menu tertutup bawaan', !(await isOpen()) && (await menuBtn.getAttribute('aria-expanded')) === 'false')
check('hanya 1 tombol di area ikon header', (await page.locator('[data-header-icons] button, [data-header-icons] a').count()) === 1)
const nIns = Number(await page.locator('[data-insight-icon]').getAttribute('data-insight-icon'))
const badge = (await menuBtn.innerText()).trim()
check('badge tombol = jumlah insight', nIns > 0 ? badge === String(nIns) : badge === '', `${badge} vs ${nIns}`)
check('titik oranye: check-in belum diisi', (await page.locator('[data-header-menu-dot]').count()) === 1)
check('label TalkBack menyebut kesiapan & insight', /belum diisi/.test(await menuBtn.getAttribute('aria-label')) && /insight/.test(await menuBtn.getAttribute('aria-label')))
check('tanggal lengkap di bawah sapaan', /Kamis, 24 Des 2026/.test(await page.locator('[data-header-date]').innerText()))
const hh = (await page.locator('[data-app-header]').boundingBox()).height
check('header besar lebih pendek (≤ 130 px)', hh <= 130, `${Math.round(hh)} px`)
await page.screenshot({ path: `${outDir}/01-tertutup.png` })

// 2) Buka: 5 baris di Beranda
await menuBtn.click()
check('ketuk → panel terbuka', await isOpen())
const rows = await panel.evaluate((p) => [...p.children].map((c) => c.textContent.trim().replace(/\s+/g, ' ')))
check('5 baris: check-in, insight, tampilan, muat ulang, setelan', rows.length === 5 && /Check-in pagi/.test(rows[0]) && /Insight/.test(rows[1]) && /Tampilan/.test(rows[2]) && /Muat ulang/.test(rows[3]) && /Setelan/.test(rows[4]), rows.join(' | '))
check('check-in: status "belum"', /belum/.test(rows[0]))
const pb = await panel.boundingBox()
const bb = await page.locator('[data-header-menu-close]').boundingBox()
check('panel tepat di bawah tombol, rata kanan', pb.y > bb.y + bb.height - 2 && Math.abs(pb.x + pb.width - (bb.x + bb.width)) < 3)
await page.screenshot({ path: `${outDir}/02-terbuka.png` })

// 3) Cara menutup
await page.locator('[data-header-menu-close]').click()
check('✕ menutup', !(await isOpen()))
await menuBtn.click()
await page.mouse.click(40, 700)
check('ketuk area gelap menutup', !(await isOpen()))
await menuBtn.click()
await page.keyboard.press('Escape')
check('Escape menutup', !(await isOpen()))
await menuBtn.click()
await page.goBack()
await page.waitForTimeout(300)
check('Back HP menutup menu & tetap di Beranda', !(await isOpen()) && (await page.evaluate(() => location.hash)) === '' && (await page.locator('[data-home-view]').count()) === 1, await page.evaluate(() => location.hash))

// 4) Isi menu
await menuBtn.click()
await page.locator('[data-insight-icon]').click()
await page.locator('[data-insight-sheet]').waitFor()
check('Insight → popup insight, menu tertutup', !(await isOpen()))
await page.keyboard.press('Escape')
await menuBtn.click()
await page.locator('[data-checkin-icon]').click()
await page.getByRole('dialog').first().waitFor()
check('Check-in → form check-in, menu tertutup', !(await isOpen()) && /Check-in/i.test(await page.getByRole('dialog').first().innerText()))
await page.keyboard.press('Escape')
await page.waitForTimeout(300)
await menuBtn.click()
await page.locator('[data-refresh]').click()
await page.locator('[data-refreshed-at]').waitFor()
check('Muat ulang: menu tetap terbuka + jam muat ulang', (await isOpen()) && /^\d\d[.:]\d\d$/.test(await page.locator('[data-refreshed-at]').innerText()))
await page.locator('[data-header-menu-panel] [data-view="compact"]').click()
await page.locator('[data-home-view="compact"]').waitFor()
check('Tampilan: ganti Ringkas, menu tetap terbuka', await isOpen())
await page.locator('[data-header-menu-panel] [data-view="full"]').click()
await page.locator('[data-home-view="full"]').waitFor()
await page.locator('[data-settings-link]').click()
await page.waitForFunction(() => location.hash === '#settings')
check('Setelan → halaman Setelan', true)
await page.goBack()
await page.waitForTimeout(400)
check('Back dari Setelan → Beranda, menu tertutup', (await page.evaluate(() => location.hash)) !== '#settings' && (await page.locator('[data-home-view]').count()) === 1 && !(await isOpen()))

// 5) Menu lain: tanpa baris Tampilan
await page.goto(`${BASE}/#runs`)
await page.locator('[data-header-menu]').click()
const rows2 = await panel.evaluate((p) => [...p.children].map((c) => c.textContent.trim()))
check('di Lari: 4 baris (tanpa Tampilan)', rows2.length === 4 && !rows2.some((r) => /Tampilan/.test(r)), rows2.join(' | '))
await page.screenshot({ path: `${outDir}/03-lari.png` })
await page.keyboard.press('Escape')

// 6) Setelah check-in: titik hilang, baris jadi "Kesiapan pagi"
await put({ checkins: [{ id: 'ci-1', date: '2026-12-24', sleepHours: 7, sleepQuality: 4, fatigue: 2, soreness: 1, pain: [], notes: '', hrv: 45, rhr: 58, createdAt: Date.parse('2026-12-24T06:30:00+07:00'), updatedAt: Date.parse('2026-12-24T06:30:00+07:00') }] })
await page.goto(`${BASE}/`)
await page.reload()
await page.locator('[data-home-readiness="done"]').waitFor({ timeout: 8000 }).catch(() => {})
check('sudah check-in: titik oranye hilang (kecuali ada angka beda)', (await page.locator('[data-checkin-icon="done"]').count()) === 1 && ((await page.locator('[data-header-menu-dot]').count()) === 0 || (await page.locator('[data-readiness-icon="warn"]').count()) === 1))
await page.locator('[data-header-menu]').click()
check('baris jadi "Kesiapan pagi"', /Kesiapan pagi/.test(await panel.innerText()))
await page.keyboard.press('Escape')
await page.reload()
await page.locator('[data-home-readiness]').waitFor()
check('setelah muat ulang selalu tertutup', !(await isOpen()))

check('tidak ada error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
