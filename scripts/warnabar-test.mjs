// 0.11.39: warna bar Jarak (lewat rencana) & Cadence di Latihan hari ini. Data sintetis.
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const out = process.argv[2] ?? 'warnabar-out'
mkdirSync(out, { recursive: true })
let gagal = 0
const check = (n, ok, info = '') => { if (!ok) gagal++; console.log(`${ok ? '✓' : '✗'} ${n}${info ? ` — ${String(info).replace(/\s+/g, ' ')}` : ''}`) }
const plan = { id: 'p', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-28', races: [{ id: 'r', name: 'Lomba Uji', date: '2027-01-31', distanceKm: 5, targetSec: 1800, goal: 'pb' }], settings: { runDays: [1, 3, 6], longRunDay: 6, strengthPerWeek: 1, recoveryEvery: 4, strengthTemplates: ['core'] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: ['2026-12-28'], holds: [] }
const wo = { id: 's', planId: 'p', week: '2026-12-28', date: '2027-01-01', phase: 'base', kind: 'long', title: 'Long run', distanceKm: 8.5, durationMin: null, paceSec: [405, 435], effort: '', description: '', key: true, strengthTemplateId: null, status: 'planned' }
const lari = (km) => ({ id: 'a', source: 'strava', dedupeKey: 'a', name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.parse('2027-01-01T06:00:00+07:00'), date: '2027-01-01', distanceKm: km, movingSec: km * 420, elapsedSec: km * 420, elevationGainM: 0, avgHr: 138, maxHr: 160, importedAt: 1, checkedAt: 1 })
const br = await chromium.launch()
async function run(km, width = 412) {
  const cx = await br.newContext({ ...devices['Pixel 7'], viewport: { width, height: 900 }, timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
  const p = await cx.newPage()
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.clock.setFixedTime(new Date('2027-01-01T08:10:00+07:00'))
  await p.goto(`${BASE}/#dashboard`)
  await p.waitForTimeout(600)
  await p.evaluate(({ plan, wo, run }) => new Promise((r) => { const q = indexedDB.open('running-analysis-studio'); q.onsuccess = () => { const d = q.result, t = d.transaction(['trainingPlans', 'planWorkouts', 'activities'], 'readwrite'); t.objectStore('trainingPlans').put(plan); t.objectStore('planWorkouts').put(wo); t.objectStore('activities').put(run); t.oncomplete = () => { d.close(); r() } } }), { plan, wo, run: lari(km) })
  await p.reload()
  const bar = p.locator('[data-today-actual="plan"] [data-bar="km"]')
  await bar.waitFor()
  await bar.screenshot({ path: `${out}/km-${km}-${width}.png` })
  const res = await bar.evaluate((e) => { const x = e.querySelector('[data-km-extra]'), f = e.querySelector('[data-km-fill]'); return { text: e.innerText.replace(/\s+/g, ' '), level: e.querySelector('[data-km-over]')?.dataset.kmOver ?? null, extra: x && getComputedStyle(x).backgroundColor, fill: getComputedStyle(f).backgroundColor, width: parseFloat(f.style.width), h: e.offsetHeight } })
  check(`${km} km (${width} px): tanpa error halaman`, errs.length === 0, errs.join('; '))
  await cx.close()
  return res
}
const [jauh, dikit, kurang, kecil] = await Promise.all([run(11), run(9), run(6), run(11, 360)])
check('11 dari 8,5 km: +2,5 km, kelebihan oranye mulai dari garis rencana', /11 \/ 8,5 km · \+2,5 km/.test(jauh.text) && jauh.level === 'much' && Math.abs(jauh.width - 77.3) < 0.2 && jauh.extra !== jauh.fill, `${jauh.text} ${jauh.extra}`)
check('9 dari 8,5 km: +0,5 km, warna lain dari oranye & dari isi bar', /\+0,5 km/.test(dikit.text) && dikit.level === 'slight' && dikit.extra !== jauh.extra && dikit.extra !== dikit.fill, `${dikit.text} ${dikit.extra}`)
check('6 dari 8,5 km: persen seperti biasa, tanpa bagian kelebihan', /6 \/ 8,5 km · 71%/.test(kurang.text) && !kurang.extra && !kurang.level, kurang.text)
check('360 px: tinggi baris sama', kecil.h === jauh.h, `${kecil.h} px`)
await br.close()
console.log(gagal ? `${gagal} gagal` : 'semua lulus')
process.exit(gagal ? 1 : 0)
