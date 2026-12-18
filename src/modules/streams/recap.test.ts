import { describe, expect, it } from 'vitest'
import type { Activity, PlanWorkout, RunType } from '../storage/types'
import { buildRecap, type TypeSource } from './recap'

const act = (id: string, date: string, km: number): Activity => ({
  id, source: 'gpx', dedupeKey: id, name: `Lari ${id}`, sport: 'run', sportRaw: 'running', startTime: Date.parse(`${date}T06:00:00+07:00`), date,
  distanceKm: km, movingSec: km * 400, elapsedSec: null, elevationGainM: null, avgHr: null, maxHr: null, importedAt: 0,
})
const wk = (id: string, date: string, kind: PlanWorkout['kind'], title: string, km: number | null, status: PlanWorkout['status'] = 'planned'): PlanWorkout => ({
  id, planId: 'p', date, week: '2026-12-07', phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '', key: kind !== 'easy', strengthTemplateId: null, status,
})
const types = (xs: [string, RunType, TypeSource][]) => new Map(xs.map(([id, type, source]) => [id, { type, source }]))

describe('rekap', () => {
  const workouts = [
    wk('w1', '2026-12-08', 'easy', 'Easy', 5),
    wk('w2', '2026-12-10', 'quality', 'Interval', 6),
    wk('w3', '2026-12-11', 'strength', 'Strength', null),
    wk('w4', '2026-12-12', 'easy', 'Easy', 5),
    wk('w5', '2026-12-13', 'long', 'Long run', 10),
    wk('w6', '2026-12-14', 'easy', 'Easy', 5),
  ]
  const acts = [act('a1', '2026-12-08', 5), act('a2', '2026-12-10', 6), act('a3', '2026-12-12', 5.3), act('a4', '2026-12-09', 3), act('x', '2026-12-15', 8)]

  it('status per sesi, lari tambahan, volume & porsi santai', () => {
    const r = buildRecap({
      from: '2026-12-07', to: '2026-12-14', today: '2026-12-14', activities: acts, workouts,
      types: types([['a1', 'easy', 'confirmed'], ['a2', 'fartlek', 'confirmed'], ['a3', 'fartlek', 'suggested']]),
    })
    const st = Object.fromEntries(r.sessions.map((s) => [s.workout.id, s.status]))
    expect(st).toEqual({ w1: 'match', w2: 'match', w4: 'harder', w5: 'missed' })
    expect(r.extras.map((e) => e.activityId)).toEqual(['a4'])
    expect(r.counts).toMatchObject({ planned: 4, done: 3, match: 2, harder: 1, missed: 1 })
    expect(r.actualKm).toBe(19.3)
    expect(r.plannedKm).toBe(26)
    // diketahui: easy 5, keras 6 + 5,3 → santai 5 / 16,3 = 31%; a4 tanpa jenis
    expect(r.mix.easyPct).toBe(31)
    expect(r.mix.unknownKm).toBe(3)
    expect(r.plannedEasyPct).toBe(77)
    expect(r.suggestedOnly).toBe(1)
    expect(r.untyped).toBe(1)
    expect(r.headline).toBe('3 dari 4 sesi terencana dijalani · 1 lebih berat · 1 terlewat · 1 lari tambahan · porsi santai 31% (rencana 77%)')
  })

  it('sesi mendatang & dilewati; lari tanpa jenis = dijalani (jenis belum diketahui)', () => {
    const ws = [wk('w1', '2026-12-08', 'easy', 'Easy', 5), wk('w2', '2026-12-09', 'easy', 'Easy', 5, 'skipped'), wk('w3', '2026-12-13', 'long', 'Long', 10)]
    const r = buildRecap({ from: '2026-12-07', to: '2026-12-14', today: '2026-12-10', activities: [act('a1', '2026-12-08', 5)], workouts: ws, types: new Map() })
    expect(r.sessions.map((s) => s.status)).toEqual(['done-unknown', 'skipped', 'upcoming'])
    expect(r.headline.startsWith('1 dari 2 sesi terencana dijalani')).toBe(true)
    expect(r.mix.easyPct).toBeNull()
  })

  it('tanpa program: hanya lari, porsi santai, tanpa lari tambahan', () => {
    const r = buildRecap({ from: '2026-12-01', to: '2027-01-01', today: '2026-12-17', activities: acts, workouts: null, types: types([['a1', 'easy', 'confirmed'], ['a2', 'interval', 'confirmed']]) })
    expect(r.sessions).toHaveLength(0)
    expect(r.extras).toHaveLength(0)
    expect(r.plannedKm).toBeNull()
    expect(r.runs).toHaveLength(5)
    // 10M: hanya 11 dari 27,3 km berjenis (< 50%) → porsi santai tidak ditampilkan
    expect(r.mix).toMatchObject({ easyPct: null, typedRuns: 2, totalRuns: 5 })
    expect(r.headline).toBe('5 lari')
  })
  it('10M: porsi santai muncul bila ≥ 50% km berjenis', () => {
    const r = buildRecap({ from: '2026-12-01', to: '2027-01-01', today: '2026-12-17', activities: acts, workouts: null, types: types([['a1', 'easy', 'confirmed'], ['a2', 'interval', 'confirmed'], ['x', 'easy', 'suggested']]) })
    expect(r.mix).toMatchObject({ easyPct: 68, typedRuns: 3, totalRuns: 5 })
    expect(r.headline).toBe('5 lari · porsi santai 68%')
  })
})
