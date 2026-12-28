/**
 * Audit relasi nilai antar halaman (0.11.4): angka rencana yang sama harus sama di semua halaman
 * setelah saran harian dipakai (istirahat / dipendekkan).
 */
import { describe, expect, it } from 'vitest'
import { ringkasWeek } from '../ringkas/ringkas'
import { weekSummaries } from '../plan/track'
import { buildMonthly } from '../streams/monthly'
import { buildWeekly } from '../insights/weekly'
import type { PlanSettings, PlanWorkout } from '../storage/types'

const W = (id: string, date: string, week: string, km: number, extra: Partial<PlanWorkout> = {}): PlanWorkout =>
  ({ id, planId: 'p', date, week, phase: 'build', kind: 'easy', title: 'Easy run', distanceKm: km, durationMin: null, paceSec: [450, 430], effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned', ...extra }) as PlanWorkout
const rest = { adjustment: { decision: 'applied', to: 'rest' } } as unknown as Partial<PlanWorkout>
const shorten = { adjustment: { decision: 'applied', to: 'shorten', km: 10 } } as unknown as Partial<PlanWorkout>

describe('rencana efektif sama di Ringkas, Jadwal, Progres bulanan, Rekap mingguan', () => {
  const ws = [
    W('a', '2026-12-28', '2026-12-28', 6, rest),
    W('b', '2026-12-31', '2026-12-28', 8, { kind: 'quality', title: 'Tempo', key: true }),
    W('c', '2027-01-02', '2026-12-28', 16, { kind: 'long', title: 'Long run', key: true, ...shorten }),
  ]
  it('Beranda Ringkas = kolom Rencana Jadwal (istirahat & dipendekkan ikut)', () => {
    const r = ringkasWeek({ today: '2026-12-28', activities: [], workouts: ws, matches: new Map(), planRaces: [] })
    const j = weekSummaries(ws, [], new Map(), '2026-12-28')[0]!
    expect(j.plannedKm).toBe(18)
    expect(r.plannedKm).toBe(j.plannedKm)
    expect(r.sessionsPlanned).toBe(2)
  })
  it('Progres bulanan memakai rencana efektif', () => {
    const m = buildMonthly({ activities: [], types: new Map(), ym: '2026-12', today: '2026-12-28', workouts: ws })
    expect(m.plan?.plannedKm).toBe(8)
  })
  it('Rekap mingguan: fokus minggu ini memakai rencana efektif', () => {
    const settings = { runDays: [1, 4, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] } as unknown as PlanSettings
    const r = buildWeekly({ week: '2026-12-21', today: '2026-12-28', activities: [], types: new Map(), strength: [], plan: { settings, workouts: ws, holds: [] }, checkins: [], shoes: [] })
    expect(r.focus.plannedKm).toBe(18)
    expect(r.focus.keySessions.map((k) => k.km)).toEqual([8, 10])
  })
})
