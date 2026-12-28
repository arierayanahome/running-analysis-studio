/**
 * Uji end-to-end Phase 12C: program cepat (VO2max), kartu strength + lembar sesi + ilustrasi,
 * progres program, skor disiplin, review Senin, badan atas, paket minggu lomba + suhu, konteks AI — Pixel 7. Data sintetis.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ux12c-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/ux12c'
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
const setting = (page, key) => idb(page, `const q = db.transaction('settings').objectStore('settings').getAll(); q.onsuccess = () => res((q.result.find((r) => r.key === arg) || {}).value ?? null)`, key)

// A: Senin 21 Des 2026, belum ada program → program cepat "Kejar VO2max"
const p1 = await open('2026-12-21T07:00:00+07:00')
await p1.goto(`${BASE}/#training/plan`)
await p1.locator('[data-quick-programs]').waitFor()
check('tanpa program: 6 program cepat', (await p1.locator('[data-quick-program]').count()) === 6)
await p1.locator('[data-quick-program="vo2"]').click()
await p1.locator('[data-quick-banner]').waitFor()
check('program cepat: langsung ke langkah Cek coach', (await p1.locator('[data-plan-form]').getAttribute('data-plan-step')) === '4')
await p1.locator('[data-plan-preview]').waitFor()
await p1.screenshot({ path: `${outDir}/01-program-cepat.png`, fullPage: true })
await p1.getByRole('button', { name: 'Simpan program' }).click()
await p1.locator('[data-plan-view]').waitFor()
const plans = await table(p1, 'trainingPlans')
check('tersimpan: tujuan VO2max, 8 minggu', plans.length === 1 && plans[0].goal?.kind === 'vo2', plans[0]?.goal?.kind)
await p1.locator('[data-progress-fold] > summary').click() // 0.11.9: dilipat
await p1.locator('[data-program-progress]').waitFor()
check('progres program: minggu 1 dari 8', /Minggu 1 dari 8/.test(await p1.locator('[data-progress-week]').innerText()), await p1.locator('[data-progress-week]').innerText())
await p1.locator('[data-discipline-details] summary').click()
check('skor disiplin tampil (+ aturan di Rincian, 14T)', (await p1.locator('[data-discipline]').count()) === 1 && /50% sesi selesai/.test(await p1.locator('[data-discipline]').innerText()))
await p1.locator('[data-plan-manage]').click()
check('ringkasan tujuan VO2max', /VO2max/.test(await p1.locator('[data-goal-summary="vo2"]').innerText()))
const ws = await table(p1, 'planWorkouts')
const intervals = ws.filter((w) => w.title === 'Interval').length
check('jadwal VO2max berisi interval', intervals >= 3, `${intervals} sesi interval`)
const firstStr = ws.filter((w) => w.kind === 'strength').sort((a, b) => a.date.localeCompare(b.date))[0]
const runOnStrDay = ws.some((w) => w.date === firstStr.date && w.kind !== 'strength')
// tab Strength: library & ilustrasi
await p1.goto(`${BASE}/#training/strength`)
await p1.locator('[data-template-picker-open]').click()
await p1.locator('[data-templates]').waitFor()
check('tab Strength: 16 template termasuk badan atas & full body', (await p1.locator('[data-templates] li').count()) === 16 && /Badan atas dorong — rumah[\s\S]*Full body — gym/.test(await p1.locator('[data-templates]').innerText()))
await p1.close()

// B: hari strength pertama — kartu Hari ini + lembar sesi
const p2 = await open(`${firstStr.date}T07:00:00+07:00`)
const row = p2.locator('[data-today-strength]')
await row.waitFor()
const rowText = await row.innerText()
check('kartu Hari ini: status rest day / setelah lari', (await row.getAttribute('data-today-strength')) === (runOnStrDay ? 'after-run' : 'rest-day') && (runOnStrDay ? /Setelah lari: Strength/ : /Rest day lari · Strength/).test(rowText), rowText.split('\n')[0])
check('kartu Hari ini: ringkasan menit · gerakan · set · repetisi (bukan "Strength: Barbel")', /±\d+ menit · \d+ gerakan · \d+ set · \d+–\d+ repetisi/.test(await p2.locator('[data-today-strength-summary]').innerText()), await p2.locator('[data-today-strength-summary]').innerText())
check('Beranda: baris program "Program minggu 1/8"', /Program minggu 1\/8/.test(await p2.locator('[data-home-program]').innerText()), await p2.locator('[data-home-program]').innerText())
await row.click()
const sheet = p2.locator('[data-strength-session]')
await sheet.waitFor()
const items = await sheet.locator('[data-session-item]').count()
check('lembar sesi: daftar gerakan berurutan dengan set × rep, istirahat, menit', items >= 3 && /× \d+–\d+ (rep|detik)[\s\S]*istirahat \d+ dtk · ±\d+ menit/.test(await sheet.innerText()), `${items} gerakan`)
await p2.screenshot({ path: `${outDir}/02-lembar-sesi.png` })
check('semua gerakan di lembar sesi punya ilustrasi', (await sheet.locator('[data-session-item]').filter({ has: p2.locator('svg.text-volt') }).count()) === items, `${items} gerakan`)
const posed = sheet.locator('[data-session-item]').filter({ has: p2.locator('svg') }).first()
await posed.click()
await p2.locator('[data-session-detail] [data-exercise-detail]').waitFor()
const pose = p2.locator('[data-session-detail] [data-exercise-pose]')
check('detail gerakan: ilustrasi figur + langkah', (await pose.count()) === 1 && (await pose.locator('animate').count()) > 0 && /Cara melakukan/.test(await p2.locator('[data-session-detail]').innerText()), await pose.getAttribute('data-exercise-pose').catch(() => ''))
check('ilustrasi: urutan posisi bernomor', (await pose.locator('[data-pose-frames] li').count()) >= 1)
await p2.screenshot({ path: `${outDir}/03-detail-ilustrasi.png` })
await p2.locator('[data-session-back]').click()
await p2.locator('[data-strength-start]').click()
await p2.waitForURL(/#training\/strength/)
await p2.waitForTimeout(400)
const sess = await table(p2, 'strengthSessions')
check('Mulai sesi → sesi strength berjalan dari template jadwal', sess.length === 1 && sess[0].finishedAt === null && sess[0].templateId === firstStr.strengthTemplateId, sess[0]?.name)
// strength tab: library + template baru
await p2.close()

// C: lari sesuai jadwal minggu 1, lalu Senin 28 Des → review mingguan & skor disiplin
const p3 = await open('2026-12-28T07:00:00+07:00')
const wk1 = ws.filter((w) => w.week === '2026-12-21' && w.kind !== 'strength' && w.distanceKm)
await seedRuns(p3, wk1.map((w, k) => [`r${k}`, w.date, 'easy', w.distanceKm, w.kind === 'quality' ? 330 : 420, 140]))
await p3.reload()
await p3.locator('[data-home-readiness]').waitFor()
check('Beranda Senin: review minggu lalu', /Review minggu lalu: \d+/.test(await p3.locator('[data-home-review]').innerText().catch(() => '')), await p3.locator('[data-home-review]').innerText().catch(() => '—'))
await p3.goto(`${BASE}/#training/plan`)
await p3.locator('[data-last-week] > summary').click()
await p3.locator('[data-weekly-review]').waitFor()
await p3.locator('[data-progress-fold] > summary').click()
await p3.locator('[data-discipline-details] summary').click()
const review = await p3.locator('[data-weekly-review]').innerText()
check('kartu review Senin: skor, sesi, km, saran', /Skor disiplin \d+/.test(review) && /Sesi \d+\/\d+/.test(review) && /km rencana/.test(review), review.split('\n')[0])
const last = Number(await p3.locator('[data-discipline-last]').innerText())
check('skor disiplin minggu lalu 0–100', last >= 0 && last <= 100, String(last))
await p3.screenshot({ path: `${outDir}/04-progres.png`, fullPage: true })
// konteks Tanya AI memuat program
await p3.goto(`${BASE}/#settings`)
await p3.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await p3.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await p3.locator('[data-coach-toggle]').click()
await p3.locator('[data-coach-consent]').getByText('Lihat data yang akan dikirim').click()
await p3.locator('[data-coach-raw]').waitFor()
await p3.evaluate(() => document.querySelectorAll('[data-coach-raw]').forEach((d) => (d.open = true))) // 15B: JSON mentah terlipat
await p3.locator('[data-coach-preview]').filter({ hasNotText: 'Menyiapkan' }).waitFor()
const ctx = await p3.locator('[data-coach-preview]').innerText()
check('Tanya AI: konteks berisi tujuan, minggu, skor disiplin', /"program"/.test(ctx) && /"jenis": "VO2max"/.test(ctx) && /"minggu_ke": 2/.test(ctx) && /"minggu_lalu": \d+/.test(ctx))
await p3.keyboard.press('Escape')
await p3.close()

// D: program baru lomba 10K + badan atas, arsipkan VO2max; minggu lomba → paket lomba + suhu
const p4 = await open('2026-12-28T08:00:00+07:00')
await p4.goto(`${BASE}/#training/plan/program`)
await p4.locator('[data-plan-new]').click()
check('ganti program: program cepat juga ditawarkan', (await p4.locator('[data-quick-program]').count()) === 6)
await p4.getByLabel('Tanggal lomba 1').fill('2027-04-04')
await p4.getByLabel('Target lomba 1').fill('58:00')
await p4.locator('[data-plan-step-tab="3"]').click()
await p4.locator('[data-strength-upper]').check()
check('opsi badan atas: full body masuk rotasi', /Full body — rumah/.test(await p4.locator('[data-strength-auto]').innerText()), await p4.locator('[data-strength-auto]').innerText())
await p4.locator('[data-plan-step-tab="4"]').click()
await p4.locator('[data-plan-preview]').waitFor()
await p4.getByRole('button', { name: 'Simpan program' }).click()
await p4.locator('[data-plan-view]').waitFor()
const plans2 = await table(p4, 'trainingPlans')
const act = plans2.find((p) => p.status === 'active')
check('program lomba tersimpan dengan full body; VO2max diarsipkan', act?.settings.strengthTemplates.includes('full-body-home') && plans2.some((p) => p.status === 'archived' && p.goal?.kind === 'vo2'))
await p4.close()

const p5 = await open('2027-03-30T07:00:00+07:00')
await p5.goto(`${BASE}/#training/plan`)
await p5.locator('[data-race-week]').waitFor()
check('5 hari sebelum lomba: paket minggu lomba', /5 hari lagi/.test(await p5.locator('[data-race-week]').innerText()))
await p5.locator('[data-race-week-link]').click()
await p5.locator('[data-race-heat]').waitFor()
const t0 = await p5.locator('[data-pace-row]').last().innerText()
await p5.locator('[data-heat="2"]').click()
await p5.locator('[data-heat-note]').waitFor()
const t1 = await p5.locator('[data-pace-row]').last().innerText()
const rp = await setting(p5, 'racePlans')
check('suhu 27–29°C: pacing per km dilonggarkan & tersimpan', t0 !== t1 && Object.values(rp ?? {}).some((x) => x.heat === 2), `${t0.replace(/\s+/g, ' ')} → ${t1.replace(/\s+/g, ' ')}`)
await p5.screenshot({ path: `${outDir}/05-lomba-panas.png`, fullPage: true })
await p5.close()

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
