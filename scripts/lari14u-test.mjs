/**
 * Uji end-to-end Phase 14U — halaman Lari lebih rapi (Pixel 7, data sintetis + GPX sintetis):
 * Ringkasan (tab baru bernama "Ringkasan", rekap 3 angka), Riwayat (cari, subjudul durasi · pace · HR,
 * "Hapus semua" pindah ke Setelan), Progres (Performa di atas, subjudul tidak terpotong),
 * Detail lari (jenis lari banner 1 baris, Ringkasan di atas, split 5 km + lihat semua, kartu terlipat, label keyakinan Indonesia).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/lari14u-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/lari14u')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

// ---------- data sintetis (tanpa data pribadi)
const DAY = 86400000
const iso = (ms) => new Date(ms).toISOString().slice(0, 10)
const add = (d, n) => iso(Date.parse(`${d}T00:00:00Z`) + n * DAY)
const monday = (d) => add(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7))
const runs = [] // [date, km]
for (let w = 0; w < 12; w++) {
  const mon = add('2026-09-28', 7 * w)
  if (w === 3) continue // minggu kosong (sakit)
  runs.push([add(mon, 1), 5], [add(mon, 3), 6.4])
  if (w !== 10 && add(mon, 6) <= '2026-12-19') runs.push([add(mon, 6), 10 + w]) // long run Minggu
}
runs.push(['2026-12-13', 10.1]) // lomba 10K (Minggu, mengganti long run minggu ke-11)
runs.push(['2026-12-16', 3], ['2026-12-16', 4]) // lari ganda → 7 km
runs.push(['2026-12-19', 5]) // hari ini
runs.push(['2026-09-20', 21]) // di luar 12 minggu
const inWin = runs.filter(([d]) => d >= '2026-09-28' && d <= '2026-12-19')
const recentDays = new Set(inWin.map(([d]) => d)).size
const recentKm = Math.round(inWin.reduce((s, [, k]) => s + k, 0))

const browser = await chromium.launch()
const errors = []
const open = async (width) => {
  const context = await browser.newContext({ ...devices['Pixel 7'], ...(width ? { viewport: { width, height: 800 } } : {}), deviceScaleFactor: 2, timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
  await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00')) // Sabtu
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
  return { context, page }
}
const workouts = [
  ['w-a', '2026-12-17', 'easy', 6],
  ['w-b', '2026-12-20', 'long', 14],
  ['w-c', '2026-12-22', 'easy', 6],
  ['w-d', '2026-12-23', 'strength', null],
  ['w-e', '2026-12-24', 'quality', 8],
  ['w-f', '2026-12-26', 'easy', 6, 'skipped'],
  ['w-g', '2026-12-27', 'long', 15],
  ['w-h', '2027-01-17', 'race', 5],
].map(([id, date, kind, km, status]) => ({ id, planId: 'pp', date, week: monday(date), phase: 'base', kind, title: kind, distanceKm: km, durationMin: kind === 'strength' ? 20 : null, paceSec: null, effort: 'Santai', description: '', key: kind === 'long', strengthTemplateId: kind === 'strength' ? 'core' : null, status: status ?? 'planned' }))
const seed = (page) =>
  page.evaluate(
    ({ runs, workouts }) =>
      new Promise((res) => {
        const r = indexedDB.open('running-analysis-studio')
        r.onsuccess = () => {
          const db = r.result
          const tx = db.transaction(['activities', 'trainingPlans', 'planWorkouts'], 'readwrite')
          runs.forEach(([date, km], i) => tx.objectStore('activities').put({ id: `pt-${i}`, source: 'strava', dedupeKey: `pt:${i}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`) + i * 1000, date, distanceKm: km, movingSec: Math.round(km * 400), elapsedSec: Math.round(km * 410), elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 1, checkedAt: 1 }))
          tx.objectStore('trainingPlans').put({ id: 'pp', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'r0', name: 'Lomba Desember 10K', date: '2026-12-13', distanceKm: 10, targetSec: 3600, goal: 'pb' }, { id: 'r1', name: 'BTN 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }], settings: { runDays: [1, 3, 5, 6], longRunDay: 0, strengthPerWeek: 2, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: ['2026-12-14'], holds: [] })
          workouts.forEach((w) => tx.objectStore('planWorkouts').put(w))
          tx.oncomplete = () => {
            db.close()
            res()
          }
        }
      }),
    { runs, workouts },
  )


const setSettings = (page, kv) =>
  page.evaluate(
    (kv) =>
      new Promise((res) => {
        const r = indexedDB.open('running-analysis-studio')
        r.onsuccess = () => {
          const db = r.result
          const tx = db.transaction(['settings'], 'readwrite')
          for (const [key, value] of Object.entries(kv)) tx.objectStore('settings').put({ id: key, key, value })
          tx.oncomplete = () => {
            db.close()
            res()
          }
        }
      }),
    kv,
  )


let { context, page } = await open()
await page.goto(`${BASE}/`)
await page.waitForTimeout(800)
await seed(page)

// 1) Ringkasan
await page.goto(`${BASE}/#runs`)
await page.reload()
await page.locator('[data-recap-headline]').waitFor()
await page.waitForTimeout(500)
const nav = page.locator('nav[aria-label="Bagian lari"]')
const labels = await nav.locator('a').evaluateAll((els) => els.map((e) => ({ t: e.textContent.trim(), clip: e.scrollWidth > e.clientWidth + 1 })))
check('tab pertama bernama "Ringkasan", semua tab tidak terpotong', labels[0].t === 'Ringkasan' && labels.every((l) => !l.clip), JSON.stringify(labels))
const imp = page.locator('[data-import-open]')
check('tombol Import jadi ikon + (label aksesibilitas tetap "Import")', (await imp.getAttribute('aria-label')) === 'Import' && (await imp.innerText()).trim() === '')
const strip = await page.locator('[data-recap-strip]').innerText()
check('rekap minggu ini 3 angka: km, sesi program, lari tambahan', /km/.test(strip) && /sesi program/.test(strip) && /lari tambahan/.test(strip), strip.replace(/\n/g, ' '))
check('bar porsi santai/sedang/keras tidak di tab Ringkasan (ada di detail)', (await page.locator('[data-recap-mix]').count()) === 0)
await page.locator('[data-recap-more]').click()
check('"Lihat detail" membuka volume & porsi', (await page.locator('[data-recap-km]').count()) === 1 && (await page.locator('[data-recap-strip]').count()) === 0)
await page.locator('[data-recap-more]').click()
const hRing = await page.evaluate(() => document.documentElement.scrollHeight)
check('tab Ringkasan lebih pendek (< 1000 px; sebelumnya 1026)', hRing < 1000, `${hRing} px`)
await page.screenshot({ path: `${outDir}/01-ringkasan.png`, fullPage: true })

// 2) Riwayat
await page.goto(`${BASE}/#runs/history`)
await page.locator('[data-activity]').first().waitFor()
const firstRow = page.locator('[data-history] [data-activity]').first()
const meta = await firstRow.locator('[data-run-meta]').innerText()
const title = await firstRow.locator('a > span:nth-child(2) > span').first().innerText()
check('subjudul tidak mengulang km judul: durasi · pace', /km/.test(title) && !/\bkm\b(?! *\/)/.test(meta.replace('/km', '')) && /^\d+:\d\d · \d+:\d\d \/km$/.test(meta), `${title} | ${meta}`)
check('subjudul durasi 5 km = 33:20 (movingSec)', meta.startsWith('33:20'), meta)
check('tidak ada tombol "Hapus semua" di bawah daftar', (await page.getByRole('button', { name: 'Hapus semua' }).count()) === 0)
await page.locator('[data-history-search]').fill('13 des')
await page.waitForTimeout(300)
const found = await page.locator('[data-history] [data-activity]').count()
check('cari "13 des" → 1 lari', found === 1, `${found}`)
await page.locator('[data-history-search]').fill('november')
await page.waitForTimeout(300)
const months = await page.locator('[data-history] [data-month]').evaluateAll((els) => els.map((e) => e.getAttribute('data-month')))
check('cari "november" → hanya November 2026, bulan hasil terbuka', JSON.stringify(months) === '["2026-11"]' && (await page.locator('[data-month="2026-11"]').evaluate((d) => d.open)), months.join(','))
await page.locator('[data-history-search]').fill('zzz')
await page.waitForTimeout(300)
check('tanpa hasil → pesan jelas', /Tidak ada lari yang cocok dengan "zzz"/.test(await page.locator('[data-history-empty]').innerText()))
await page.locator('[data-history-search]').fill('')
await page.screenshot({ path: `${outDir}/02-riwayat.png` })
await page.locator('[data-history-clear-link]').click()
await page.waitForFunction(() => location.hash === '#settings/hapus')
await page.locator('[data-clear-runs]').waitFor()
check('tautan → Setelan › Hapus data, tombol "Hapus riwayat lari saja (N)"', /Hapus riwayat lari saja \(\d+\)/.test(await page.locator('[data-clear-runs]').innerText()))
await page.waitForTimeout(400)
const inView = await page.locator('[data-setting-fold="hapus"]').evaluate((el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 })
check('#settings/hapus langsung menggulir ke Hapus data', inView)

// 3) Progres
await page.goto(`${BASE}/#runs/progress`)
await page.locator('[data-progress-menu]').waitFor()
await page.waitForTimeout(500)
const groups = await page.locator('[data-progress-group]').evaluateAll((els) => els.map((e) => e.getAttribute('data-progress-group')))
check('urutan grup: Performa → Fisiologi → Volume → Bagikan', JSON.stringify(groups) === JSON.stringify(['Performa', 'Fisiologi & beban', 'Volume & kebiasaan', 'Bagikan & target']), groups.join(' | '))
check('Target vs real di Performa', (await page.locator('[data-progress-group="Performa"] [data-progress-tile="target"]').count()) === 1)
const cut = await page.locator('[data-progress-tile] span.truncate').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))
check('subjudul ubin tidak terpotong', cut.length === 0, cut.join(' | '))
await page.screenshot({ path: `${outDir}/03-progres.png`, fullPage: true })

// 4) Detail lari dari GPX sintetis
await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/gpx/zepp-long-run.gpx')])
await page.locator('[data-import-report]').waitFor()
await page.goto(`${BASE}/#runs/history/pending`)
await page.locator('[data-activity][data-has-stream]').first().getByRole('link').click()
await page.locator('[data-run-summary]').waitFor()
await page.waitForTimeout(500)
const banner = page.locator('[data-run-type-banner]')
check('jenis lari belum dikonfirmasi → banner 1 baris (saran Progresif + Konfirmasi + Ganti)', (await banner.count()) === 1 && /Progresif/.test(await banner.innerText()) && (await banner.locator('[data-confirm-run-type]').isVisible()) && (await banner.locator('[data-change-run-type]').isVisible()))
const bh = await banner.evaluate((e) => e.getBoundingClientRect().height)
check('banner pendek (≤ 90 px; kartu lama 184 px)', bh <= 90, `${Math.round(bh)} px`)
const ySum = await page.locator('[data-run-summary]').evaluate((e) => e.getBoundingClientRect().top + scrollY)
check('Ringkasan (jarak, pace, waktu, HR) terlihat di layar pertama', ySum < 420, `y=${Math.round(ySum)}`)
const order = await page.evaluate(() => { const s = document.querySelector('[data-run-summary]'); const f = document.querySelector('[data-run-feel], [data-feel-card], [data-journal-quick]'); return f ? s.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING : 4 })
check('Ringkasan di atas kartu isian rasa lari', order !== 0)
const badges = await page.locator('[data-run-detail] [data-confidence]').allInnerTexts()
check('label keyakinan Indonesia (Tinggi/Sedang/Rendah), tanpa "High"', badges.length >= 2 && badges.every((t) => /^(Tinggi|Sedang|Rendah|Kurang data)$/.test(t)) && !/\bHigh\b/.test(await page.locator('[data-run-detail]').innerText()), badges.join(','))
const visRows = () => page.locator('[data-splits] tbody tr:visible').count()
check('split: 5 km pertama tampil', (await visRows()) === 5)
await page.locator('[data-splits-more]').click()
check('"Lihat 5 km lainnya" → 10 km tampil', (await visRows()) === 10)
await page.locator('[data-splits-more]').click()
const folds = await page.locator('[data-fold]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-fold'), open: e.open, hint: e.querySelector('summary').innerText.replace(/\n/g, ' ') })))
check('Pola usaha & Kualitas data terlipat, ringkasan 1 baris di judul', folds.length === 2 && folds.every((f) => !f.open) && /negative split/.test(folds[0].hint) && /Tinggi/.test(folds[1].hint), JSON.stringify(folds))
const hDet = await page.evaluate(() => document.documentElement.scrollHeight)
check('detail lari lebih pendek (< 2100 px; sebelumnya ±2760)', hDet < 2100, `${hDet} px`)
await page.screenshot({ path: `${outDir}/04-detail.png`, fullPage: true })
await page.locator('[data-fold="effort"] summary').click()
check('Pola usaha bisa dibuka', /Decoupling/.test(await page.locator('[data-fold="effort"]').innerText()))
await page.locator('[data-run-type-more] summary').click()
check('alasan saran bisa dibuka, pace tanpa ":60"', /6:00 → 6:00/.test(await page.locator('[data-run-type-reasons]').innerText()) && !/:60\b/.test(await page.locator('[data-run-type-reasons]').innerText()))
await page.locator('[data-confirm-run-type]').click()
await page.locator('[data-run-type-compact]').waitFor()
check('Konfirmasi → baris ringkas "Jenis: Progresif ✓"', /Progresif/.test(await page.locator('[data-run-type-compact]').innerText()))

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
