import { describe, expect, it } from 'vitest'
import type { PlanWorkout, TrainingPlan } from '../storage/types'
import { pacesFrom } from './generate'
import { REPACE_MIN_SEC, repacePlan, shouldRepace } from './repace'

const ref0 = { distanceKm: 10, timeSec: 3900, date: '2026-10-01' } // 6:30/km
const plan = (over: Partial<TrainingPlan> = {}): TrainingPlan => ({
  id: 'p1', status: 'active', createdAt: 0, updatedAt: 0, startDate: '2026-10-05',
  races: [
    { id: 'r1', name: 'Lomba 10K', date: '2027-01-17', distanceKm: 10, targetSec: 3600, goal: 'pb' },
    { id: 'r2', name: 'Fun 5K', date: '2027-02-20', distanceKm: 5, targetSec: null, goal: 'pb' },
  ],
  settings: { runDays: [1, 3, 5, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] },
  start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: ref0, source: 'strava' },
  evaluatedWeeks: [], holds: [], ...over,
})
const p = pacesFrom(ref0)!
let n = 0
const w = (date: string, kind: PlanWorkout['kind'], paceSec: [number, number] | null, extra: Partial<PlanWorkout> = {}): PlanWorkout =>
  ({ id: `w${n++}`, planId: 'p1', date, week: date, phase: 'build', kind, title: kind === 'quality' ? 'Tempo' : kind, distanceKm: 5, durationMin: null, paceSec, effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned', ...extra }) as PlanWorkout

describe('Paket I: pace Jadwal ikut lari acuan terbaru', () => {
  const faster = { distanceKm: 10, timeSec: 3780, date: '2026-12-15' } // 6:18/km → p10 −12
  const ws = [
    w('2026-12-10', 'easy', p.easy), // lampau
    w('2026-12-20', 'easy', p.easy),
    w('2026-12-21', 'long', [p.easy[0] + 5, p.easy[1] + 5]),
    w('2026-12-22', 'quality', p.tempo),
    w('2026-12-23', 'easy', p.easy, { status: 'done' }),
    w('2026-12-24', 'easy', p.easy, { edit: { original: {} as never, reason: 'other' as never, rest: false, at: 1 } }),
    w('2026-12-26', 'quality', [357, 363], { title: 'Pace lomba' }), // lomba r1 ber-target → tetap
    w('2027-01-17', 'race', [350, 370]), // r1 ber-target → tetap
    w('2027-02-01', 'quality', [372, 378], { title: 'Pace lomba' }), // r2 tanpa target → diskalakan
    w('2027-02-02', 'easy', null), // panduan effort
  ]
  it('sesi mendatang digeser sebesar selisih pace setara 10K; lampau/selesai/diubah/target/tanpa pace tetap', () => {
    const r = repacePlan(plan(), ws, faster, '2026-12-19', 5)!
    expect(r.toP10 - r.fromP10).toBe(-12)
    const by = new Map(r.changed.map((x) => [x.date, x.paceSec]))
    expect([...by.keys()].sort()).toEqual(['2026-12-20', '2026-12-21', '2026-12-22', '2027-02-01'])
    expect(by.get('2026-12-20')).toEqual([p.easy[0] - 12, p.easy[1] - 12])
    expect(by.get('2026-12-22')).toEqual([p.tempo[0] - 12, p.tempo[1] - 12])
    const sc = by.get('2027-02-01')!
    expect(sc[0]).toBeLessThan(372)
    expect(sc[0]).toBeGreaterThan(372 - 14)
    expect(r.plan.start.ref).toEqual(faster)
    expect(r.plan.repaced).toEqual({ at: 5, fromP10: 390, toP10: 378, refDate: '2026-12-15', count: 4 })
  })
  it('lebih lambat juga ikut (acuan lama sudah lewat 12 minggu)', () => {
    const slower = { distanceKm: 5, timeSec: 2000, date: '2026-12-01' }
    expect(shouldRepace(ref0, slower, '2027-01-10')).toBe(true)
    const r = repacePlan(plan(), ws, slower, '2027-01-10')!
    expect(r.toP10).toBeGreaterThan(r.fromP10)
  })
  it('tidak berubah: acuan sama, acuan lama masih baru & tidak ada bukti baru, selisih kecil, tanpa acuan', () => {
    expect(repacePlan(plan(), ws, ref0, '2026-12-19')).toBeNull()
    expect(repacePlan(plan(), ws, { ...ref0, date: '2026-09-01', timeSec: 3800 }, '2026-12-19')).toBeNull()
    expect(repacePlan(plan(), ws, { ...ref0, date: '2026-12-15', timeSec: 3900 - (REPACE_MIN_SEC - 1) * 10 }, '2026-12-19')).toBeNull()
    expect(repacePlan(plan({ start: { ...plan().start, ref: null } }), ws, faster, '2026-12-19')).toBeNull()
    expect(repacePlan(plan(), ws, null, '2026-12-19')).toBeNull()
  })
})

describe('0.11.5: dasar pace dari prediksi (force)', () => {
  const ws = [w('2026-12-20', 'easy', p.easy), w('2026-12-22', 'quality', p.tempo)]
  it('force menerima acuan yang lebih LAMA tanggalnya (prediksi lebih lambat) — cara biasa menolak', () => {
    const slower = { distanceKm: 10, timeSec: 4000, date: '2026-09-20' } // 6:40/km, dasar lebih lama
    expect(repacePlan(plan(), ws, slower, '2026-12-19', 5)).toBeNull()
    const r = repacePlan(plan(), ws, slower, '2026-12-19', 5, { force: true, source: 'prediction' })!
    expect(r.toP10 - r.fromP10).toBe(10)
    expect(r.plan.repaced?.source).toBe('prediction')
    expect(r.changed.find((x) => x.date === '2026-12-22')!.paceSec).toEqual([p.tempo[0] + 10, p.tempo[1] + 10])
  })
  it('force tetap memakai ambang 3 dtk/km dan menolak acuan yang sama persis', () => {
    expect(repacePlan(plan(), ws, { ...ref0, timeSec: ref0.timeSec + 20, date: '2026-12-01' }, '2026-12-19', 5, { force: true })).toBeNull()
    expect(repacePlan(plan(), ws, ref0, '2026-12-19', 5, { force: true })).toBeNull()
  })
})
