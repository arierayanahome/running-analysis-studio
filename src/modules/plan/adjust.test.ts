import { describe, expect, it } from 'vitest'
import type { Checkin, PlanWorkout } from '../storage/types'
import { buildRecap } from '../streams/recap'
import { adjustedLabel, suggestAdjustment, upcomingRecoveryAdjust } from './adjust'
import { effectiveStatus } from './track'

const T = '2026-12-17'
const w = (kind: PlanWorkout['kind'], km: number | null, o: Partial<PlanWorkout> = {}): PlanWorkout => ({
  id: `w-${kind}`, planId: 'p', date: T, week: '2026-12-14', phase: 'build', kind, title: kind === 'quality' ? 'Tempo' : kind === 'long' ? 'Long run' : 'Easy run',
  distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '', key: kind !== 'easy', strengthTemplateId: null, status: 'planned', ...o,
})
const ci = (date: string, o: Partial<Checkin> = {}): Checkin => ({ id: `checkin-${date}`, date, sleepHours: 7, sleepQuality: 3, fatigue: 2, soreness: 2, pain: [], notes: '', createdAt: 0, updatedAt: 0, ...o })

describe('suggestAdjustment', () => {
  it('tanpa check-in hari ini atau kondisi normal → tanpa saran', () => {
    expect(suggestAdjustment(w('quality', 8), [], T)).toBeNull()
    expect(suggestAdjustment(w('quality', 8), [ci(T)], T)).toBeNull()
  })

  it('lelah/tidur kurang: tempo → easy 60%, long → dipotong 30%, easy tidak diubah', () => {
    const c = [ci(T, { fatigue: 4, sleepHours: 5.5 })]
    const q = suggestAdjustment(w('quality', 8), c, T)!
    expect(q).toMatchObject({ to: 'easy', km: 5, reason: 'Lelah 4/5 · tidur 5,5 jam' })
    expect(suggestAdjustment(w('long', 16), c, T)).toMatchObject({ to: 'shorten', km: 11 })
    expect(suggestAdjustment(w('easy', 6), c, T)).toBeNull()
    expect(suggestAdjustment(w('strength', null), c, T)).toBeNull()
    expect(suggestAdjustment(w('race', 10), c, T)).toBeNull()
  })

  it('nyeri ≥ 5/10 hari ini → istirahat (termasuk easy run) + saran medis', () => {
    const s = suggestAdjustment(w('easy', 6), [ci(T, { pain: [{ area: 'knee', side: 'L', score: 6 }] })], T)!
    expect(s.to).toBe('rest')
    expect(s.reason).toBe('Nyeri lutut kiri 6/10')
    expect(s.note).toMatch(/dokter atau fisioterapis/)
  })

  it('nyeri ringan berulang 3 dari 5 hari dan masih terasa hari ini → istirahat; sudah hilang hari ini → tidak', () => {
    const past = [ci('2026-12-14', { pain: [{ area: 'shin', side: 'R', score: 2 }] }), ci('2026-12-16', { pain: [{ area: 'shin', side: 'R', score: 3 }] })]
    const s = suggestAdjustment(w('easy', 6), [...past, ci(T, { pain: [{ area: 'shin', side: 'R', score: 2 }] })], T)!
    expect(s.reason).toBe('Nyeri tulang kering kanan 2/10 (3 dari 5 hari)')
    expect(suggestAdjustment(w('easy', 6), [...past, ci(T)], T)).toBeNull()
  })

  it('sesi yang sudah diputuskan / bukan hari ini → tanpa saran', () => {
    const c = [ci(T, { fatigue: 5 })]
    expect(suggestAdjustment(w('quality', 8, { status: 'skipped' }), c, T)).toBeNull()
    expect(suggestAdjustment(w('quality', 8, { date: '2026-12-18' }), c, T)).toBeNull()
  })
})

describe('status & rekap sesi yang disesuaikan', () => {
  const rest = w('quality', 8, { date: '2026-12-15', adjustment: { decision: 'applied', to: 'rest', km: null, reason: 'Nyeri lutut kiri 6/10', at: 1 } })
  it('istirahat karena kondisi badan bukan "terlewat"', () => {
    expect(effectiveStatus(rest, undefined, T)).toBe('adjusted')
    expect(effectiveStatus({ ...rest, adjustment: { ...rest.adjustment!, decision: 'kept' } }, undefined, T)).toBe('missed')
    expect(adjustedLabel(rest.adjustment!)).toBe('Istirahat / latihan tanpa benturan')
  })
  it('rekap: dihitung "disesuaikan", tidak menambah terlewat; tempo → easy dibandingkan dengan easy', () => {
    const easy = w('quality', 8, { id: 'w2', date: '2026-12-16', adjustment: { decision: 'applied', to: 'easy', km: 5, reason: 'Lelah 4/5', at: 1 } })
    const run = { id: 'a1', source: 'gpx' as const, dedupeKey: 'k', name: 'Lari', sport: 'run' as const, sportRaw: 'run', startTime: 0, date: '2026-12-16', distanceKm: 5, movingSec: 1900, elapsedSec: 1900, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 0 }
    const r = buildRecap({ from: '2026-12-14', to: '2026-12-21', today: T, activities: [run], types: new Map([['a1', { type: 'easy' as const, source: 'confirmed' as const }]]), workouts: [rest, easy] })
    expect(r.counts.adjusted).toBe(1)
    expect(r.counts.missed).toBe(0)
    expect(r.sessions.find((s) => s.workout.id === 'w2')!.status).toBe('match')
    expect(r.headline).toMatch(/1 dari 1 sesi terencana dijalani/)
    expect(r.headline).toMatch(/1 diistirahatkan/)
  })
})

describe('upcomingRecoveryAdjust (Paket R)', () => {
  const rec = { raceName: 'Lomba 10K', day: 6, windowDays: 7 }
  it('sesi berat besok masih di masa pemulihan → saran easy 60% dengan H+ hari sesi', () => {
    const s = upcomingRecoveryAdjust(w('long', 14, { date: '2026-12-18' }), rec, 1)!
    expect(s).toMatchObject({ to: 'easy', km: 8.5, source: 'recovery', reason: 'Pemulihan Lomba 10K (H+7 dari ±7 hari)' })
  })
  it('lewat masa pemulihan, sesi ringan, sudah diputuskan, atau tanpa pemulihan → tanpa saran', () => {
    expect(upcomingRecoveryAdjust(w('long', 14), rec, 2)).toBeNull()
    expect(upcomingRecoveryAdjust(w('easy', 6), rec, 1)).toBeNull()
    expect(upcomingRecoveryAdjust(w('quality', 8, { adjustment: { decision: 'kept', to: 'easy', km: 5, reason: 'x', at: 0 } }), rec, 1)).toBeNull()
    expect(upcomingRecoveryAdjust(w('quality', 8), null, 1)).toBeNull()
    expect(upcomingRecoveryAdjust(w('quality', 8), rec, 0)).toBeNull()
  })
  it('saran hari-H tetap sama (source recovery)', () => {
    expect(suggestAdjustment(w('quality', 8), [], T, { raceName: 'Lomba 10K', day: 3, windowDays: 7 })).toMatchObject({ to: 'easy', km: 5, source: 'recovery' })
  })
})
