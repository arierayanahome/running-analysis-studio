/**
 * Uji end-to-end Phase 9A (Beranda ringkas) — viewport 412×876 (area aplikasi HP Android), jam dipatok 17 Des 2026 07:00 WIB.
 * Data sintetis saja (nama "Budi Santoso", lari & badminton buatan) — tidak ada data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`.
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/compact-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync } from 'node:fs'

const { chromium } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/compact'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

// ---- CSV Strava sintetis: lari Sep–Des + 2 badminton + 1 sepeda
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const rows = ['Activity ID,Activity Date,Activity Name,Activity Type,Elapsed Time,Distance,Max Heart Rate,Moving Time,Distance,Average Heart Rate']
let id = 17000000000
const add = (iso, name, type, sec, km, avgHr = '', maxHr = '') => {
  const [y, m, d] = iso.split('-').map(Number)
  rows.push(`${++id},"${MON[m - 1]} ${d}, ${y}, 12:00:00 AM",${name},${type},${sec},${km},${maxHr},${sec},${km * 1000},${avgHr}`)
}
for (let t = Date.UTC(2026, 8, 1); t <= Date.UTC(2026, 11, 16); t += 86_400_000) {
  const d = new Date(t)
  const iso = d.toISOString().slice(0, 10)
  const dow = d.getUTCDay()
  if (iso === '2026-12-12') add(iso, 'Tempo 5K', 'Run', 1720, 5, 174, 186)
  else if (dow === 1 || dow === 3) add(iso, 'Easy run', 'Run', 2700, 6, 140, 160)
  else if (dow === 6) add(iso, 'Long run', 'Run', 5400, 11, 145, 165)
}
add('2026-12-04', 'Badminton malam', 'Badminton', 5400, 0)
add('2026-12-10', 'Badminton', 'Badminton', 3600, 0)
add('2026-12-06', 'Gowes', 'Ride', 3600, 20)
const csv = rows.join('\n')

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 412, height: 876 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-17T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

// 1) Kosong: sapaan bawaan, total "—", tanpa insight karangan
await page.goto(`${BASE}/`)
await page.locator('[data-home-greeting]').waitFor()
check('kosong: sapaan "Hi, Pelari" & total —', /Hi, Pelari/.test(await page.locator('[data-home-greeting]').innerText()) && /—/.test(await page.locator('[data-home-totals]').innerText()))
check('kosong: ikon insight tanpa angka', (await page.locator('[data-insight-count]').count()) === 0)
check('kosong: ikon kesiapan "belum diisi" (hati + titik)', (await page.locator('[data-readiness-icon="todo"]').count()) === 1)

// 2) Nama di Setelan
await tapMenu(page, '[data-settings-link]')
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-profile-name]').fill('  Budi   Santoso ')
await page.locator('[data-profile-save]').click()
await page.locator('[data-profile-saved]').waitFor()
check('setelan: nama dirapikan & tersimpan', (await page.locator('[data-profile-form]').innerText()).includes('Hi, Budi Santoso'))

// 3) Import CSV: lari + badminton
await page.goto(`${BASE}/#runs/import`)
await page.getByTestId('activity-input').setInputFiles({ name: 'activities.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
await page.locator('[data-import-report]').waitFor()
const rep = await page.locator('[data-import-report]').innerText()
check('import: 2 badminton disimpan untuk kalender, sepeda dilewati', /2\s*sesi badminton/.test(rep) && /1 aktivitas non-lari dilewati/.test(rep), rep.replace(/\n/g, ' | '))

// 4) Suntik: program + lomba, check-in 8 hari (Zepp), strength
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['trainingPlans', 'planWorkouts', 'checkins', 'strengthSessions'], 'readwrite')
    tx.objectStore('trainingPlans').put({ id: 'p9a', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'r-btn', name: 'BTN Run', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }, { id: 'r-jim', name: 'JIM 10K', date: '2027-06-12', distanceKm: 10, targetSec: 3600, goal: 'pb' }], settings: { runDays: [0, 2, 5], longRunDay: 5, strengthPerWeek: 2, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 22, longestKm: 11, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
    const w = (id, date, kind, title, km) => tx.objectStore('planWorkouts').put({ id, planId: 'p9a', date, week: '2026-12-14', phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: null, effort: 'santai, masih bisa ngobrol', description: '', key: kind !== 'easy', strengthTemplateId: null, status: 'planned' })
    w('w1', '2026-12-17', 'easy', 'Easy run', 6)
    w('w2', '2026-12-19', 'long', 'Long run', 12)
    w('w3', '2026-12-21', 'easy', 'Easy run', 6)
    w('w4', '2026-12-23', 'quality', 'Tempo', 7)
    const ci = (date, o) => tx.objectStore('checkins').put({ id: `checkin-${date}`, date, sleepHours: 7, sleepQuality: null, fatigue: null, soreness: null, pain: [], notes: '', createdAt: 1, updatedAt: Date.parse(`${date}T05:54:00+07:00`), hrv: 54, rhr: 53, zeppFatigue: 40, zeppFitness: 46, ...o })
    for (let d = 10; d <= 16; d++) ci(`2026-12-${d}`, {})
    ci('2026-12-17', { sleepHours: 6.3, hrv: 45, rhr: 58, zeppFatigue: 43, zeppFitness: 47 })
    const s = (id, date) => tx.objectStore('strengthSessions').put({ id, date, startedAt: Date.parse(`${date}T18:00:00+07:00`), finishedAt: Date.parse(`${date}T18:40:00+07:00`), templateId: null, name: 'Full body', entries: [], rpe: 6, notes: '' })
    s('s1', '2026-12-03')
    s('s2', '2026-12-16')
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.goto(`${BASE}/#dashboard`)
await page.reload()
await page.locator('[data-home-readiness="done"]').waitFor()

// 5) Header
check('header: sapaan nama', (await page.locator('[data-home-greeting]').innerText()).includes('Hi, Budi Santoso'))
// Paket R: rencana hari ini/besok pindah ke kartu Hari ini; header selalu total lari
check('header: total lari (rencana ada di kartu Hari ini)', (await page.locator('[data-home-next]').count()) === 0 && /hari lari/.test(await page.locator('[data-home-totals]').innerText()), await page.locator('[data-home-totals]').innerText())
check('header: ikon check-in ✓ (sudah diisi)', (await page.locator('[data-checkin-icon="done"]').count()) === 1)
const nIns = await page.locator('[data-insight-icon]').getAttribute('data-insight-icon')
check('header: angka perlu perhatian di baris menu', Number(nIns) === 0 ? (await page.locator('[data-insight-count]').count()) === 0 : (await page.locator('[data-insight-count]').innerText()) === nIns, nIns)
check('Beranda: daftar insight tidak lagi di halaman', (await page.locator('[data-home-insights]').count()) === 0)
await tapMenu(page, '[data-insight-icon]')
await page.locator('[data-insight-sheet]').waitFor()
check('popup insight: kartu perlu perhatian = angka badge', String(await page.locator('[data-insight-sheet] [data-insight][data-tone="warn"]:not([data-reminder])').count()) === nIns && (await page.locator('[data-insight-sheet] [data-insight]').count()) > 0)
await page.screenshot({ path: `${outDir}/popup-insight.png` })
await page.keyboard.press('Escape')

// 6) Kesiapan pagi: ikon status di header → popup detail
check('ikon kesiapan: segitiga "ada yang beda" (warn)', (await page.locator('[data-readiness-icon="warn"]').count()) === 1 && /beda dari biasanya/.test(await page.locator('[data-readiness-icon]').getAttribute('aria-label')))
check('Beranda: kartu kesiapan tidak lagi di halaman', (await page.locator('section[data-home-readiness]').count()) === 0)
await tapMenu(page, '[data-readiness-icon]')
const rd = page.locator('[data-readiness-sheet]')
await rd.waitFor()
const val = async (k) => (await rd.locator(`[data-readiness="${k}"]`).innerText()).replace(/\n/g, ' ')
check('kesiapan: 5 angka urut Zepp', (await rd.locator('[data-readiness]').evaluateAll((e) => e.map((x) => x.getAttribute('data-readiness')).join(','))) === 'sleep,hrv,rhr,zeppFatigue,zeppFitness')
check('kesiapan: tidur 6:18 ↓42m', /6:18/.test(await val('sleep')) && /↓42m/.test(await val('sleep')), await val('sleep'))
check('kesiapan: HRV 45 ↓17% (tidak biasa)', /45/.test(await val('hrv')) && /↓17%/.test(await val('hrv')) && (await rd.locator('[data-readiness="hrv"]').getAttribute('data-unusual')) === '1', await val('hrv'))
check('kesiapan: RHR 58 ↑5 (tidak biasa)', /58/.test(await val('rhr')) && /↑5/.test(await val('rhr')) && (await rd.locator('[data-readiness="rhr"]').getAttribute('data-unusual')) === '1')
check('kesiapan: angka Zepp tidak ditandai', (await rd.locator('[data-readiness="zeppFatigue"]').getAttribute('data-unusual')) === '0' && /43/.test(await val('zeppFatigue')))
const st = rd.locator('[data-readiness-status]')
check('kesiapan: status aturan terbuka, keyakinan tinggi', (await st.getAttribute('data-readiness-status')) === 'warn' && /HRV turun & RHR naik/.test(await st.innerText()) && (await st.getAttribute('data-confidence')) === 'high', await st.innerText())
check('kesiapan: tanpa skor gabungan', !/skor[^ ]* [0-9]|score|\/100/i.test((await rd.innerText()).replace('tanpa skor gabungan', '')))
await page.screenshot({ path: `${outDir}/popup-kesiapan.png` })
await page.keyboard.press('Escape')
await rd.waitFor({ state: 'detached' })

// 7) Prediksi 4 jarak
const tile = (k) => page.locator(`[data-tile="${k}"]`)
check('prediksi: 5K & 10K ada angka, 5K jarak lomba berikutnya', /\d+:\d{2}/.test(await tile('5K').locator('[data-tile-time]').innerText()) && (await tile('5K').getAttribute('data-next')) === '1' && /\d+:\d{2}/.test(await tile('10K').locator('[data-tile-time]').innerText()))
check('prediksi: 5K dari tempo → keyakinan tinggi & sesuai target 30:00', (await tile('5K').locator('[data-tile-confidence]').getAttribute('data-tile-confidence')) === 'high' && /sesuai target/.test(await tile('5K').innerText()), await tile('5K').innerText())
check('prediksi: 21K & 42K terkunci tanpa angka', (await tile('21K').getAttribute('data-locked')) === '1' && (await tile('21K').locator('[data-tile-time]').innerText()) === '—' && /≥15km/.test(await tile('21K').innerText()) && /≥28km/.test(await tile('42K').innerText()))

// 8) Kalender titik
const cal = page.locator('[data-calendar="2026-12"]')
check('kalender: 31 titik Desember, minggu mulai Senin (1 Des = Selasa)', (await cal.locator('[data-day]').count()) === 31)
check('kalender: lari hijau, badminton biru, lari+strength terbelah', (await cal.locator('[data-day="2026-12-14"]').getAttribute('data-kinds')) === 'run' && (await cal.locator('[data-day="2026-12-04"]').getAttribute('data-kinds')) === 'badminton' && (await cal.locator('[data-day="2026-12-16"]').getAttribute('data-kinds')) === 'run,strength')
check('kalender: rencana ke depan = outline; hari ini bercincin', (await cal.locator('[data-day="2026-12-19"]').getAttribute('data-planned')) === '1' && (await cal.locator('[data-day="2026-12-17"] [data-today]').count()) === 1)
check('kalender: tanpa baris hitungan lari/keras/beban (10I), legenda warna tetap', (await page.locator('[data-cal-counts]').count()) === 0 && (await page.locator('[data-cal-legend]').count()) === 1)
check('kalender: hari badminton berikon kok', (await cal.locator('[data-day="2026-12-04"] [data-shuttle]').count()) === 1 && (await cal.locator('[data-day="2026-12-14"] [data-shuttle]').count()) === 0)

// 9) Satu layar: header → minggu ini muat di 876 px dikurangi nav bawah
const fit = await page.evaluate(() => {
  const nav = document.querySelector('nav[aria-label="Navigasi utama"]').getBoundingClientRect().top
  const q = (s) => document.querySelector(s)?.getBoundingClientRect()
  return { nav, race: q('[data-home-race]')?.bottom, tiles: q('[data-race-tiles]')?.bottom, ready: q('[data-home-readiness]')?.bottom, cal: q('[data-cal-legend]')?.bottom, today: q('[data-today-card]')?.bottom, todayHead: q('[data-today-card] [data-actual-head]')?.bottom ?? q('[data-today-card] h2, [data-today-card] h3')?.bottom, week: q('[data-home-week]')?.top }
})
const weekKmBefore = await page.locator('[data-week-km]').innerText()
// 11N: jarak antarbaris bar Latihan hari ini dilonggarkan atas permintaan (label skala cadence 11K + jarak Jarak→Cadence),
// jadi kartu itu boleh sedikit lewat layar pertama — judul sesinya tetap harus terlihat
// Paket R: Hari ini paling atas, lalu Status lomba & prediksi; kalender boleh di layar ke-2
check('layar pertama: Hari ini (paling atas), lomba & prediksi muat', fit.todayHead !== undefined && fit.today !== undefined && fit.today <= fit.race && fit.race <= fit.nav && fit.tiles <= fit.nav, JSON.stringify(fit))
// 10J: header besar di atas; setelah header mengecil (scroll sejauh data-collapse) kartu Volume lari mulai terlihat
const weekTop = await page.evaluate(async () => {
  window.scrollTo(0, Number(document.querySelector('[data-app-header]').dataset.collapse))
  await new Promise((r) => setTimeout(r, 200))
  return document.querySelector('[data-home-week]')?.getBoundingClientRect().top
})
// 10S: kartu Latihan hari ini kini selalu memakai format ringkas + bar (juga sebelum lari) sehingga lebih tinggi;
// yang dijaga: setelah header mengecil kartu Latihan hari ini muat utuh (Volume lari menyusul di bawahnya).
// 14A: switch Ringkas | Lengkap ditambahkan di atas Beranda — tingginya (+ jarak) dikurangkan, isi Lengkap sendiri tidak boleh bertambah
const switchH = await page.evaluate(() => { const r = document.querySelector('[data-view-switch="Beranda"]')?.getBoundingClientRect(); return r ? r.height + 10 : 0 })
const todayBottom = await page.evaluate(() => document.querySelector('[data-today-card]')?.getBoundingClientRect().bottom) - switchH
check('setelah header mengecil: kartu Latihan hari ini muat utuh di atas navigasi', todayBottom < fit.nav && weekTop !== undefined, `today bottom ${Math.round(todayBottom)} / week top ${Math.round(weekTop)} / nav ${Math.round(fit.nav)}`)
await page.evaluate(() => window.scrollTo(0, 0))
await page.screenshot({ path: `${outDir}/beranda-9a.png` })
check('grafik progres tetap ada di bawah', (await page.locator('[data-home-card="volume"] [data-volume-bar]').count()) === 12 && (await page.locator('[data-home-card="volume"] [data-home-fitness]').count()) === 1)
await page.screenshot({ path: `${outDir}/beranda-9a-full.png`, fullPage: true })

// 10) Catat badminton lewat aksi cepat ＋ (10I: form tidak lagi di popup hari), lalu ketuk hari → detail
await page.locator('[data-cal-add-badminton]').click()
await page.locator('[data-badminton-form]').waitFor()
await page.locator('[data-badminton-date]').fill('2026-12-16')
await page.locator('[data-badminton-minutes]').fill('75')
await page.locator('[data-badminton-save]').click()
await page.locator('[data-badminton-saved]').waitFor()
await page.keyboard.press('Escape')
await page.locator('[data-badminton-form]').waitFor({ state: 'detached' })
await cal.locator('[data-day="2026-12-16"]').click()
await page.locator('[data-day-sheet="2026-12-16"]').waitFor()
check('detail hari: lari + strength, tanpa form badminton', (await page.locator('[data-day-item="run"]').count()) === 1 && (await page.locator('[data-day-item="strength"]').count()) === 1 && (await page.locator('[data-day-sheet] [data-badminton-form]').count()) === 0)
check('catat badminton manual → item muncul', (await page.locator('[data-day-item="badminton"]').count()) === 1 && /75 mnt · dicatat manual/.test(await page.locator('[data-day-item="badminton"]').innerText()))
await page.screenshot({ path: `${outDir}/detail-hari.png` })
await page.keyboard.press('Escape')
check('kalender: 16 Des jadi 3 jenis (titik terbelah)', (await cal.locator('[data-day="2026-12-16"]').getAttribute('data-kinds')) === 'run,badminton,strength')
// 11N: header berisi latihan berikutnya (ada program) — km lari dibaca dari kartu Volume
check('badminton tidak menambah km lari', (await page.locator('[data-week-km]').innerText()) === weekKmBefore, weekKmBefore)
await cal.locator('[data-day="2026-12-16"]').click()
await page.locator('[data-cross-delete]').click()
await page.locator('[data-day-item="badminton"]').waitFor({ state: 'detached' })
await page.keyboard.press('Escape')
check('hapus badminton manual', (await cal.locator('[data-day="2026-12-16"]').getAttribute('data-kinds')) === 'run,strength')
await page.locator('[data-cal-nav="-1"]').click()
check('navigasi bulan ‹ → November', (await page.locator('[data-calendar="2026-11"]').count()) === 1)

// 11) Aksi cepat: catat badminton hari ini
await page.locator('[data-cal-add-badminton]').click()
await page.locator('[data-badminton-form]').waitFor()
check('aksi cepat ＋ → sheet catat badminton, tanggal hari ini', (await page.locator('[data-badminton-date]').inputValue()) === '2026-12-17')
await page.keyboard.press('Escape')

// 12) Ikon kesiapan → Ubah check-in → form Zepp terisi, urutan Core metrics
await tapMenu(page, '[data-checkin-icon]')
await page.locator('[data-checkin-open]').click()
await page.locator('[data-checkin-zepp]').waitFor()
// 0.11.43: lama tidur = kolom jam + kolom menit
const fields = await page.locator('[data-checkin-field]').evaluateAll((e) => e.map((x) => `${x.getAttribute('data-checkin-field')}=${x.value}${x.dataset.entry === 'sleepH' ? `:${document.querySelector('[data-checkin-sleep-min]').value}` : ''}`).join(','))
check('form check-in: urutan & nilai dari Zepp', fields === 'sleepHours=6:18,hrv=45,rhr=58,zeppFatigue=43,zeppFitness=47', fields)
await page.locator('[data-checkin-field="rhr"]').fill('300')
await page.locator('[data-checkin-form] button[type=submit]').click()
check('form check-in: RHR di luar batas ditolak', /Resting heart rate: Isi 25–130/.test(await page.locator('[data-checkin-form]').innerText()))
await page.locator('[data-checkin-field="rhr"]').fill('55')
await page.locator('[data-checkin-form] button[type=submit]').click()
await page.locator('[data-checkin-form]').waitFor({ state: 'detached' })
await tapMenu(page, '[data-readiness-icon]')
await rd.waitFor()
check('simpan → status kesiapan diperbarui (RHR tidak lagi tidak biasa)', (await rd.locator('[data-readiness="rhr"]').getAttribute('data-unusual')) === '0' && /HRV turun/.test(await st.innerText()))
await page.locator('[data-checkin-open]').click()
await page.locator('[data-checkin-zepp]').waitFor()
await page.screenshot({ path: `${outDir}/form-checkin.png` })
await page.locator('[data-checkin-field="hrv"]').fill('54')
await page.locator('[data-checkin-form] button[type=submit]').click()
await page.locator('[data-checkin-form]').waitFor({ state: 'detached' })
await page.locator('[data-readiness-icon="ok"]').waitFor({ state: 'attached', timeout: 5000 }).catch(() => {})
check('semua dalam kisaran biasanya → ikon lingkaran centang hijau', (await page.locator('[data-readiness-icon="ok"]').count()) === 1 && /kisaran biasanya/.test(await page.locator('[data-readiness-icon]').getAttribute('aria-label')), await page.locator('[data-readiness-icon]').getAttribute('data-readiness-icon'))
await page.screenshot({ path: `${outDir}/header-ok.png`, clip: { x: 0, y: 0, width: 412, height: 80 } })

// 13) Tab lain ringkas: judul halaman tidak memakan banyak tinggi
for (const [hash, name] of [['#runs', 'Lari'], ['#training', 'Latihan'], ['#history', 'Video']]) {
  await page.goto(`${BASE}/${hash}`)
  await page.getByRole('heading', { level: 1 }).first().waitFor()
  // 10D: header global (sapaan) di atas + judul halaman kecil; total keduanya tetap ringkas
  const h = await page.getByRole('heading', { level: 1 }).first().evaluate((e) => e.closest('header').getBoundingClientRect().bottom)
  // 10J: header global besar di atas (±155 px, mengecil saat scroll) + judul halaman kecil
  check(`tab ${name}: header global + judul ringkas (≤ 220 px)`, h <= 220, `${Math.round(h)} px`)
  await page.screenshot({ path: `${outDir}/tab-${name.toLowerCase()}.png` })
}

check('tanpa galat konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
