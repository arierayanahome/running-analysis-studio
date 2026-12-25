import { describe, expect, it } from 'vitest'
import type { PlanWorkout, TrainingPlan } from '../storage/types'
import type { CalendarRace } from '../race/calendar'
import { linkedPlanRace, syncPlanRace } from './syncRace'

const plan: TrainingPlan = {
  id: 'p1', status: 'active', createdAt: 0, updatedAt: 0, startDate: '2026-11-02',
  races: [
    { id: 'a', name: 'BTN 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' },
    { id: 'b', name: 'Tring 10K', date: '2027-04-04', distanceKm: 10, targetSec: null, goal: 'pb' },
  ],
  settings: { runDays: [1, 3, 5, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] },
  start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: { distanceKm: 10, timeSec: 3900, date: '2026-12-01' }, source: 'strava' },
  evaluatedWeeks: [], holds: [],
}
let n = 0
const w = (date: string, kind: PlanWorkout['kind'], title: string, paceSec: [number, number] | null, extra: Partial<PlanWorkout> = {}) =>
  ({ id: `w${n++}`, planId: 'p1', date, week: date, phase: 'build', kind, title, distanceKm: 5, durationMin: null, paceSec, effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned', ...extra }) as PlanWorkout
const cal = (o: Partial<CalendarRace> = {}): CalendarRace => ({ id: 'c1', name: 'BTN 5K', date: '2027-01-17', distanceKm: 5, registered: true, targetSec: 1800, createdAt: 0, ...o })

describe('Paket I: Jadwal lomba ↔ program', () => {
  const ws = [
    w('2026-12-10', 'quality', 'Pace lomba', [357, 363]), // lampau
    w('2027-01-05', 'quality', 'Pace lomba', [357, 363]),
    w('2027-01-07', 'quality', 'Pace lomba', [357, 363], { edit: { original: {} as never, reason: 'other' as never, rest: false, at: 1 } }),
    w('2027-01-10', 'quality', 'Tempo', [380, 390]),
    w('2027-01-17', 'race', 'BTN 5K', [350, 370]),
    w('2027-02-10', 'quality', 'Pace lomba', [400, 406]), // milik lomba berikutnya
  ]
  it('lomba program yang sama dikenali dari tanggal & jarak', () => {
    expect(linkedPlanRace(plan, cal())?.id).toBe('a')
    expect(linkedPlanRace(plan, cal({ date: '2027-01-18' }))).toBeNull()
    expect(linkedPlanRace(null, cal())).toBeNull()
  })
  it('target baru → lomba program & pace lomba sesi mendatang (bukan lampau/diubah/lomba lain) ikut', () => {
    const r = syncPlanRace(plan, ws, cal(), cal({ name: 'BTN Run 5K', targetSec: 1740 }), '2026-12-19', 7)!
    expect(r.plan.races[0]).toMatchObject({ name: 'BTN Run 5K', targetSec: 1740, goal: 'pb' })
    expect(r.plan.races[1]).toEqual(plan.races[1])
    expect(r.changed.map((x) => [x.date, x.paceSec])).toEqual([
      ['2027-01-05', [345, 351]],
      ['2027-01-17', [338, 358]],
    ])
  })
  it('target dihapus → pace lomba dari lari acuan; hanya nama → tanpa ubah sesi; tidak ada perubahan → null', () => {
    const r = syncPlanRace(plan, ws, cal(), cal({ targetSec: null }), '2026-12-19')!
    expect(r.plan.races[0]!.targetSec).toBeNull()
    expect(r.changed.find((x) => x.kind === 'race')!.paceSec![1]! - r.changed.find((x) => x.kind === 'race')!.paceSec![0]!).toBe(4)
    expect(syncPlanRace(plan, ws, cal(), cal({ name: 'Baru' }), '2026-12-19')!.changed).toEqual([])
    expect(syncPlanRace(plan, ws, cal(), cal(), '2026-12-19')).toBeNull()
    expect(syncPlanRace(plan, ws, cal({ date: '2027-03-01' }), cal({ date: '2027-03-01', targetSec: 1 }), '2026-12-19')).toBeNull()
  })
})
