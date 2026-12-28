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
const menuBtn = page.locator('[data-header-menu]')
const panel = page.locator('[data-header-menu-panel]')
const isOpen = async () => (await panel.isVisible())

// 1) Tertutup bawaan: header ringkas, 1 tombol, badge gabungan
check('menu tertutup bawaan', !(await isOpen()) && (await menuBtn.getAttribute('aria-expanded')) === 'false')
check('area ikon header: AI Consult + menu (14T)', (await page.locator('[data-header-icons] button, [data-header-icons] a').count()) === 2 && (await page.locator('[data-header-icons] [data-ai-consult]').count()) === 1)
const nIns = Number(await page.locator('[data-insight-icon]').getAttribute('data-insight-icon'))
const badge = (await menuBtn.innerText()).trim()
check('badge tombol = jumlah perlu perhatian (15A)', nIns > 0 ? badge === String(nIns) : badge === '', `${badge} vs ${nIns}`)
check('15A: tanpa titik oranye di tombol', (await page.locator('[data-header-menu-dot]').count()) === 0)
check('label TalkBack menyebut kesiapan & insight', /belum diisi/.test(await menuBtn.getAttribute('aria-label')) && /perlu perhatian/.test(await menuBtn.getAttribute('aria-label')))
check('tanggal tidak tampil, tetap dibacakan TalkBack (Paket F)', !(await page.locator('[data-header-date]').evaluate((e) => e.getBoundingClientRect().width > 2)) && /Kamis, 24 Des 2026/.test(await page.locator('[data-home-greeting]').textContent()))
const hh = (await page.locator('[data-app-header]').boundingBox()).height
check('header besar lebih pendek (≤ 110 px)', hh <= 110, `${Math.round(hh)} px`)
const av = await page.locator('[data-header-expanded] [data-home-greeting]').boundingBox()
const mb = await menuBtn.boundingBox()
check('sapaan & tombol menu sejajar di tengah (selisih ≤ 3 px)', Math.abs(av.y + av.height / 2 - (mb.y + mb.height / 2)) <= 3, `${Math.round(av.y + av.height / 2)} vs ${Math.round(mb.y + mb.height / 2)}`)
await page.screenshot({ path: `${outDir}/01-tertutup.png` })

// 2) Buka: 7 baris di Beranda (14H: + Progres lari, + versi)
await menuBtn.click()
check('ketuk → panel terbuka', await isOpen())
const rows = await panel.evaluate((p) => [...p.querySelectorAll(':scope > button, :scope > a, :scope > [data-header-menu-view]')].map((c) => c.textContent.trim().replace(/\s+/g, ' ')))
const groups = await panel.locator('[data-menu-group]').evaluateAll((els) => els.map((e) => e.getAttribute('data-menu-group')))
check('Paket Q/15A: Hari ini (check-in, insight) → Progres (peta latihan, progres lari) → tampilan, setelan → versi (0.11.10)', rows.length === 6 && /^v\d+\.\d+\.\d+ · build \S+$/.test((await page.locator('[data-header-menu-version]').innerText()).trim()) && /Check-in pagi/.test(rows[0]) && /Insight|Perlu perhatian/.test(rows[1]) && /Peta latihan/.test(rows[2]) && /Progres lari/.test(rows[3]) && /Tampilan/.test(rows[4]) && /Setelan/.test(rows[5]) && groups.join(',') === 'today,progress,app', rows.join(' | '))
check('Kirim ke widget tidak lagi di menu', (await page.locator('[data-header-menu-widget]').count()) === 0)
check('check-in: status "belum" + ajakan isi angka pagi', /belum/.test(rows[0]) && /Isi angka pagi/.test(rows[0]))
check('Peta latihan: 12 minggu · N hari lari + 7 titik minggu ini', /12 minggu · \d+ hari lari/.test(rows[2]) && (await panel.locator('[data-menu-peta-day]').count()) === 7, rows[2])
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
await page.locator('[data-header-menu-peta]').click()
await page.locator('[data-peta-sheet] [data-training-map] [data-map-grid]').waitFor()
check('Peta latihan → lembar peta (3 pilihan), menu tertutup', !(await isOpen()) && (await page.locator('[data-peta-sheet] [data-map-mode]').count()) === 3)
await page.screenshot({ path: `${outDir}/04-peta.png` })
await page.keyboard.press('Escape')
await page.locator('[data-peta-sheet]').waitFor({ state: 'detached' }).catch(() => {})
await page.waitForTimeout(300)
await menuBtn.click()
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
const rows2 = await panel.evaluate((p) => [...p.querySelectorAll(':scope > button, :scope > a, :scope > [data-header-menu-view]')].map((c) => c.textContent.trim()))
check('di Lari: 5 baris (tanpa Tampilan)', rows2.length === 5 && !rows2.some((r) => /Tampilan/.test(r)), rows2.join(' | '))
await page.screenshot({ path: `${outDir}/03-lari.png` })
await page.keyboard.press('Escape')

// 6) Setelah check-in: titik hilang, baris jadi "Kesiapan pagi"
await put({ checkins: [{ id: 'ci-1', date: '2026-12-24', sleepHours: 7, sleepQuality: 4, fatigue: 2, soreness: 1, pain: [], notes: '', hrv: 45, rhr: 58, createdAt: Date.parse('2026-12-24T06:30:00+07:00'), updatedAt: Date.parse('2026-12-24T06:30:00+07:00') }] })
await page.goto(`${BASE}/`)
await page.reload()
await page.locator('[data-home-readiness="done"]').waitFor({ timeout: 8000 }).catch(() => {})
check('sudah check-in: ikon baris jadi selesai', (await page.locator('[data-checkin-icon="done"]').count()) === 1)
await page.locator('[data-header-menu]').click()
check('baris jadi "Kesiapan pagi"', /Kesiapan pagi/.test(await panel.innerText()))
await page.keyboard.press('Escape')
await page.reload()
await page.locator('[data-home-readiness]').waitFor()
check('setelah muat ulang selalu tertutup', !(await isOpen()))

// 7) Paket F: kartu lomba Ringkas — maks. 3, lebar sama, + "Semua lomba"
const cal = [['a', 'Lomba Satu 5K', '2027-01-17', 5], ['b', 'Lomba Dua Nama Panjang Sekali 5K', '2027-01-31', 5], ['c', 'Lomba Tiga 10K', '2027-04-04', 10], ['d', 'Lomba Empat 10K', '2027-06-12', 10], ['e', 'Lomba Lima 10K', '2027-10-10', 10]]
await page.evaluate(() => sessionStorage.setItem('rt40-home-view', 'compact'))
await put({ settings: [{ id: 'raceCalendar', key: 'raceCalendar', value: cal.map(([id, name, date, distanceKm]) => ({ id, name, date, distanceKm, registered: true, createdAt: 1 })) }] })
await page.reload()
// 15H: Ringkas tidak lagi punya deretan kartu lomba — lomba terdekat di Status lomba
await page.locator('[data-home-view="compact"]').waitFor()
check('15H: tanpa deretan kartu lomba di Ringkas', (await page.locator('[data-ringkas-chip]').count()) === 0)
check('15I: Ringkas tanpa Status lomba (di luar taper/pemulihan); lomba terdekat di kartu minggu', (await page.locator('[data-race-status]').count()) === 0)
await page.evaluate(() => sessionStorage.setItem('rt40-home-view', 'full'))
await page.reload()
await page.locator('[data-home-view="full"]').waitFor()
check('15H: lomba terdekat di Status lomba (Lengkap)', /Lomba Satu 5K/.test(await page.locator('[data-race-status] [data-home-race]').innerText()))
await page.screenshot({ path: `${outDir}/05-lomba-ringkas.png` })

// 8) Kirim ke widget kini dari Lari › Progres › Widget Android (kedua widget)
await page.goto(`${BASE}/#runs/progress/widget`)
await page.locator('[data-widget-card]').waitFor()
await page.evaluate(() => { window.__shared = []; navigator.share = async (d) => { window.__shared.push(d.text) } })
await page.locator('[data-race-widget-send]').click()
await page.waitForFunction(() => window.__shared.length === 1)
check('Progres › Widget Android: kirim widget lomba (RAL1)', /^RAL1/.test(await page.evaluate(() => window.__shared[0])))
await page.locator('[data-widget-card] [data-widget-send]').click()
await page.waitForFunction(() => window.__shared.length === 2)
check('Progres › Widget Android: kirim widget progres (RAS1)', /^RAS1/.test(await page.evaluate(() => window.__shared[1])))

check('tidak ada error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
