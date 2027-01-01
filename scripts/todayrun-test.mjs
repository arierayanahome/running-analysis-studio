/**
 * Uji end-to-end Phase 10Q–10T: kartu Latihan hari ini — format ringkas + bar jarak/cadence/HR, nilai "—" sebelum lari, segitiga pojok hijau (timbul → bagikan stiker PNG)/merah, tab AI Consult.
 * Program & lari sintetis; GPX dari fixture dengan tanggal digeser. Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/todayrun-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/todayrun'
mkdirSync(outDir, { recursive: true })
const fx = (n) => fileURLToPath(new URL(`../tests/fixtures/gpx/${n}`, import.meta.url))
const shifted = (n, from, to) => {
  const p = `${outDir}/${n.replace('.gpx', '')}-${to}.gpx`
  writeFileSync(p, readFileSync(fx(n), 'utf8').replaceAll(from, to))
  return p
}
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.install({ time: new Date('2026-12-19T07:00:00+07:00') })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['settings', 'trainingPlans', 'planWorkouts'], 'readwrite')
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
    tx.objectStore('settings').put({ id: 'homeLayout', key: 'homeLayout', value: { order: ['today', 'calendar', 'volume'], hidden: [] } })
    tx.objectStore('trainingPlans').put({ id: 'tr-plan', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'tr-r1', name: 'Lomba 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }], settings: { runDays: [6, 1], longRunDay: 1, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 15, longestKm: 8, runsPerWeek: 2, ref: null, source: 'manual' }, evaluatedWeeks: ['2026-12-14'], holds: [] })
    const w = (id, date, kind, title, km, pace) => tx.objectStore('planWorkouts').put({ id, planId: 'tr-plan', date, week: '2026-12-14', phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: pace, effort: 'Santai', description: '', key: false, strengthTemplateId: null, status: 'planned' })
    w('tr-w1', '2026-12-19', 'easy', 'Easy run', 5, [420, 450])
    w('tr-w2', '2026-12-21', 'long', 'Long run', 8, [450, 480])
    w('tr-w3', '2026-12-22', 'easy', 'Easy run', 3, null)
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()
const card = page.locator('[data-today-card]')
await card.waitFor()
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ').trim()
const sec0 = card.locator('xpath=ancestor::section[1]')
const empty = card.locator('[data-today-actual="empty"]')
check('sebelum lari: format ringkas sama, nilai "—" (judul, durasi, HR, pace)', (await empty.count()) === 1 && /^Easy run · — km$/.test(await txt(empty.locator('[data-actual-head] p').first())) && /^Durasi — · HR —$/.test(await txt(empty.locator('[data-actual-sub]'))) && /^— pace \/km$/.test(await txt(empty.locator('[data-actual-pace]'))), await txt(empty))
check('sebelum lari: bar jarak/cadence/HR tetap ada tanpa isi/penanda', /— \/ 5 km · —%/.test(await txt(empty.locator('[data-bar="km"]'))) && /^Cadence — spm 120 140 160 180$/.test(await txt(empty.locator('[data-bar="cad"]'))) && (await empty.locator('[data-cad-fill]').count()) === 0 && /— bpm/.test(await txt(empty.locator('[data-bar="hr"]'))) && (await empty.locator('[data-hr-pin]').count()) === 0)
check('sebelum lari: tanpa badge pojok, hari belum habis (0.11.12)', (await sec0.locator('[data-today-badge]').count()) === 0)
await sec0.screenshot({ path: `${outDir}/today-empty.png` })
const emptyH = (await sec0.boundingBox()).height

/** popup "Cek lari baru" (14N) muncul untuk GPX baru — lewati agar tidak menutupi langkah tes ini */
const skipRunChecks = async () => {
  for (let i = 0; i < 10; i++) {
    const skip = page.locator('[data-check-skip]')
    if (!(await skip.waitFor({ timeout: 1500 }).then(() => true, () => false))) return
    const id = await page.locator('[data-run-check]').getAttribute('data-run-check')
    await skip.click()
    await page.locator(`[data-run-check="${id}"]`).waitFor({ state: 'detached' })
  }
}
const importGpx = async (file) => {
  await page.goto(`${BASE}/#runs`)
  await page.getByTestId('activity-input').setInputFiles(file)
  await page.getByText(/1 lari baru ditambahkan/).waitFor({ timeout: 15000 })
  await skipRunChecks()
  await page.goto(`${BASE}/#dashboard`)
  await card.waitFor()
}

// 1. Sabtu 19 Des: easy run dijadwalkan → impor GPX pagi ini (tanpa reload)
await importGpx(shifted('zepp-easy-run.gpx', '2026-12-10T', '2026-12-18T')) // 18 Des 22:00Z = 19 Des 05:00 WIB
const blk = card.locator('[data-today-actual]')
await blk.waitFor({ timeout: 5000 }).catch(() => {})
const section = card.locator('xpath=ancestor::section[1]')
check('setelah impor (tanpa reload): format ringkas — sesi + jarak aktual kiri, pace aktual kanan', (await blk.getAttribute('data-today-actual')) === 'plan' && /^Easy run · 5 km$/.test(await txt(blk.locator('[data-actual-head] p').first())) && /^7:00 pace \/km$/.test(await txt(blk.locator('[data-actual-pace]'))), await txt(blk.locator('[data-actual-head]')))
check('baris kedua: durasi & HR aktual', /^Durasi 35:00 · HR 138$/.test(await txt(blk.locator('[data-actual-sub]'))), await txt(blk.locator('[data-actual-sub]')))
check('status selesai = segitiga hijau polos di pojok (tanpa ✓, tanpa teks)', (await section.locator('[data-today-badge="done"]').count()) === 1 && (await section.locator('[data-today-badge] svg').count()) === 0 && !/Selesai/.test(await txt(card)))
check('tinggi kartu sebelum & sesudah lari sama (tata letak tidak bergeser)', Math.abs((await section.boundingBox()).height - emptyH) <= 2, `${emptyH} → ${(await section.boundingBox()).height}`)
check('tabel detail 10Q sudah tidak ada', (await card.locator('table').count()) === 0)
const bar = (k) => blk.locator(`[data-bar="${k}"]`)
check('bar jarak: "5 / 5 km · 100%"', /Jarak 5 \/ 5 km · 100%/.test(await txt(bar('km'))), await txt(bar('km')))
check('baris pace diganti Cadence: "avg N · max M spm" + isi bar & garis maks', (await bar('pace').count()) === 0 && /^Cadence avg \d{3} · max \d{3} spm 120 140 160 180$/.test(await txt(bar('cad'))) && (await bar('cad').locator('[data-cad-fill]').count()) === 1 && (await bar('cad').locator('[data-cad-max]').count()) === 1, await txt(bar('cad')))
check('bar HR: "138 bpm · Z3 Tempo", label batas bpm (ada rekaman per detik)', /HR rata-rata 138 bpm · Z3 Tempo/.test(await txt(bar('hr'))) && (await bar('hr').getAttribute('data-hr-labels')) === 'bpm' && /114 133 152 171/.test(await txt(bar('hr'))), await txt(bar('hr')))
await section.screenshot({ path: `${outDir}/today-compact-plan.png` })

// 10T: badge hijau timbul → popup bagikan stiker PNG transparan
await page.evaluate(() => {
  navigator.canShare = (d) => !!d?.files?.length
  navigator.share = async (d) => { window.__shared = d.files.map((f) => `${f.name}|${f.type}|${f.size}`) }
})
const badgeBtn = section.locator('button[data-share-open]')
check('badge hijau = tombol timbul (bisa ditekan)', (await badgeBtn.count()) === 1 && /drop-shadow/.test(await badgeBtn.getAttribute('class')))
await badgeBtn.click()
const sheet = page.locator('[data-share-sheet]')
await sheet.waitFor()
const tpls = await sheet.locator('[data-share-template]').evaluateAll((els) => els.map((e) => e.getAttribute('data-share-template')))
check('template: Tumpuk, Baris, Road to 40, Zona HR, Split per km', ['stack', 'row', 'race', 'zones', 'splits'].every((t) => tpls.includes(t)), tpls.join(','))
const px = () => page.locator('[data-share-canvas]').evaluate((c) => {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
  let opaque = 0
  for (let i = 3; i < d.length; i += 4 * 7) if (d[i] > 200) opaque++
  return { w: c.width, h: c.height, corner: d[3], opaque }
})
const p1 = await px()
check('kanvas 1080 px, latar transparan (pojok alpha 0), ada teks', p1.w === 1080 && p1.corner === 0 && p1.opaque > 500, JSON.stringify(p1))
check('statistik default: Jarak, Pace, Waktu; pilihan HR/Cadence/Elevasi tersedia', (await sheet.locator('[data-share-stat][aria-pressed="true"]').count()) === 3 && (await sheet.locator('[data-share-stat="cad"]').count()) === 1)
await sheet.locator('[data-share-stat="hr"]').click()
const p2 = await px()
check('centang HR → stiker Tumpuk bertambah satu baris', p2.h === p1.h + 210, `${p1.h} → ${p2.h}`)
await page.locator('[data-share-preview]').screenshot({ path: `${outDir}/share-tumpuk.png` })
await page.screenshot({ path: `${outDir}/share-sheet.png` })
for (const t of ['row', 'race', 'zones', 'splits']) {
  await sheet.locator(`[data-share-template="${t}"]`).click()
  await page.waitForFunction((t) => document.querySelector('[data-share-canvas]')?.getAttribute('data-share-canvas') === t, t)
  await page.locator('[data-share-preview]').screenshot({ path: `${outDir}/share-${t}.png` })
}
await sheet.locator('[data-share-color="volt"]').click()
const [dl] = await Promise.all([page.waitForEvent('download'), sheet.locator('[data-share-save]').click()])
const dlPath = `${outDir}/${dl.suggestedFilename()}`
await dl.saveAs(dlPath)
const head = readFileSync(dlPath).subarray(0, 26)
check('Simpan PNG: file "lari-…-split-per-km.png", PNG RGBA (transparan)', /^lari-\d{4}-\d\d-\d\d-split-per-km\.png$/.test(dl.suggestedFilename()) && head.subarray(1, 4).toString() === 'PNG' && head[25] === 6, dl.suggestedFilename())
await sheet.locator('[data-share-send]').click()
await page.waitForFunction(() => window.__shared)
check('Bagikan: menu share menerima file PNG', /\.png\|image\/png\|\d+/.test((await page.evaluate(() => window.__shared))[0]), String(await page.evaluate(() => window.__shared)))
await page.keyboard.press('Escape')
await sheet.waitFor({ state: 'detached' })

// 2. Minggu 20 Des: istirahat di jadwal, tapi lari (fartlek) → di luar jadwal
await page.clock.setSystemTime(new Date('2026-12-20T08:00:00+07:00'))
await page.evaluate(() => window.dispatchEvent(new Event('focus')))
await page.waitForFunction(() => /20 Des/.test(document.querySelector('[data-header-date]')?.textContent ?? ''))
await page.waitForFunction(() => !document.querySelector('[data-today-actual]'), null, { timeout: 5000 }).catch(() => {})
check('hari berikutnya tanpa lari: kartu "Latihan berikutnya", tanpa badge', (await card.locator('[data-today-actual]').count()) === 0 && /Latihan berikutnya/i.test(await txt(section)) && (await section.locator('[data-today-badge]').count()) === 0)
await importGpx(shifted('zepp-fartlek.gpx', '2026-12-11T', '2026-12-19T')) // 19 Des 22:00Z = 20 Des 05:00 WIB
await blk.waitFor({ timeout: 5000 }).catch(() => {})
const off = await txt(section)
check('hari istirahat + lari: judul "Lari hari ini", "Lari di luar jadwal", tanpa bar jarak, ada cadence, badge hijau', (await blk.getAttribute('data-today-actual')) === 'off-plan' && /^Lari hari ini/i.test(off) && /Lari di luar jadwal · 5,15 km/.test(off) && (await bar('km').count()) === 0 && (await bar('cad').count()) === 1 && (await bar('hr').count()) === 1 && (await section.locator('[data-today-badge="done"]').count()) === 1, off.slice(0, 120))
const cadW = await bar('cad').evaluate((e) => ['fill', 'peak'].map((k) => parseFloat(e.querySelector(`[data-cad-${k}]`).style.width)))
check('cadence: terang sampai rata-rata, redup sampai tertinggi', cadW[0] < cadW[1], cadW.join(' / '))
check('satu baris latihan berikutnya: "Besok, …: Long run 8 km" (14R)', /Besok, 21 Des 2026: Long run 8 km/.test(await txt(card.locator('[data-today-next]'))), await txt(card.locator('[data-today-next]')))
await section.screenshot({ path: `${outDir}/today-compact-offplan.png` })

// 3. Senin 21 Des: dua lari, keduanya tanpa HR, satu tanpa jarak → total jujur, tanpa bar HR
const inject = (rows) => page.evaluate((rows) => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities'], 'readwrite')
    for (const [id, date, h, km, sec, hr] of rows) tx.objectStore('activities').put({ id, source: 'strava', dedupeKey: `tr:${id}`, name: id, sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T${h}:00:00+07:00`), date, distanceKm: km, movingSec: sec, elapsedSec: sec, elevationGainM: 0, avgHr: hr, maxHr: null, importedAt: 1 })
    tx.oncomplete = () => { db.close(); res() }
  }
}), rows)
await inject([['tr-am', '2026-12-21', '05', 6, 2700, null], ['tr-pm', '2026-12-21', '18', null, 1200, null]])
await page.clock.setSystemTime(new Date('2026-12-21T19:00:00+07:00'))
await page.reload()
await blk.waitFor()
check('dua lari: "· 2 lari", jarak/pace total dari lari berjarak, durasi total', /^Long run · 6 km$/.test(await txt(blk.locator('[data-actual-head] p').first())) && /^Durasi 1:05:00 · HR — · 2 lari$/.test(await txt(blk.locator('[data-actual-sub]'))), await txt(blk.locator('[data-actual-head]')))
check('bar jarak 6 / 8 km · 75%; tanpa rekaman cadence → "— spm"', /6 \/ 8 km · 75%/.test(await txt(bar('km'))) && /Cadence — spm/.test(await txt(bar('cad'))))
check('tanpa HR: bar HR kosong "— bpm" tanpa penanda (bukan angka tebakan)', /— bpm/.test(await txt(bar('hr'))) && (await bar('hr').locator('[data-hr-pin]').count()) === 0)

// 4. Selasa 22 Des: program tanpa target pace + lari ber-HR tanpa rekaman per detik
await inject([['tr-tue', '2026-12-22', '06', 3.2, 1290, 154]])
await page.clock.setSystemTime(new Date('2026-12-22T08:00:00+07:00'))
await page.reload()
await blk.waitFor()
check('lari dari ringkasan (tanpa rekaman): Cadence "— spm", bukan angka tebakan', /^Cadence — spm 120 140 160 180$/.test(await txt(bar('cad'))) && (await bar('cad').locator('[data-cad-fill]').count()) === 0)
check('HR tanpa rekaman per detik: label Z1–Z5, status "154 bpm · Z4 Ambang" tanpa keterangan tambahan', (await bar('hr').getAttribute('data-hr-labels')) === 'zone' && /^HR rata-rata 154 bpm · Z4 Ambang Z1 Z2 Z3 Z4 Z5$/.test(await txt(bar('hr'))), await txt(bar('hr')))
await section.screenshot({ path: `${outDir}/today-compact-noref.png` })

// 14T: AI Consult = ikon bulat di header (sebelah menu), di semua halaman — tidak lagi tab di tepi kanan
const ai = page.locator('[data-header-icons] [data-ai-consult]')
const ab = await ai.boundingBox()
check('AI Consult: ikon bulat di header, tanpa tab di tepi kanan', /AI Consult/.test(await ai.getAttribute('aria-label')) && Math.abs(ab.width - ab.height) <= 1 && ab.y < 80 && (await page.locator('[data-ai-consult]').count()) === 1, JSON.stringify(ab))
await page.screenshot({ path: `${outDir}/beranda-ai-consult.png` })
await ai.click()
await page.waitForFunction(() => /coach/.test(location.hash))
check('tap AI Consult → halaman Tanya AI; ikon tetap ada di header', (await page.locator('[data-header-icons] [data-ai-consult]').count()) === 1)
check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
