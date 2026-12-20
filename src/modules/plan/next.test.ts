import { describe, expect, it } from 'vitest'
import type { PlanWorkout } from '../storage/types'
import { nextUp } from './next'
import type { WorkoutMatch } from './track'

const w = (id: string, date: string, kind: PlanWorkout['kind'], title: string, km: number | null, extra: Partial<PlanWorkout> = {}): PlanWorkout => ({
  id, planId: 'p', date, week: '2026-12-14', phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned', ...extra,
})
const T = '2026-12-20'
const none = new Map<string, WorkoutMatch>()

describe('11N latihan berikutnya (header)', () => {
  it('sesi hari ini belum selesai: lari dulu, strength sesudahnya', () => {
    const r = nextUp([w('s', T, 'strength', 'Strength', null), w('a', T, 'easy', 'Easy run', 6), w('b', '2026-12-22', 'long', 'Long run', 12)], none, T)
    expect(r).toEqual({ today: 'pending', day: 'Hari ini', date: T, items: ['Easy run 6 km', 'Strength'] })
  })
  it('hari ini selesai → besok; hari istirahat → hari terdekat', () => {
    const ws = [w('a', T, 'easy', 'Easy run', 6), w('b', '2026-12-21', 'quality', 'Tempo', 7.5)]
    const done = new Map<string, WorkoutMatch>([['a', { by: 'activity', km: 6, label: 'Lari' }]])
    expect(nextUp(ws, done, T)).toMatchObject({ today: 'done', day: 'Besok', items: ['Tempo 7,5 km'] })
    expect(nextUp([w('c', '2026-12-24', 'long', 'Long run', 12)], none, T)).toMatchObject({ today: 'rest', day: 'Kamis', items: ['Long run 12 km'] })
    expect(nextUp([w('d', '2027-01-03', 'race', 'Lomba X — 10 km', 10)], none, T)).toMatchObject({ day: '3 Jan', items: ['Lomba X — 10 km'] })
  })
  it('penyesuaian: istirahat dilewati, dipendekkan pakai label baru; tanpa sesi → null', () => {
    const rest = w('a', T, 'easy', 'Easy run', 6, { adjustment: { decision: 'applied', to: 'rest', km: null, reason: '', at: 1 } })
    const short = w('b', '2026-12-21', 'long', 'Long run', 12, { adjustment: { decision: 'applied', to: 'shorten', km: 8, reason: '', at: 1 } })
    expect(nextUp([rest, short], none, T)).toMatchObject({ today: 'rest', day: 'Besok', items: ['Long run dipendekkan · 8 km'] })
    expect(nextUp([w('x', '2026-12-01', 'easy', 'Easy run', 5)], none, T)).toBeNull()
  })
})
