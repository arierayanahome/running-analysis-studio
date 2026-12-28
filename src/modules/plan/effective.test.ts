import { describe, expect, it } from 'vitest'
import { validPlan } from '../backup/backup'
import { readinessSummary } from '../readiness/readiness'
import type { Activity, Checkin, PlanRace, PlanStart, PlanWorkout, TrainingPlan } from '../storage/types'
import { addDays, DEFAULT_SETTINGS, effectiveWorkout, evaluateHold, generatePlan, isRestLike, matchWorkouts, suggestAdjustment, undoHold, weekDiscipline, weeklyTargetVs, type PlanInput } from '.'

const START: PlanStart = { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: { distanceKm: 10, timeSec: 3600, date: '2026-12-01' }, source: 'manual' }
const RACES: PlanRace[] = [{ id: 'a', name: '10K April', date: '2027-04-04', distanceKm: 10, targetSec: 3300 }]
const INPUT: PlanInput = { today: '2026-12-16', races: RACES, settings: DEFAULT_SETTINGS, start: START }
let n = 0
const act = (date: string, km: number, pace = 470): Activity => ({ id: `a${n++}`, source: 'strava', dedupeKey: `k${n}`, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00Z`), date, distanceKm: km, movingSec: km * pace, elapsedSec: km * pace, elevationGainM: 0, avgHr: 140, maxHr: 160, importedAt: 1 })
const applied = (to: 'rest' | 'easy' | 'shorten', km: number | null) => ({ decision: 'applied' as const, to, km, reason: 'uji', at: 1 })

const g = generatePlan(INPUT)
const ws0: PlanWorkout[] = g.workouts.map((w, i) => ({ ...w, id: `w${i}`, planId: 'p1', status: 'planned' }))
const plan: TrainingPlan = { id: '11111111-2222-4333-8444-555555555555', status: 'active', createdAt: 1, updatedAt: 1, startDate: INPUT.today, races: RACES, settings: DEFAULT_SETTINGS, start: START, evaluatedWeeks: [], holds: [] }
const bw = g.frames.filter((f, i) => i > 1 && !f.easyWeek && f.phase === 'build' && !g.frames[i - 1]!.easyWeek && f.volKm > g.frames[i - 1]!.volKm)
const target = bw[2]!.week
const prevWeek = addDays(target, -7)
const prev = ws0.filter((w) => w.week === prevWeek && w.kind !== 'strength')
const [q1, q2] = prev.filter((w) => w.kind === 'quality') as [PlanWorkout, PlanWorkout]
const lg = prev.find((w) => w.kind === 'long')!

describe('sesi efektif (15P tahap 1)', () => {
  it('rest / easy / shorten / kept', () => {
    expect(effectiveWorkout({ ...q1, adjustment: applied('rest', null) })).toMatchObject({ title: 'Istirahat', distanceKm: null, key: false })
    const easy = effectiveWorkout({ ...q1, adjustment: applied('easy', 4.5) }, ws0)
    expect(easy).toMatchObject({ kind: 'easy', title: 'Easy run', distanceKm: 4.5, key: false })
    expect(easy.paceSec).toEqual(ws0.find((w) => w.week === q1.week && w.kind === 'easy')!.paceSec)
    expect(effectiveWorkout({ ...lg, adjustment: applied('shorten', 9) }).distanceKm).toBe(9)
    expect(effectiveWorkout({ ...lg, adjustment: { ...applied('shorten', 9), decision: 'kept' } })).toEqual({ ...lg, adjustment: { ...applied('shorten', 9), decision: 'kept' } })
    expect(isRestLike({ adjustment: applied('rest', null) })).toBe(true)
  })

  it('mengikuti saran (2 sesi kunci istirahat + long dipendekkan) → minggu depan TIDAK ditahan', () => {
    const short = Math.round(lg.distanceKm! * 0.7 * 2) / 2
    const ws = ws0.map((w): PlanWorkout => (w.id === q1.id || w.id === q2.id ? { ...w, adjustment: applied('rest', null) } : w.id === lg.id ? { ...w, adjustment: applied('shorten', short) } : w))
    const acts = prev.filter((w) => w.id !== q1.id && w.id !== q2.id).map((w) => act(w.date, w.id === lg.id ? short : w.distanceKm!))
    const r = evaluateHold(plan, ws, acts, [], target)!
    expect(r.plan.holds).toEqual([])
    expect(r.changed).toEqual([])
    // skor disiplin: long yang dipendekkan sesuai saran tetap "sesuai resep"
    const d = weekDiscipline(prevWeek, { workouts: ws, activities: acts, matches: matchWorkouts(ws, acts, []), checkins: [], today: target })
    expect(d.parts.prescription).toBe(1)
  })

  it('penahanan menyimpan jarak asli dan bisa dikembalikan', () => {
    const acts = [act(prev[0]!.date, 3)]
    const r = evaluateHold(plan, ws0, acts, [], target)!
    const h = r.plan.holds[0]!
    expect(h.orig!.length).toBeGreaterThan(0)
    expect(validPlan(r.plan)).toBe(true)
    const after = ws0.map((w) => r.changed.find((c) => c.id === w.id) ?? w)
    const u = undoHold(r.plan, after, target)!
    expect(u.plan.holds[0]!.undone).toBe(true)
    for (const c of u.changed) expect(c.distanceKm).toBe(ws0.find((w) => w.id === c.id)!.distanceKm)
    expect(undoHold(u.plan, after, target)).toBeNull()
    expect(validPlan(u.plan)).toBe(true)
  })

  it('target vs real: sesi yang disesuaikan jadi easy dinilai sebagai easy', () => {
    const ws = ws0.map((w): PlanWorkout => (w.id === q1.id ? { ...w, adjustment: applied('easy', 4.5) } : w))
    const res = weeklyTargetVs(ws, [act(q1.date, 4.5, 420)], null, target)
    expect(res.length).toBe(1)
  })
})

const TODAY = '2026-12-30'
const ci = (date: string, o: Partial<Checkin>): Checkin => ({ id: `checkin-${date}`, date, sleepHours: 7.2, sleepQuality: 4, fatigue: 2, soreness: 2, pain: [], notes: '', rhr: 51, hrv: 50, createdAt: 1, updatedAt: 1, ...o })
const days = (today: Partial<Checkin>) => [ci(TODAY, today), ...Array.from({ length: 7 }, (_, i) => ci(addDays(TODAY, -(i + 1)), {}))]
const wk = (kind: PlanWorkout['kind']): PlanWorkout => ({ ...q1, id: 'x', date: TODAY, kind, title: kind === 'long' ? 'Long run' : 'Interval', distanceKm: kind === 'long' ? 16 : 8 })

describe('saran harian dari Kesiapan pagi & beban (15P tahap 1)', () => {
  it('≥ 2 angka pagi tidak biasa → sesi berat jadi easy (sama dengan Kesiapan pagi)', () => {
    const cs = days({ hrv: 38, rhr: 58 })
    const s = suggestAdjustment(wk('quality'), cs, TODAY, null, { readiness: readinessSummary(cs, TODAY) })!
    expect(s).toMatchObject({ to: 'easy', source: 'signals' })
    expect(s.reason).toMatch(/HRV 38 ms/)
    expect(s.reason).toMatch(/RHR 58 bpm/)
    expect(suggestAdjustment(wk('long'), cs, TODAY, null, { readiness: readinessSummary(cs, TODAY) })).toMatchObject({ to: 'shorten' })
  })
  it('1 angka tidak biasa → tidak mengganti sesi; easy run tidak pernah diubah', () => {
    const cs = days({ hrv: 38 })
    expect(suggestAdjustment(wk('quality'), cs, TODAY, null, { readiness: readinessSummary(cs, TODAY) })).toBeNull()
    const cs2 = days({ hrv: 38, rhr: 58 })
    expect(suggestAdjustment({ ...wk('quality'), kind: 'easy' }, cs2, TODAY, null, { readiness: readinessSummary(cs2, TODAY) })).toBeNull()
  })
  it('baseline belum cukup (keyakinan rendah) → tidak ada saran', () => {
    const cs = [ci(TODAY, { hrv: 38, rhr: 58 }), ci(addDays(TODAY, -1), {})]
    expect(suggestAdjustment(wk('quality'), cs, TODAY, null, { readiness: readinessSummary(cs, TODAY) })).toBeNull()
  })
  it('lonjakan beban > 1,5× → saran walau tanpa check-in; ≤ 1,5 tidak', () => {
    expect(suggestAdjustment(wk('quality'), [], TODAY, null, { loadRatio: 1.6 })).toMatchObject({ to: 'easy', source: 'signals' })
    expect(suggestAdjustment(wk('quality'), [], TODAY, null, { loadRatio: 1.4 })).toBeNull()
  })
  it('lelah dari check-in tetap bersumber "check-in"', () => {
    const cs = days({ fatigue: 4 })
    expect(suggestAdjustment(wk('quality'), cs, TODAY, null, { readiness: readinessSummary(cs, TODAY) })).toMatchObject({ source: 'checkin' })
  })
})
