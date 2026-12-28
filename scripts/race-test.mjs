/**
 * Uji end-to-end Phase 9 tahap 8B (rencana hari lomba) — Pixel 7.
 * Skenario A: jam 25 Mar 2027 (H-10 lomba 10K 4 Apr, target 50:00). Skenario B: jam 6 Apr 2027 (setelah lomba).
 * Data sintetis disuntik ke IndexedDB. Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/race-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/race'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const errors = []

async function open(clock) {
  const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
  await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date(clock))
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
  await page.goto(`${BASE}/`)
  await page.locator('[data-home-readiness]').waitFor()
  return page
}

/** segs: [km, pace dtk/km, hr] */
async function seed(page, withRace) {
  await page.evaluate((withRace) => new Promise((res) => {
    const r = indexedDB.open('running-analysis-studio')
    r.onsuccess = () => {
      const db = r.result
      const tx = db.transaction(['activities', 'activityStreams', 'settings', 'trainingPlans', 'planWorkouts', 'checkins', 'shoes'], 'readwrite')
      const run = (id, date, type, segs, elapsedExtra = 0) => {
        const t = [0], d = [0], hr = [segs[0][2]], moving = [true]
        for (const [km, pace, h] of segs) {
          const n = Math.round(km * pace)
          for (let k = 0; k < n; k++) { t.push(t.at(-1) + 1); d.push(d.at(-1) + 1000 / pace); hr.push(h); moving.push(true) }
        }
        const startTime = Date.parse(`${date}T06:00:00+07:00`)
        const dist = Math.round(d.at(-1)) / 1000
        tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: id, name: `${type} ${date}`, sport: 'run', sportRaw: 'running', startTime, date, distanceKm: dist, movingSec: t.at(-1), elapsedSec: t.at(-1) + elapsedExtra, elevationGainM: 0, avgHr: 160, maxHr: 175, importedAt: 1, runType: type === 'unconfirmed' ? undefined : { type, confirmedAt: 1 } })
        tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: `${id}.gpx`, startTime, t, d, moving, ele: null, hr, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
      }
      run('rc-tt-1', '2027-03-07', 'race', [[5, 288, 172]]) // 5K 24:00
      run('rc-easy-1', '2027-03-15', 'easy', [[8, 400, 140]])
      run('rc-easy-2', '2027-03-20', 'long', [[12, 410, 142]])
      if (withRace) {
        const segs = [[5, 295, 168], [5, 310, 174]]
        run('rc-race', '2027-04-04', 'unconfirmed', segs, 20)
      }
      tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 188, restHr: 50, lthr: 170, lthrFrom: { activityId: 'tes', date: '2026-01-01' }, zeppVo2: null } })
      tx.objectStore('trainingPlans').put({ id: 'p-rc', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2027-01-04', races: [{ id: 'race-apr', name: '10K April', date: '2027-04-04', distanceKm: 10, targetSec: 3000 }, { id: 'race-jun', name: 'Lomba Juni', date: '2027-06-12', distanceKm: 21.1, targetSec: null }], settings: { runDays: [1, 3, 6], longRunDay: 6, strengthPerWeek: 1, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 25, longestKm: 12, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
      const w = (date, kind, title, km, phase = 'taper') => tx.objectStore('planWorkouts').put({ id: `rc-${date}`, planId: 'p-rc', date, week: date, phase, kind, title, distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned' })
      w('2027-03-29', 'easy', 'Easy run', 5); w('2027-03-31', 'quality', 'Pace lomba 3×1 km', 6); w('2027-04-02', 'strides', 'Jog + strides', 4); w('2027-04-04', 'race', '10K April', 10, 'race')
      const ci = (date, h) => tx.objectStore('checkins').put({ id: `checkin-${date}`, date, sleepHours: h, sleepQuality: 3, fatigue: 2, soreness: 2, pain: date === '2027-03-24' ? [{ area: 'calf', side: 'R', score: 3 }] : [], notes: '', createdAt: 1, updatedAt: 1 })
      ci('2027-03-22', 6); ci('2027-03-23', 6); ci('2027-03-24', 5.5)
      tx.objectStore('shoes').put({ id: 'shoe-new', name: 'Racer baru', startDate: '2027-03-15', startKm: 0, limitKm: 500, isDefault: true, retired: false, createdAt: 1 })
      tx.oncomplete = () => { db.close(); res() }
    }
  }), withRace)
  await page.reload()
}

// ================= A: H-10
const a = await open('2027-03-25T07:00:00+07:00')
await seed(a, false)
await a.locator('[data-home-race-plan]').waitFor()
check('Beranda (H-10): kartu lomba mengajak ke rencana hari lomba', /Rencana pacing/.test(await a.locator('[data-home-race]').innerText()))
await a.goto(`${BASE}/#training/plan/program`)
await a.locator('[data-race-link="race-apr"]').click()
await a.locator('[data-race-plan="race-apr"]').waitFor()
check('dari Jadwal → halaman lomba, 10 hari lagi', (await a.locator('[data-race-days]').getAttribute('data-race-days')) === '10')
check('waktu acuan = target 50:00', (await a.locator('[data-race-goal]').getAttribute('data-race-goal')) === 'target' && /50:00/.test(await a.locator('[data-goal-time]').innerText()))
check('prediksi ditampilkan dengan keyakinan', /Prediksi saat ini: \d+:\d\d–\d+:\d\d/.test(await a.locator('[data-race-prediction]').innerText()))
const rows = a.locator('[data-pace-row]')
check('default strategi konservatif; 10 baris; total 50:00', (await a.locator('[data-race-pacing]').getAttribute('data-race-pacing')) === 'conservative' && (await rows.count()) === 10 && /50:00/.test(await rows.nth(9).innerText()))
const pace = async (i) => (await rows.nth(i).locator('td').nth(1).innerText()).trim()
check('konservatif: km 1 lebih lambat dari km 5, km 10 lebih cepat', (await pace(0)) > (await pace(4)) && (await pace(9)) < (await pace(4)), `${await pace(0)} / ${await pace(4)} / ${await pace(9)}`)
check('HR dari LTHR 170: 162–172, 15% terakhir "bebas"', /162–172/.test(await rows.nth(0).innerText()) && /bebas/.test(await rows.nth(9).innerText()))
await a.locator('[data-strategy="even"]').click()
await a.waitForFunction(() => document.querySelector('[data-race-pacing]')?.getAttribute('data-race-pacing') === 'even')
check('strategi rata: semua km 5:00', (await pace(0)) === '5:00' && (await pace(9)) === '5:00')
const list = a.locator('[data-race-checklist]')
check('checklist: tidur rata-rata 5,8 jam → warn', (await list.locator('[data-check="sleep"]').getAttribute('data-status')) === 'warn' && /5,8 jam/.test(await list.locator('[data-check="sleep"]').innerText()))
check('checklist: sepatu baru → warn', (await list.locator('[data-check="shoe"]').getAttribute('data-status')) === 'warn' && /Masih baru/.test(await list.locator('[data-check="shoe"]').innerText()))
check('checklist: nyeri betis tercatat + tanpa diagnosis', /betis/i.test(await list.locator('[data-check="pain"]').innerText()) && /tidak mendiagnosis/.test(await list.locator('[data-check="pain"]').innerText()))
check('checklist: taper menyebut sesi program', /Pace lomba 3×1 km/.test(await list.locator('[data-check="taper"]').innerText()))
check('item H-1 ditandai "mulai H-3"; asupan 10K tanpa gel', /mulai H-3/.test(await list.locator('[data-check="h1"]').innerText()) && /tidak diperlukan/.test(await list.locator('[data-check="fuel"]').innerText()))
await list.locator('[data-check="gear"] [role="checkbox"]').click()
await a.locator('[data-check="gear"] [role="checkbox"][aria-checked="true"]').waitFor()
await a.reload()
await a.locator('[data-race-checklist]').waitFor()
check('centang & strategi tersimpan setelah reload', (await a.locator('[data-check="gear"] [role="checkbox"]').getAttribute('aria-checked')) === 'true' && (await a.locator('[data-race-pacing]').getAttribute('data-race-pacing')) === 'even')
check('belum lomba: tidak ada kartu hasil', (await a.locator('[data-race-result]').count()) === 0)
await a.screenshot({ path: `${outDir}/rencana.png`, fullPage: true })
await a.goto(`${BASE}/#training/plan/race/race-jun`)
await a.locator('[data-race-plan="race-jun"]').waitFor()
check('lomba Juni (21,1 km, tanpa target): acuan dari prediksi atau "—", tanpa checklist (H-79)', ['prediction', 'none'].includes(await a.locator('[data-race-goal]').getAttribute('data-race-goal')) && (await a.locator('[data-race-checklist]').count()) === 0)
await a.setViewportSize({ width: 360, height: 780 })
await a.goto(`${BASE}/#training/plan/race/race-apr`)
await a.locator('[data-race-checklist]').waitFor()
const over = await a.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
check('360 px: tanpa scroll horizontal', over <= 0, `${over}px`)
await a.context().close()

// ================= B: setelah lomba
const b = await open('2027-04-06T07:00:00+07:00')
await seed(b, true)
await b.locator('[data-home-recovery]').waitFor()
check('Beranda (H+2): kartu pemulihan mengajak lihat hasil lomba (8F)', /Pemulihan 10K April/.test(await b.locator('[data-home-recovery]').innerText()) && /hasil/.test(await b.locator('[data-home-recovery]').innerText()))
await b.locator('[data-home-recovery] a').click()
await b.locator('[data-race-result]').waitFor()
check('lari lomba ditemukan otomatis', (await b.locator('[data-race-activity]').inputValue()) === 'rc-race')
check('waktu total 50:45 (elapsed), +0:45 vs target', /50:45/.test(await b.locator('[data-result-time]').innerText()) && /\+0:45/.test(await b.locator('[data-result-vs-goal]').innerText()), (await b.locator('[data-result-time]').innerText()) + ' ' + (await b.locator('[data-result-vs-goal]').innerText()))
check('paruh kedua 15 dtk/km lebih lambat → catatan awal terlalu cepat', (await b.locator('[data-result-half]').getAttribute('data-result-half')) === '15' && /terlalu cepat/.test(await b.locator('[data-result-half]').innerText()))
const cmp = b.locator('[data-compare-row]')
check('rencana vs aktual per km (10 baris; km 10 lebih lambat dari rencana)', (await cmp.count()) === 10 && /\+\d+ dtk/.test(await cmp.nth(9).innerText()))
check('prediksi "sebelum lomba" (tidak memakai lari lomba)', /Prediksi sebelum lomba/.test(await b.locator('[data-race-prediction]').innerText()))
await b.locator('[data-mark-race]').click()
await b.locator('[data-marked-race]').waitFor()
check('tandai sebagai lomba → tersimpan', (await b.locator('[data-marked-race]').count()) === 1)
await b.screenshot({ path: `${outDir}/hasil.png`, fullPage: true })
await b.goto(`${BASE}/#training/plan/program`)
await b.locator('[data-races-done]').waitFor({ timeout: 5000 }).catch(() => {})
check('Jadwal: lomba selesai punya tautan hasil', (await b.locator('[data-races-done] [data-race-link="race-apr"]').count()) === 1)
await b.context().close()

check('tanpa error konsol', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lolos`)
process.exit(ok === results.length ? 0 : 1)
