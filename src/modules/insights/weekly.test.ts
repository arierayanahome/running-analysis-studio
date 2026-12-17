import { describe, expect, it } from 'vitest'
import type { Activity, Checkin, PlanWorkout } from '../storage/types'
import { buildWeekly, lastWeekOf, showWeeklyOnHome } from './weekly'

let seq = 0
const run = (date: string, km: number): Activity => ({ id: `a${++seq}`, source: 'strava', dedupeKey: `k${seq}`, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00Z`), date, distanceKm: km, movingSec: km * 400, elapsedSec: km * 400, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 0 })
const w = (date: string, kind: PlanWorkout['kind'], km: number | null, o: Partial<PlanWorkout> = {}): PlanWorkout => ({ id: `${date}-${kind}`, planId: 'p', date, week: '', phase: 'build', kind, title: kind === 'quality' ? 'Tempo' : kind === 'long' ? 'Long run' : 'Easy run', distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '', key: kind === 'quality' || kind === 'long', strengthTemplateId: null, status: 'planned', ...o })
const ci = (date: string, o: Partial<Checkin> = {}): Checkin => ({ id: `checkin-${date}`, date, sleepHours: 7, sleepQuality: 3, fatigue: 2, soreness: 2, pain: [], notes: '', createdAt: 0, updatedAt: 0, ...o })
const settings = { runDays: [1, 3, 6], longRunDay: 6, strengthPerWeek: 2 as const, recoveryEvery: 4 as const, strengthTemplates: [] }
// 3 minggu sebelumnya: 20 km/minggu (6+6+8)
const base = ['2026-11-16', '2026-11-23', '2026-11-30'].flatMap((m) => {
  const d = (n: number) => new Date(Date.parse(`${m}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
  return [run(d(0), 6), run(d(2), 6), run(d(5), 8)]
})
const W = '2026-12-07'

describe('buildWeekly', () => {
  it('Senin–Rabu tampil di Beranda; minggu lalu = Senin sebelumnya', () => {
    expect(lastWeekOf('2026-12-14')).toBe('2026-12-07')
    expect(lastWeekOf('2026-12-20')).toBe('2026-12-07')
    expect(showWeeklyOnHome('2026-12-16')).toBe(true)
    expect(showWeeklyOnHome('2026-12-17')).toBe(false)
  })

  it('rencana vs aktual, sesi kunci, disesuaikan, perubahan volume, fokus minggu depan', () => {
    const acts = [...base, run('2026-12-07', 6), run('2026-12-13', 12)]
    const workouts = [
      w('2026-12-07', 'easy', 6),
      w('2026-12-09', 'quality', 8, { adjustment: { decision: 'applied', to: 'rest', km: null, reason: 'Nyeri', at: 1 } }),
      w('2026-12-13', 'long', 12),
      w('2026-12-14', 'easy', 6),
      w('2026-12-16', 'quality', 8),
      w('2026-12-20', 'long', 13),
    ]
    const r = buildWeekly({ week: W, today: '2026-12-14', activities: acts, types: new Map(), strength: [], plan: { settings, workouts, holds: [{ week: '2026-12-14', reason: 'Minggu lalu < 60%', fromKm: 27, toKm: 24 }] }, checkins: [] })
    expect(r.runDataComplete).toBe(true)
    expect(r.run).toMatchObject({ km: 18, plannedKm: 26, sessionsDone: 2, sessionsDue: 2, keyPlanned: 2, keyDone: 1, adjusted: 1, longestKm: 12, baseKm: 20, changePct: -10 })
    expect(r.strength).toEqual({ done: 0, target: 2 })
    expect(r.notes.map((n) => n.id)).toEqual(['w-long'])
    expect(r.focus).toMatchObject({ week: '2026-12-14', plannedKm: 27, hold: 'Minggu lalu < 60%' })
    expect(r.focus.keySessions.map((k) => k.title)).toEqual(['Tempo', 'Long run'])
    expect(r.focus.advice).toMatch(/Tahan km/)
  })

  it('lari minggu itu belum di-import → data tidak lengkap, tanpa catatan volume', () => {
    const workouts = [w('2026-12-07', 'easy', 6), w('2026-12-13', 'long', 12)]
    const r = buildWeekly({ week: W, today: '2026-12-14', activities: [...base, run('2026-12-07', 6)], types: new Map(), strength: [], plan: { settings, workouts, holds: [] }, checkins: [] })
    expect(r.runDataComplete).toBe(false)
    expect(r.notes).toEqual([])
  })

  it('pemulihan: rata-rata hanya bila ≥ 3 hari; nyeri berulang → catatan & fokus hati-hati', () => {
    const knee = { area: 'knee' as const, side: 'L' as const, score: 3 }
    const cis = [ci('2026-12-10', { pain: [knee], fatigue: 4 }), ci('2026-12-12', { pain: [knee], sleepHours: 5 }), ci('2026-12-13', { pain: [{ ...knee, score: 4 }] })]
    const r = buildWeekly({ week: W, today: '2026-12-14', activities: [...base, run('2026-12-08', 6), run('2026-12-13', 8)], types: new Map(), strength: [], plan: null, checkins: cis })
    expect(r.recovery).toMatchObject({ days: 3, enough: true, sleepAvg: 6.3, fatigueAvg: 2.7, sorenessAvg: 2 })
    expect(r.recovery.pains).toEqual([{ label: 'Lutut kiri', max: 4, days: 3 }])
    expect(r.notes[0]!.title).toBe('Nyeri lutut kiri berulang (3 dari 5 hari)')
    expect(r.focus.advice).toMatch(/check-in dulu/)
    const few = buildWeekly({ week: W, today: '2026-12-14', activities: base, types: new Map(), strength: [], plan: null, checkins: [ci('2026-12-10')] })
    expect(few.recovery).toMatchObject({ days: 1, enough: false, sleepAvg: null })
  })

  it('minggu tanpa jadwal program: tanpa rencana km & target strength', () => {
    const r = buildWeekly({ week: '2026-11-30', today: '2026-12-14', activities: base, types: new Map(), strength: [], plan: { settings, workouts: [w('2026-12-09', 'quality', 8)], holds: [] }, checkins: [] })
    expect(r.run.plannedKm).toBeNull()
    expect(r.strength.target).toBeNull()
    expect(r.focus.plannedKm).toBe(8)
  })
})
