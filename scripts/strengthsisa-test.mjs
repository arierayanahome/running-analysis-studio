// 0.11.39: lembar sesi strength memberi tahu bila masih ada sesi yang belum ditutup. Data sintetis.
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const out = process.argv[2] ?? 'strengthsisa-out'
mkdirSync(out, { recursive: true })
let gagal = 0
const check = (n, ok, info = '') => { if (!ok) gagal++; console.log(`${ok ? '✓' : '✗'} ${n}${info ? ` — ${String(info).replace(/\s+/g, ' ')}` : ''}`) }
const wo = { id: 's', planId: 'p', week: '2026-12-28', date: '2027-01-01', phase: 'base', kind: 'strength', title: 'Strength: Core', distanceKm: null, durationMin: 20, paceSec: null, effort: '', description: '', key: false, strengthTemplateId: 'core', status: 'planned' }
const plan = { id: 'p', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-28', races: [{ id: 'r', name: 'Lomba Uji', date: '2027-01-31', distanceKm: 5, targetSec: 1800, goal: 'pb' }], settings: { runDays: [1, 3, 6], longRunDay: 6, strengthPerWeek: 1, recoveryEvery: 4, strengthTemplates: ['core'] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: ['2026-12-28'], holds: [] }
const set = (done) => ({ weightKg: null, reps: 10, seconds: null, done })
const lama = (templateId, name) => ({ id: 'lama', date: '2026-12-30', startedAt: Date.parse('2026-12-30T18:00:00+07:00'), finishedAt: null, templateId, name, rpe: null, notes: '', entries: [{ exerciseId: 'plank', target: { sets: 3, range: [8, 12], restSec: 60 }, sets: [set(true), set(false), set(false)] }] })
const br = await chromium.launch()
async function run(sesi) {
  const cx = await br.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
  const p = await cx.newPage()
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.clock.setFixedTime(new Date('2027-01-01T05:10:00+07:00'))
  await p.goto(`${BASE}/#dashboard`)
  await p.waitForTimeout(600)
  await p.evaluate(({ plan, wo, sesi }) => new Promise((r) => { const q = indexedDB.open('running-analysis-studio'); q.onsuccess = () => { const d = q.result, t = d.transaction(['trainingPlans', 'planWorkouts', 'strengthSessions'], 'readwrite'); t.objectStore('trainingPlans').put(plan); t.objectStore('planWorkouts').put(wo); if (sesi) t.objectStore('strengthSessions').put(sesi); t.oncomplete = () => { d.close(); r() } } }), { plan, wo, sesi })
  await p.reload()
  await p.locator('[data-today-strength-summary]').click()
  await p.locator('[data-strength-session]').waitFor()
  await p.waitForTimeout(300)
  const btn = p.locator('[data-strength-start]')
  const notice = p.locator('[data-strength-running]')
  const res = { notice: (await notice.count()) ? await notice.innerText() : '', label: (await btn.innerText()).trim() }
  await btn.scrollIntoViewIfNeeded()
  await p.screenshot({ path: `${out}/${sesi?.templateId ?? 'kosong'}.png` })
  await btn.click()
  await p.waitForURL(/#training\/strength/)
  await p.waitForTimeout(400)
  res.sesi = await p.evaluate(() => new Promise((r) => { const q = indexedDB.open('running-analysis-studio'); q.onsuccess = () => { const g = q.result.transaction('strengthSessions').objectStore('strengthSessions').getAll(); g.onsuccess = () => r(g.result) } }))
  check('tanpa error halaman', errs.length === 0, errs.join('; '))
  await cx.close()
  return res
}
const [kosong, lain, sama] = await Promise.all([run(null), run(lama('hips', 'Sesi lama')), run(lama('core', 'Core'))])
check('tanpa sesi lama: tidak ada pemberitahuan, sesi baru dimulai', !kosong.notice && kosong.label === 'Mulai sesi' && kosong.sesi.length === 1 && kosong.sesi[0].templateId === 'core', kosong.label)
check('sesi lain belum ditutup: nama, tanggal & set disebut', /Sesi lama · 30 Des 2026 · 1 dari 3 set selesai/.test(lain.notice), lain.notice)
check('tombol menyebut sesi lama; tidak membuat sesi baru', lain.label === 'Buka sesi yang belum ditutup' && lain.sesi.length === 1 && lain.sesi[0].id === 'lama', lain.label)
check('sesi yang sama belum ditutup: Lanjutkan sesi', sama.label === 'Lanjutkan sesi' && /Lanjutkan sesi itu/.test(sama.notice) && sama.sesi.length === 1, sama.label)
await br.close()
console.log(gagal ? `${gagal} gagal` : 'semua lulus')
process.exit(gagal ? 1 : 0)
