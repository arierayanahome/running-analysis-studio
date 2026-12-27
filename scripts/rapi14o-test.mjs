/**
 * Uji end-to-end Paket O — tab Strength baru (Pixel 7, data sintetis):
 * target minggu, Library di atas (chip tanpa garis), pencegahan 2×2 bergambar + saran dari catatan nyeri,
 * Mulai latihan ringkas (Jadwal hari ini, besok long run), popup Pilih template, cari program, Riwayat|Progres.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/rapi14o-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/rapi14o')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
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
const seed = (page) =>
  page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('running-analysis-studio')
        r.onsuccess = () => {
          const db = r.result
          const tx = db.transaction(['strengthSessions', 'performanceJournal', 'trainingPlans', 'planWorkouts'], 'readwrite')
          const set = (reps) => ({ side: null, reps, seconds: null, weightKg: null, done: true })
          const ses = (id, date, templateId, name) =>
            tx.objectStore('strengthSessions').put({ id, date, startedAt: Date.parse(`${date}T18:00:00+07:00`), finishedAt: Date.parse(`${date}T18:30:00+07:00`), templateId, name, entries: [{ exerciseId: 'glute-bridge', target: { sets: 2, range: [10, 12], restSec: 60 }, sets: [set(10), set(12)] }], rpe: 6, notes: '' })
          ses('s1', '2026-12-14', 'hip-leg', 'Kaki & pinggul')
          ses('s2', '2026-12-10', 'prevent-knee', 'Lutut pelari')
          const j = (id, date, cond) => tx.objectStore('performanceJournal').put({ id, sessionId: null, date, distance: null, averagePace: null, averageHeartRate: null, maxHeartRate: null, cadence: null, rpe: 5, bodyCondition: cond, notes: '', activityId: null })
          j('j1', '2026-12-15', 'Ada nyeri: Betis')
          j('j2', '2026-12-17', 'Ada nyeri: Betis, Lutut')
          j('j3', '2026-11-20', 'Ada nyeri: Tulang kering') // di luar 14 hari
          tx.objectStore('trainingPlans').put({ id: 'p14o', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-14', races: [{ id: 'r1', name: 'BTN 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }], settings: { runDays: [1, 3, 5, 6], longRunDay: 0, strengthPerWeek: 2, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: ['2026-12-14'], holds: [] })
          const w = (id, date, kind, title, tpl = null) => tx.objectStore('planWorkouts').put({ id, planId: 'p14o', date, week: '2026-12-14', phase: 'base', kind, title, distanceKm: kind === 'strength' ? null : 12, durationMin: kind === 'strength' ? 15 : null, paceSec: null, effort: 'Santai', description: '', key: kind === 'long', strengthTemplateId: tpl, status: 'planned' })
          w('w1', '2026-12-19', 'strength', 'Strength', 'core')
          w('w2', '2026-12-20', 'long', 'Long run')
          tx.oncomplete = () => {
            db.close()
            res()
          }
        }
      }),
  )

// ---------- A) dengan data
let { context, page } = await open()
await page.goto(`${BASE}/#training/strength`)
await page.locator('[data-library]').waitFor()
await seed(page)
await page.reload()
await page.locator('[data-start-card="plan"]').waitFor()
const y = async (sel) => (await page.locator(sel).first().boundingBox()).y
const [yWeek, yLib, yPrev, yStart, yTabs] = [await y('[data-strength-week]'), await y('[data-library]'), await y('[data-prevention]'), await y('[data-start-card]'), await y('[data-strength-tabs]')]
check('urutan (14W): target minggu → Mulai latihan → pencegahan → Library → Riwayat|Progres', yWeek < yStart && yStart < yPrev && yPrev < yLib && yLib < yTabs, [yWeek, yStart, yPrev, yLib, yTabs].map(Math.round).join(' < '))
const days = await page.locator('[data-week-day]').evaluateAll((els) => els.map((e) => e.getAttribute('data-week-day')))
check('Strength minggu ini 1/2: Senin terisi, Sabtu = hari ini', (await page.locator('[data-strength-week]').getAttribute('data-strength-week')) === '1' && days[0] === 'done' && days[5] === 'today' && /1 lagi/.test(await page.locator('[data-strength-week]').innerText()), days.join(','))
const chipStyle = await page.locator('[data-lib-equip] [data-chip="none"]').evaluate((e) => getComputedStyle(e).borderTopWidth)
const sb = await page.locator('[data-lib-chips]').evaluate((e) => getComputedStyle(e).scrollbarWidth)
check('chip Library tanpa garis tepi & tanpa garis scrollbar', chipStyle === '0px' && sb === 'none', `${chipStyle} · ${sb}`)
check('filter alat & level dalam satu baris', (await page.locator('[data-lib-chips] [data-lib-equip]').count()) === 1 && (await page.locator('[data-lib-chips] [data-lib-level]').count()) === 1)
const cards = page.locator('[data-prevention] [data-template]')
const ids = await cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-template')))
check('pencegahan: 4 kartu bergambar', ids.length === 4 && (await page.locator('[data-prevention] [data-prevent-art]').count()) === 4, ids.join(','))
const boxes = await cards.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [Math.round(r.x), Math.round(r.y), Math.round(r.height)]))
check('2 kolom, tinggi kartu sebaris sama', boxes[0][1] === boxes[1][1] && boxes[0][0] < boxes[1][0] && boxes[0][2] === boxes[1][2] && boxes[2][2] === boxes[3][2], JSON.stringify(boxes))
check('catatan nyeri Betis 2× → Ankle stabil & Achilles di depan + badge', ids[0] === 'prevent-ankle' && ids[1] === 'prevent-achilles' && /Catatan nyeri: Betis 2×/.test(await cards.nth(0).innerText()) && (await page.locator('[data-prevent-badge]').count()) === 2)
check('Lutut cuma 1× & tulang kering di luar 14 hari → tanpa badge', !(await page.locator('[data-template="prevent-knee"]').getAttribute('data-prevent-badge')) && !(await page.locator('[data-template="prevent-shin"]').getAttribute('data-prevent-badge')))
check('terakhir dikerjakan di kartu', /terakhir minggu lalu/i.test(await page.locator('[data-template="prevent-knee"] [data-template-last]').innerText()) && /belum pernah/i.test(await page.locator('[data-template="prevent-shin"] [data-template-last]').innerText()))
check('catatan: bukan diagnosis', /bukan diagnosis/.test(await page.locator('[data-prevention-note]').innerText()))
await page.screenshot({ path: `${outDir}/atas.png` })
await page.locator('[data-prevention]').scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/pencegahan.png` })
const start = page.locator('[data-start-card]')
check('Mulai latihan: dari Jadwal hari ini (Core & stabilitas)', /Jadwal hari ini: Strength — Core & stabilitas/.test(await start.innerText()) && (await page.locator('[data-start-template]').getAttribute('data-start-template')) === 'core')
check('besok long run → catatan jaga RPE', /Besok long run/.test(await page.locator('[data-start-tomorrow]').innerText()))
check('tanpa daftar 16 baris di halaman', (await page.locator('main [data-templates]').count()) === 0 || !(await page.locator('[data-templates]').isVisible().catch(() => false)))
await start.scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/mulai.png` })
await page.locator('[data-template-picker-open]').click()
const list = page.locator('[data-templates]')
await list.waitFor()
check('popup Pilih template: 16 template', (await list.locator('[data-template]').count()) === 16)
check('terakhir dikerjakan & tanda Jadwal di popup', /5 hari lalu/.test(await list.locator('[data-template="hip-leg"]').innerText()) && /di Jadwal hari ini/.test(await list.locator('[data-template="core"]').innerText()))
await page.screenshot({ path: `${outDir}/pilih-template.png` })
await page.locator('[data-template-filter] [data-chip="gym"]').click()
const gym = await list.locator('[data-template]').evaluateAll((els) => els.map((e) => e.getAttribute('data-template')))
check('filter Gym', gym.length > 0 && gym.every((g) => g === 'barbell' || g.endsWith('-gym')), gym.join(','))
await page.locator('[data-template-filter] [data-chip="none"]').click()
const none = await list.locator('[data-template]').evaluateAll((els) => els.map((e) => e.getAttribute('data-template')))
check('filter Tanpa alat', none.includes('beginner-bw') && !none.includes('hip-leg'), none.join(','))
await list.locator('[data-template="beginner-bw"]').click()
await page.locator('[data-template-sheet="beginner-bw"]').waitFor()
check('pilih template → isi template + tombol Mulai', (await page.locator('[data-template-start]').count()) === 1)
await page.getByRole('button', { name: 'Tutup detail' }).click()
await page.locator('[data-library-search]').fill('lutut')
await page.locator('[data-lib-templates]').waitFor()
check('cari "lutut" → program Lutut pelari muncul', (await page.locator('[data-lib-template="prevent-knee"]').count()) === 1)
await page.screenshot({ path: `${outDir}/cari.png` })
await page.locator('[data-lib-template="prevent-knee"]').click()
await page.locator('[data-template-sheet="prevent-knee"]').waitFor()
check('klik program hasil cari → isi program', true)
await page.getByRole('button', { name: 'Tutup detail' }).click()
await page.locator('[data-library-search]').fill('')
const tabs = page.locator('[data-strength-tabs]')
check('Riwayat|Progres: default riwayat 2 sesi', (await tabs.getAttribute('data-strength-tabs')) === 'history' && (await page.locator('[data-strength-history] > li').count()) === 2)
await page.locator('[data-strength-tab="progress"]').click()
await page.locator('[data-progress-table]').waitFor()
check('tab Progres', (await page.getByLabel('Pilih latihan').count()) === 1)
await context.close()

// ---------- B) kosong + 360px
;({ context, page } = await open(360))
await page.goto(`${BASE}/#training/strength`)
await page.locator('[data-start-card]').waitFor()
check('tanpa data: Pemula tanpa alat, 0/2, tanpa badge & tanpa kartu riwayat', (await page.locator('[data-start-card]').getAttribute('data-start-card')) === 'first' && (await page.locator('[data-start-template]').getAttribute('data-start-template')) === 'beginner-bw' && (await page.locator('[data-strength-week]').getAttribute('data-strength-week')) === '0' && (await page.locator('[data-prevent-badge]').count()) === 0 && (await page.locator('[data-strength-tabs]').count()) === 0)
const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
check('360px tanpa geser horizontal', over <= 0, String(over))
await page.screenshot({ path: `${outDir}/kosong-360.png`, fullPage: true })
await context.close()

check('tanpa error konsol', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
