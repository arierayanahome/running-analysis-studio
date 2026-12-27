/**
 * Uji end-to-end Phase 15A — Menu header lebih jelas (Pixel 7, data SINTETIS):
 * badge hanya menghitung yang perlu perhatian, tanpa titik oranye, ikon ☰, popup Insight dikelompokkan
 * (Perlu perhatian · Info · Pengingat), pengingat setup satu baris dengan link, versi tidak di menu,
 * pengguna baru melihat "Muncul setelah import lari".
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/menu15a-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/menu15a')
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
const btn = page.locator('[data-header-menu]').first()
const openMenu = async () => { await btn.click(); await page.locator('[data-header-menu-panel]').waitFor({ state: 'visible' }); await page.waitForTimeout(250) }

// 1) pengguna baru
await page.goto(`${BASE}/#dashboard`)
await page.waitForTimeout(1500)
check('pengguna baru: tanpa badge & tanpa titik oranye', (await page.locator('[data-header-menu-badge]').count()) === 0 && (await page.locator('[data-header-menu-dot]').count()) === 0)
await openMenu()
const subs = async () => page.locator('[data-menu-sub]').evaluateAll((e) => Object.fromEntries(e.map((x) => [x.dataset.menuSub, x.textContent.trim()])))
const s0 = await subs()
check('pengguna baru: Insight, Peta, Progres → "Muncul setelah import lari"', ['insight', 'peta', 'progress'].every((k) => s0[k] === 'Muncul setelah import lari'), JSON.stringify(s0))
check('versi tidak lagi di menu', (await page.locator('[data-header-menu-version]').count()) === 0 && !/Versi/.test(await page.locator('[data-header-menu-panel]').innerText()))
await page.screenshot({ path: `${outDir}/01-baru.png` })
await page.keyboard.press('Escape')

// 2) dengan data
await seed(page)
await page.reload()
await page.waitForTimeout(1800)
const badge = Number((await page.locator('[data-header-menu-badge]').textContent()) ?? 0)
await openMenu()
const nAtt = Number(await page.locator('[data-insight-icon]').getAttribute('data-insight-icon'))
check('badge = jumlah perlu perhatian', badge > 0 && badge === nAtt, `${badge} vs ${nAtt}`)
check('baris menu "Perlu perhatian" dengan judulnya', /^Perlu perhatian/.test((await page.locator('[data-insight-icon]').innerText()).trim()) && (await subs()).insight.includes(' · ') === nAtt > 1)
const subH = await page.locator('[data-menu-sub="insight"]').evaluate((e) => e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))
check('keterangan "Perlu perhatian" maksimal 2 baris', subH <= 2.1, `${subH.toFixed(2)} baris`)
check('tanpa titik oranye walau belum check-in', (await page.locator('[data-header-menu-dot]').count()) === 0 && (await page.locator('[data-checkin-icon="todo"]').count()) === 1)
check('label TalkBack menyebut jumlah perlu perhatian', new RegExp(`${nAtt} perlu perhatian`).test(await btn.getAttribute('aria-label')))
await page.screenshot({ path: `${outDir}/02-menu.png` })
await page.locator('[data-insight-icon]').click()
await page.locator('[data-insight-sheet]').waitFor()
await page.waitForTimeout(500)
const groups = await page.locator('[data-insight-group]').evaluateAll((e) => e.map((x) => x.dataset.insightGroup))
check('popup: urutan Perlu perhatian → Info → Pengingat', groups.join(',') === 'attention,info,reminders', groups.join(','))
const att = await page.locator('[data-insight-sheet] [data-insight][data-tone="warn"]:not([data-reminder])').count()
check('jumlah kartu perlu perhatian = badge', att === badge, `${att}`)
const rem = await page.locator('[data-reminder]').evaluateAll((e) => e.map((x) => `${x.dataset.insight}|${x.textContent.trim()}|${x.querySelector('a')?.getAttribute('href')}`))
check('pengingat satu baris pendek dengan link', rem.length >= 2 && rem.every((r) => /\|#(health|settings)/.test(r)) && rem.some((r) => r.startsWith('checkup-none|Medical checkupKesehatan ›')) && rem.some((r) => r.endsWith('#settings/backup')), rem.join(' ; '))
check('pengingat tidak dihitung di badge', !rem.some((r) => /warn/.test(r)) && badge === att)
check('judul popup "Insight"', /^Insight$/m.test(await page.locator('[role="dialog"]').last().innerText()))
await page.screenshot({ path: `${outDir}/03-popup.png` })
await page.locator('[data-reminder="" ][data-insight="parq-none"] a, [data-reminder][data-insight="parq-none"] a').first().click()
await page.waitForFunction(() => location.hash === '#health/parq')
check('ketuk PAR-Q+ → Kesehatan › PAR-Q+', true)

await context.close()
check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
