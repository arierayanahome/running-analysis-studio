/**
 * Uji end-to-end Paket T — Jadwal lebih ringkas + AI Consult di header (Pixel 7, data sintetis):
 * chip Kesehatan & Jadwal lomba sebaris, sesi minggu ini di layar pertama, satu kartu "Progres & disiplin"
 * (kotak km per minggu, rincian dilipat), "Cara program disusun" dilipat, ikon AI Consult di header semua halaman.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/jadwal14t-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/jadwal14t')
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
await page.goto(`${BASE}/#training/plan`)
await page.reload()
await page.locator('[data-plan-view]').waitFor()
await page.locator('[data-progress-fold]').waitFor()
await page.waitForTimeout(500)

// 1) chip atas
const chips = page.locator('[data-plan-shortcuts] [data-shortcut-chip]')
const cb = await page.locator('[data-plan-shortcuts]').boundingBox()
check('Kesehatan & Jadwal lomba: 2 chip sebaris', (await chips.count()) === 2 && cb.height < 70, `${Math.round(cb.height)} px`)

// 2) urutan
const y = async (q) => (await page.locator(q).first().boundingBox())?.y ?? -1
const yWeek = await y('[data-week-label]')
const yProg = await y('[data-progress-fold]')
const yMap = await y('[data-map-week], [data-next-race-map], section:has-text("Menuju")')
const yManage = await y('[data-plan-manage]')
check('sesi minggu ini di layar pertama', yWeek > 0 && yWeek < 320, `y=${Math.round(yWeek)}`)
check('urutan: minggu ini → progres & disiplin → peta → Kelola program', yWeek < yProg && yProg < yMap && yMap < yManage, [yWeek, yProg, yMap, yManage].map(Math.round).join(','))
await page.screenshot({ path: `${outDir}/01-jadwal.png` })
const H = await page.evaluate(() => document.documentElement.scrollHeight)
check('halaman Jadwal lebih pendek (< 1.700 px; dulu ±2.050)', H < 1700, `${H} px`)

// 3) Progres & disiplin satu kartu
const pc = page.locator('[data-progress-fold]')
check('Progres & disiplin dilipat bawaan', (await pc.getAttribute('open')) === null)
await pc.locator('> summary').click()
check('satu kartu "Progres & disiplin" (tanpa kartu Skor disiplin terpisah)', /Progres & disiplin/i.test(await pc.innerText()) && !/Skor disiplin/i.test(await page.locator('[data-plan-view]').innerText()))
check('skor minggu ini + sesi selesai di kartu yang sama', (await pc.locator('[data-discipline-current]').count()) === 1 && (await pc.locator('[data-progress-adherence]').count()) === 1)
const boxes = pc.locator('[data-progress-week-box]')
check('km per minggu: 3 kotak "tercatat/rencana", minggu ini disorot', (await boxes.count()) === 3 && (await pc.locator('[data-progress-week-box="current"]').count()) === 1 && /23,4\/20/.test(await boxes.first().innerText()), (await boxes.first().innerText()).replace(/\n/g, ' '))
const det = pc.locator('[data-discipline-details]')
check('rincian skor dilipat bawaan', (await det.getAttribute('open')) === null && !(await pc.locator('[data-discipline-total]').isVisible()))
await det.locator('summary').click()
check('buka rincian: minggu lalu, total & cara hitung', (await pc.locator('[data-discipline-total]').isVisible()) && /50% sesi selesai/.test(await det.innerText()))
await pc.screenshot({ path: `${outDir}/02-progres.png` })

// 4) Kelola program: cara program disusun dilipat
await page.locator('[data-plan-manage]').click()
await page.locator('[data-plan-manage-page]').waitFor()
check('Kelola program: tautan musim & hapus ada di sini', (await page.locator('[data-season-link]').count()) === 1 && (await page.getByRole('button', { name: 'Hapus program' }).count()) === 1)
const rules = page.locator('[data-plan-rules]')
const rh = (await rules.boundingBox()).height
check('"Cara program disusun" dilipat (< 60 px)', (await rules.getAttribute('open')) === null && rh < 60, `${Math.round(rh)} px`)
await rules.locator('summary').click()
check('dibuka: aturan lengkap', /Volume naik paling banyak/.test(await rules.innerText()))

// 5) AI Consult di header, semua halaman
for (const [name, url] of [['Beranda', '/'], ['Latihan', '/#training/plan'], ['Lari', '/#runs']]) {
  await page.goto(`${BASE}${url}`)
  await page.locator('[data-header-icons]').waitFor()
  await page.waitForTimeout(300)
  const ai = page.locator('[data-header-icons] [data-ai-consult]')
  const ab = await ai.boundingBox()
  const g = await page.locator('[data-home-greeting]').first().boundingBox()
  check(`${name}: ikon AI Consult di header, sapaan tidak tertimpa`, (await ai.count()) === 1 && (await page.locator('[data-ai-consult]').count()) === 1 && g.x + g.width <= ab.x, `sapaan s.d. ${Math.round(g.x + g.width)} · ikon ${Math.round(ab.x)}`)
}
await page.locator('[data-header-icons] [data-ai-consult]').click()
await page.waitForFunction(() => /coach/.test(location.hash))
check('tap ikon → Tanya AI', /coach/.test(page.url()))
await context.close()

// 6) 360 px
;({ context, page } = await open(360))
await page.goto(`${BASE}/`)
await page.waitForTimeout(800)
await seed(page)
await page.goto(`${BASE}/#training/plan`)
await page.reload()
await page.locator('[data-plan-view]').waitFor()
await page.waitForTimeout(500)
check('360 px: tanpa geser samping', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
await page.screenshot({ path: `${outDir}/03-360.png` })
await context.close()

check('tidak ada error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
