/**
 * Uji end-to-end Phase 12B: asesmen coach & program berbasis tujuan — Pixel 7.
 * Data sintetis: riwayat lari, umur 41, satu cedera aktif, PAR-Q semua Tidak. Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ux12b-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/ux12b'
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

async function open(clock, viewport) {
  const page = await context.newPage()
  if (viewport) await page.setViewportSize(viewport)
  await page.clock.setFixedTime(new Date(clock))
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
  await page.goto(`${BASE}/`)
  await page.locator('[data-home-readiness]').waitFor()
  return page
}

const idb = (page, fn, arg) => page.evaluate(
  ([src, arg]) => new Promise((res) => {
    const r = indexedDB.open('running-analysis-studio')
    r.onsuccess = () => {
      const db = r.result
      const f = new Function('db', 'arg', 'res', src)
      f(db, arg, (v) => { db.close(); res(v) })
    }
  }),
  [fn, arg],
)
const table = (page, name) => idb(page, `const q = db.transaction(arg).objectStore(arg).getAll(); q.onsuccess = () => res(q.result)`, name)

/** lari sintetis: [id, date, type, km, pace, hr] */
const seedRuns = (page, runs) => idb(page, `
  const tx = db.transaction(['activities', 'activityStreams'], 'readwrite')
  for (const [id, date, type, km, pace, h] of arg) {
    const t = [0], d = [0], hr = [h], moving = [true]
    const n = Math.round(km * pace)
    for (let k = 0; k < n; k++) { t.push(t.at(-1) + 1); d.push(d.at(-1) + 1000 / pace); hr.push(h); moving.push(true) }
    const startTime = Date.parse(date + 'T06:00:00+07:00')
    tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: id, name: 'Lari ' + date, sport: 'run', sportRaw: 'running', startTime, date, distanceKm: Math.round(d.at(-1)) / 1000, movingSec: t.at(-1), elapsedSec: t.at(-1) + 15, elevationGainM: 0, avgHr: h, maxHr: h + 10, importedAt: 1, runType: type ? { type, confirmedAt: 1 } : undefined })
    tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: id + '.gpx', startTime, t, d, moving, ele: null, hr, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
  }
  tx.oncomplete = () => res()`, runs)


const page = await open('2026-12-21T07:00:00+07:00')
const runs = []
for (let w = 0; w < 6; w++) {
  const day = (n) => new Date(Date.parse('2026-11-09T00:00:00Z') + (w * 7 + n) * 86_400_000).toISOString().slice(0, 10)
  runs.push([`e1-${w}`, day(1), 'easy', 6, 420, 140], [`e2-${w}`, day(3), 'easy', 5, 420, 141], [`l-${w}`, day(6), 'long', 9, 430, 144])
}
runs.push(['tt', '2026-12-13', 'race', 5, 330, 172])
await seedRuns(page, runs)
await idb(page, `
  const tx = db.transaction(['settings', 'injuries', 'parq'], 'readwrite')
  tx.objectStore('settings').put({ id: 'profileBody', key: 'profileBody', value: { birthDate: '1985-06-01', sex: 'L' } })
  tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 185, restHr: 55, lthr: null, lthrFrom: null, zeppVo2: null, zeppLt: null, ltSource: 'zepp', zonesManual: null } })
  tx.objectStore('injuries').put({ id: 'inj1', area: 'knee', side: 'R', label: 'Lutut kanan', startDate: '2026-12-10', recoveredDate: null, notes: '', createdAt: 1, updatedAt: 1 })
  tx.objectStore('parq').put({ id: 'pq1', date: '2026-06-01', answers: [false, false, false, false, false, false, false], createdAt: 1 })
  tx.oncomplete = () => res()`)
await page.reload()
const form = () => page.locator('[data-plan-form]')
const step = (n) => page.locator(`[data-plan-step-tab="${n}"]`).click()
const shot = (n) => page.screenshot({ path: `${outDir}/${n}.png`, fullPage: true })

await page.goto(`${BASE}/#training/plan`)
await page.locator('[data-plan-start]').click()
await form().waitFor()
check('wizard 5 langkah', (await page.locator('[data-plan-step-tab]').count()) === 5)
check('tujuan default: lomba (kartu lomba tampil)', (await page.locator('[data-goal-kind="race"]').getAttribute('aria-checked')) === 'true' && (await page.getByLabel('Tanggal lomba 1').count()) === 1)
await page.locator('[data-goal-kind="pace"]').click()
check('tujuan pace: kartu lomba hilang, isian jarak & pace tampil', (await page.getByLabel('Tanggal lomba 1').count()) === 0 && (await page.getByLabel('Target pace').count()) === 1)
check('saran pace dari VDOT tampil', /Setara kemampuan sekarang/.test(await form().innerText()))
await page.getByLabel('Target pace').fill('4:30')
await page.getByLabel('Lama program').selectOption('12')
check('tanggal uji akhir = Minggu minggu ke-12', /14 Mar 2027|14 Maret 2027/.test(await page.locator('[data-goal-end]').innerText()), await page.locator('[data-goal-end]').innerText())
await page.locator('[data-goal-companion="hr"]').click()
await page.getByLabel('HR pendamping').fill('148')
await shot('01-tujuan')
await page.locator('[data-plan-next]').click()
check('langkah 2: saran coach hari lari', /Saran coach: \d hari/.test(await page.locator('[data-days-suggest]').innerText()), await page.locator('[data-days-suggest]').innerText())
await page.getByLabel('Waktu luang hari kerja').selectOption('45')
await page.locator('[data-plan-next]').click()
await page.locator('[data-facts]').waitFor()
const facts = await page.locator('[data-facts]').innerText()
check('langkah 3: data riwayat (VDOT, zona, cedera, PAR-Q, umur)', /VDOT sekarang\s+\d/.test(facts) && /Lutut kanan/.test(facts) && /semua Tidak/.test(facts) && /41 th/.test(facts) && /Z2\)\s+\d+–\d+ bpm/.test(facts), facts.replace(/\n/g, ' | '))
await page.locator('[data-plan-next]').click()
await page.getByRole('button', { name: 'Dumbel' }).click()
await page.getByLabel('Akses gym').check()
check('langkah 4: template strength otomatis dari alat (gym → Barbel)', /Barbel/.test(await page.locator('[data-strength-auto]').innerText()))
check('pola 40+ otomatis → minggu ringan tiap 3 minggu terkunci', /Pola 40\+/.test(await form().innerText()))
await page.locator('[data-plan-next]').click()
await page.locator('[data-coach-notes]').waitFor()
check('cek coach: pola 40+ & mode hati-hati tercentang otomatis', (await page.getByLabel('Pola 40+ (Road to 40)').isChecked()) && (await page.getByLabel('Mulai hati-hati').isChecked()))
check('cek coach: catatan cedera', (await page.locator('[data-coach-note="injury"]').count()) === 1)
const paceNote = page.locator('[data-coach-note="pace"]')
check('cek coach: target 4:30 terlalu jauh + tombol saran', (await paceNote.getAttribute('data-tone')) === 'warn' && (await page.locator('[data-coach-fix="pace"]').count()) === 1, (await paceNote.innerText()).slice(0, 160))
await shot('02-coach')
await page.locator('[data-coach-fix="pace"]').click()
check('saran dipakai → catatan pace jadi realistis', (await page.locator('[data-coach-note="pace"]').getAttribute('data-tone')) === 'ok')
await page.locator('[data-intensity="hr"]').click()
check('mode HR → catatan panduan HR', (await page.locator('[data-coach-note="hr-mode"]').count()) === 1)
check('program pertama: tanpa pilihan arsip/hapus', (await page.locator('[data-old-plan]').count()) === 0)
await page.locator('[data-plan-preview]').waitFor()
await page.getByRole('button', { name: 'Simpan program' }).click()
await page.locator('[data-plan-view]').waitFor()

const plans = await table(page, 'trainingPlans')
const g = plans[0]?.goal
check('tersimpan dengan tujuan pace + pendamping HR', g?.kind === 'pace' && g.distanceKm === 5 && g.targetPaceSec > 270 && g.companion?.kind === 'hr' && g.companion.hr === 148, JSON.stringify(g && { kind: g.kind, pace: g.targetPaceSec, comp: g.companion }))
check('40+: minggu ringan tiap 3 minggu', plans[0].settings.recoveryEvery === 3 && g.masters === true)
const wos = await table(page, 'planWorkouts')
const first3 = new Set(['2026-12-21', '2026-12-28', '2027-01-04'])
check('hati-hati: 3 minggu awal tanpa sesi berat, easy run-walk', wos.filter((w) => first3.has(w.week)).every((w) => w.kind !== 'quality' && w.kind !== 'strides') && wos.some((w) => first3.has(w.week) && /^Run-walk/.test(w.description)))
check('checkpoint tiap 4 minggu', wos.filter((w) => w.title.startsWith('Checkpoint')).length >= 2)
check('uji akhir di 14 Mar 2027', wos.some((w) => w.date === '2027-03-14' && /^Uji akhir/.test(w.title)))
check('mode HR: easy punya target HR', wos.filter((w) => w.kind === 'easy').every((w) => Array.isArray(w.hrBpm)))
check('waktu luang 45 mnt: easy hari kerja dibatasi', wos.filter((w) => w.kind === 'easy' && new Date(`${w.date}T00:00:00Z`).getUTCDay() % 6 !== 0).every((w) => w.distanceKm <= 6.5))
const str = wos.filter((w) => w.kind === 'strength')
check('strength: tempat gym + dosis progresif', str.length > 0 && str.every((w) => w.strengthPlace === 'gym') && str.some((w) => /2 set × 10/.test(w.description)))
await page.locator('[data-plan-manage]').click() // 0.11.9: Kelola program
const sum = await page.locator('[data-goal-summary]').innerText()
check('kartu tujuan: pace, uji akhir, pendamping', /Target pace/.test(sum) && /Uji akhir/.test(sum) && /Pendamping/.test(sum), sum.replace(/\n/g, ' | '))
await page.locator('[data-plan-manage-back]').click()

// Rumah/Gym: cari minggu dengan sesi barbel
const barbellWeek = wos.find((w) => w.kind === 'strength' && w.strengthTemplateId === 'barbell')
let swapped = false
if (barbellWeek) {
  for (let k = 0; k < 14; k++) {
    const row = page.locator('[data-days] [data-compact-row][data-workout="strength"]').filter({ hasText: 'Barbel' })
    if (await row.count()) {
      await row.first().click()
      await page.locator('[data-day-sheet] [data-workout="strength"]').getByRole('radio', { name: 'Rumah' }).click()
      await page.locator('[data-day-sheet] [data-workout="strength"]').filter({ hasText: 'Setara barbel' }).first().waitFor({ timeout: 3000 })
      swapped = (await table(page, 'planWorkouts')).some((w) => w.strengthPlace === 'home' && w.strengthTemplateId === 'barbell-home-db')
      await shot('03-rumah-gym')
      await page.keyboard.press('Escape')
      await page.locator('[data-day-sheet]').waitFor({ state: 'detached' })
      break
    }
    await page.getByRole('button', { name: 'Minggu berikutnya' }).click()
  }
}
check('tukar Rumah/Gym → template setara (dumbel)', swapped)

// Program baru → arsipkan yang lama
await page.locator('[data-plan-manage]').click()
await page.locator('[data-plan-new]').click()
await form().waitFor()
await page.locator('[data-goal-kind="hr"]').click()
check('tujuan HR: target terisi batas atas Z2', /^\d{3}$/.test(await page.getByLabel('Target HR').inputValue()), await page.getByLabel('Target HR').inputValue())
await step(4)
await page.locator('[data-plan-preview]').waitFor()
check('ganti program: pilihan Arsipkan (bawaan) / Hapus', (await page.locator('[data-old-plan="archive"]').getAttribute('aria-checked')) === 'true' && (await page.locator('[data-old-plan="delete"]').count()) === 1)
await page.getByRole('button', { name: 'Simpan program' }).click()
await page.locator('[data-plan-view]').waitFor()
await page.locator('[data-plan-manage]').click()
await page.locator('[data-plan-archive]').waitFor()
const all = await table(page, 'trainingPlans')
check('program lama diarsipkan, jadwal lama tetap', all.length === 2 && all.filter((p) => p.status === 'archived').length === 1 && (await table(page, 'planWorkouts')).some((w) => w.planId === all.find((p) => p.status === 'archived').id))
check('arsip tampil di halaman program', /Target pace/.test(await page.locator('[data-plan-archive]').innerText()))
check('program baru: tujuan HR aktif', (await page.locator('[data-goal-summary="hr"]').count()) === 1)
await shot('04-arsip')

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
