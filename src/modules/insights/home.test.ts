import { describe, expect, it } from 'vitest'
import type { Activity, PlanWorkout, StrengthSession } from '../storage/types'
import { buildHome, groupInsights, mondayOf, reminderLabel, sortInsights, type Insight } from './home'

let seq = 0
const run = (date: string, km: number, pace = 420, hr: number | null = 150): Activity => ({
  id: `a${++seq}`,
  source: 'strava',
  dedupeKey: `k${seq}`,
  name: `Lari ${date}`,
  sport: 'run',
  sportRaw: 'Run',
  startTime: Date.parse(`${date}T06:00:00Z`),
  date,
  distanceKm: km,
  movingSec: km * pace,
  elapsedSec: km * pace,
  elevationGainM: km * 5,
  avgHr: hr,
  maxHr: null,
  importedAt: 0,
})
/** Sen 6, Rab 6, Sab long */
function weeks(from: string, to: string, long = 10): Activity[] {
  const out: Activity[] = []
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const d = new Date(t).toISOString().slice(0, 10)
    const wd = new Date(t).getUTCDay()
    if (wd === 1 || wd === 3) out.push(run(d, 6))
    if (wd === 6) out.push(run(d, long))
  }
  return out
}
const empty = new Map()
const settings = { runDays: [0, 2, 5], longRunDay: 5, strengthPerWeek: 2 as const, recoveryEvery: 4 as const, strengthTemplates: [] }
const w = (date: string, kind: PlanWorkout['kind'], km: number | null): PlanWorkout => ({ id: date + kind, planId: 'p', date, week: mondayOf(date), phase: 'base', kind, title: kind, distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned' })

describe('buildHome', () => {
  it('tanpa data: tanpa insight, tanpa lomba', () => {
    const r = buildHome({ today: '2026-12-17', activities: [], types: empty, pending: 0, strength: [], plan: null })
    expect(r.insights).toEqual([])
    expect(r.race).toBeNull()
    expect(r.lastMonth).toBeNull()
    expect(r.week.from).toBe('2026-12-14')
  })

  it('lonjakan long run baru-baru ini → peringatan paling atas', () => {
    const acts = [...weeks('2026-09-01', '2026-12-10'), run('2026-12-12', 15)]
    const r = buildHome({ today: '2026-12-17', activities: acts, types: empty, pending: 2, strength: [], plan: null })
    expect(r.insights[0]!.id).toBe('recent-long')
    expect(r.insights[0]!.advice).toMatch(/10%/)
    expect(r.insights.some((i) => i.id === 'pending' && i.to?.join('/') === 'runs/history/pending')).toBe(true)
    expect(r.insights.every((i) => i.confidence !== 'low')).toBe(true)
    expect(r.lastMonth?.ym).toBe('2026-11')
  })

  it('program: lomba berikutnya, sesi terlewat, strength di bawah target', () => {
    const acts = weeks('2026-11-01', '2026-12-13')
    const strength: StrengthSession[] = [{ id: 's', date: '2026-12-15', startedAt: 0, finishedAt: 1, templateId: null, name: 'S', entries: [], rpe: null, notes: '' }]
    const plan = {
      races: [
        { id: 'r0', name: 'Lama', date: '2026-10-01', distanceKm: 5, targetSec: null },
        { id: 'r1', name: '10K April', date: '2027-04-04', distanceKm: 10, targetSec: null },
      ],
      settings,
      workouts: [w('2026-12-14', 'easy', 6), w('2026-12-16', 'easy', 6), w('2026-12-19', 'long', 12)],
    }
    const r = buildHome({ today: '2026-12-17', activities: acts, types: empty, pending: 0, strength, plan })
    expect(r.race?.name).toBe('10K April')
    expect(r.race?.daysLeft).toBe(108)
    expect(r.insights.find((i) => i.id === 'plan-missed')?.title).toMatch(/^2 sesi/)
    expect(r.insights.find((i) => i.id === 'strength')?.title).toBe('Strength minggu ini 1 dari 2')
    expect(r.week.strengthDone).toBe(1)
    expect(r.week.recap.plannedKm).toBe(24)
  })

  it('prediksi lomba: target dibandingkan hanya bila keyakinan cukup', () => {
    const acts = weeks('2026-11-01', '2026-12-13')
    const tempo = run('2026-12-10', 8, 300, 165)
    const types = new Map([[tempo.id, { type: 'tempo' as const, source: 'confirmed' as const }]])
    const plan = { races: [{ id: 'r1', name: '10K April', date: '2027-04-04', distanceKm: 10, targetSec: 2700 }], settings, workouts: [] }
    const r = buildHome({ today: '2026-12-17', activities: [...acts, tempo], types, pending: 0, strength: [], plan })
    expect(r.prediction.confidence).toBe('high')
    expect(r.target?.status).toBe('behind')
    const i = r.insights.find((x) => x.id === 'prediction')!
    expect(i.title).toMatch(/^Prediksi 10K April: /)
    expect(i.to?.join('/')).toBe('runs/progress/prediction')
    // hanya lari santai → keyakinan rendah → tanpa perbandingan target
    const easy = buildHome({ today: '2026-12-17', activities: acts, types: empty, pending: 0, strength: [], plan })
    expect(easy.prediction.confidence).toBe('low')
    expect(easy.target).toBeNull()
    expect(easy.insights.some((x) => x.id === 'prediction')).toBe(false)
  })

  it('prediksi melewati lomba santai; chip lomba tetap lomba terdekat', () => {
    const acts = weeks('2026-11-01', '2026-12-13')
    const tempo = run('2026-12-10', 8, 300, 165)
    const types = new Map([[tempo.id, { type: 'tempo' as const, source: 'confirmed' as const }]])
    const plan = {
      races: [
        { id: 'f', name: 'Fun 5K', date: '2027-01-10', distanceKm: 5, targetSec: 2700, goal: 'fun' as const },
        { id: 'p', name: '10K April', date: '2027-04-04', distanceKm: 10, targetSec: 2700 },
      ],
      settings,
      workouts: [],
    }
    const r = buildHome({ today: '2026-12-17', activities: [...acts, tempo], types, pending: 0, strength: [], plan })
    expect(r.race?.name).toBe('Fun 5K')
    expect(r.predRaceName).toBe('10K April')
    expect(r.prediction.distanceKm).toBe(10)
    expect(r.insights.find((x) => x.id === 'prediction')!.title).toMatch(/^Prediksi 10K April: /)
  })

  it('data lama → ajakan import', () => {
    const r = buildHome({ today: '2026-12-17', activities: weeks('2026-10-01', '2026-11-30'), types: empty, pending: 0, strength: [], plan: null })
    const s = r.insights.find((i) => i.id === 'stale')!
    expect(s.title).toMatch(/hari lalu/)
    expect(r.daysSinceRun).toBeGreaterThan(7)
  })

  it('urutan: peringatan → info → kabar baik, keyakinan tinggi dulu', () => {
    const mk = (id: string, tone: Insight['tone'], confidence: Insight['confidence']): Insight => ({ id, tone, confidence, title: id, text: '', advice: null, to: null })
    expect(sortInsights([mk('a', 'ok', 'high'), mk('b', 'info', 'high'), mk('c', 'warn', 'medium'), mk('d', 'warn', 'high')]).map((i) => i.id)).toEqual(['d', 'c', 'b', 'a'])
  })
})

describe('groupInsights & reminderLabel (15A)', () => {
  const i = (id: string, tone: Insight['tone'], title = id) => ({ id, tone, title }) as Insight
  it('memisahkan perlu perhatian, info, pengingat', () => {
    const g = groupInsights([i('w', 'warn'), i('backup', 'warn'), i('x', 'info'), i('parq-none', 'info'), i('ok', 'ok')])
    expect(g.attention.map((x) => x.id)).toEqual(['w'])
    expect(g.info.map((x) => x.id)).toEqual(['x', 'ok'])
    expect(g.reminders.map((x) => x.id)).toEqual(['backup', 'parq-none'])
  })
  it('label pendek pengingat', () => {
    expect(reminderLabel(i('checkup-none', 'info', 'Belum ada hasil medical checkup'))).toBe('Medical checkup')
    expect(reminderLabel(i('parq-none', 'info'))).toBe('PAR-Q+')
    expect(reminderLabel(i('backup', 'info', 'Data belum pernah dicadangkan'))).toBe('Cadangan data')
    expect(reminderLabel(i('backup', 'info', 'Cadangan terakhir 20 hari lalu'))).toBe('Cadangan data · 20 hari lalu')
  })
})
