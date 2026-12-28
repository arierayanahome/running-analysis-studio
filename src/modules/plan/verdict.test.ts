import { describe, expect, it } from 'vitest'
import { validPlan } from '../backup/backup'
import type { RunLoad } from '../load/load'
import type { Activity, Checkin, PlanRace, PlanStart, PlanWorkout, TrainingPlan } from '../storage/types'
import { addDays, applyVerdict, DEFAULT_SETTINGS, EFFORT, evaluateWeek, generatePlan, holdInEffect, keepVerdict, rpeTarget, undoVerdict, type PlanInput, type WeekVerdictInput } from '.'

const START: PlanStart = { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: { distanceKm: 10, timeSec: 3600, date: '2026-12-01' }, source: 'manual' }
const RACES: PlanRace[] = [{ id: 'a', name: '10K April', date: '2027-04-04', distanceKm: 10, targetSec: 3300 }]
const SET = { ...DEFAULT_SETTINGS, runDays: [1, 2, 3, 5, 6], strengthPerWeek: 0 as const }
const INPUT: PlanInput = { today: '2026-12-16', races: RACES, settings: SET, start: START }
const g = generatePlan(INPUT)
const ws0: PlanWorkout[] = g.workouts.map((w, i) => ({ ...w, id: `w${i}`, planId: 'p1', status: 'planned', ...(w.key ? { hrBpm: [150, 165] as [number, number] } : {}) }))
const plan0: TrainingPlan = { id: '11111111-2222-4333-8444-555555555555', status: 'active', createdAt: 1, updatedAt: 1, startDate: INPUT.today, races: RACES, settings: SET, start: START, evaluatedWeeks: [], holds: [] }
const bw = g.frames.filter((f, i) => i > 1 && !f.easyWeek && f.phase === 'build' && !g.frames[i - 1]!.easyWeek && f.volKm > g.frames[i - 1]!.volKm)
const week = bw[2]!.week
const prevWeek = addDays(week, -7)
const prevEnd = addDays(prevWeek, 6)
const prevRuns = ws0.filter((w) => w.week === prevWeek && w.kind !== 'strength')

let n = 0
const act = (date: string, km: number, pace: number, hr: number): Activity => ({ id: `a${n++}`, source: 'strava', dedupeKey: `k${n}`, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00Z`), date, distanceKm: km, movingSec: km * pace, elapsedSec: km * pace, elevationGainM: 0, avgHr: hr, maxHr: hr + 15, importedAt: 1 })

interface Scen { rpeOver?: number; hrOver?: number; easyFast?: boolean; loadHigh?: boolean; morningBad?: boolean; noRpe?: boolean; noHr?: boolean; noCheckins?: boolean; noLoads?: boolean; onlyOneRun?: boolean }
function input(s: Scen = {}, plan = plan0, workouts = ws0): WeekVerdictInput {
  const runs = s.onlyOneRun ? prevRuns.slice(0, 1) : prevRuns
  const activities = runs.map((w) => {
    const fast = Math.min(...(w.paceSec ?? [400, 400]))
    const slow = Math.max(...(w.paceSec ?? [400, 400]))
    const pace = w.kind === 'easy' && s.easyFast ? fast - 30 : slow
    const hr = w.key ? 158 + (s.hrOver ?? 0) : 135
    const a = act(w.date, w.distanceKm ?? 5, pace, hr)
    return s.noHr && w.key ? { ...a, avgHr: null } : a
  })
  const rpe = new Map<string, number>()
  if (!s.noRpe) runs.forEach((w, i) => w.key && rpe.set(activities[i]!.id, rpeTarget(w)[1] + (s.rpeOver ?? 0)))
  // beban: 60 tiap 2 hari selama 8 minggu; lonjakan = 4 × 150 di 7 hari terakhir
  const loads: RunLoad[] = s.noLoads ? [] : Array.from({ length: 28 }, (_, i) => ({ activityId: `l${i}`, date: addDays(prevEnd, -2 * i), load: s.loadHigh && i < 4 ? 150 : 60, method: 'hr' as const }))
  const ci = (date: string, hrv: number, rhr: number): Checkin => ({ id: `checkin-${date}`, date, sleepHours: 7.2, sleepQuality: 4, fatigue: 2, soreness: 2, pain: [], notes: '', rhr, hrv, createdAt: 1, updatedAt: 1 })
  const checkins = s.noCheckins ? [] : Array.from({ length: 70 }, (_, i) => (i < 7 && s.morningBad ? ci(addDays(prevEnd, -i), 40, 58) : ci(addDays(prevEnd, -i), 50 + (i % 2 ? 1 : -1), 51 + (i % 2 ? 1 : -1))))
  return { plan, workouts, activities, strength: [], checkins, rpe, loads, firstRun: addDays(prevEnd, -80), today: week }
}
const rec = (s: Scen = {}) => {
  const r = evaluateWeek(input(s))!
  expect(r.changed).toEqual([]) // penilaian tidak pernah mengubah jadwal sendiri
  expect(validPlan(r.plan)).toBe(true)
  return { r, h: r.plan.holds.at(-1)! }
}

describe('keputusan mingguan (15P tahap 2)', () => {
  it('target RPE per jenis sesi (effort berawalan HR tetap dikenali)', () => {
    expect(rpeTarget({ kind: 'easy', effort: EFFORT.easy })).toEqual([3, 4])
    expect(rpeTarget({ kind: 'quality', effort: `HR 150–165 bpm · ${EFFORT.interval}` })).toEqual([7, 8])
    expect(rpeTarget({ kind: 'quality', effort: EFFORT.tempo })).toEqual([6, 7])
  })

  it('semua sinyal wajar → Lanjut, 5 sinyal berdata, keyakinan tinggi, tanpa usulan', () => {
    const { h, r } = rec()
    expect(h).toMatchObject({ week, verdict: 'go', heavy: 0, withData: 5, confidence: 'high' })
    expect(h.signals!.map((s) => s.key)).toEqual(['load', 'rpe', 'hr', 'morning', 'easy'])
    expect(h.status).toBeUndefined()
    expect(r.plan.evaluatedWeeks).toContain(week)
    expect(evaluateWeek(input({}, r.plan))).toBeNull()
  })

  it('3 sinyal berat → Tahan: volume = level minggu lalu + 1 quality jadi easy, menunggu pilihan', () => {
    const { h } = rec({ loadHigh: true, rpeOver: 2, morningBad: true })
    expect(h).toMatchObject({ verdict: 'hold', heavy: 3, status: 'pending' })
    expect(h.changes!.filter((c) => c.easy)).toHaveLength(1)
    expect(h.toKm).toBeLessThan(h.fromKm)
    const rpe = h.signals!.find((s) => s.key === 'rpe')!
    expect(rpe).toMatchObject({ heavy: true, value: '+2' })
    expect(rpe.cov).toMatch(/RPE di \d+ dari \d+ sesi kunci/)
  })

  it('≥ 4 sinyal berat → Turunkan: ±18% dan semua quality jadi easy', () => {
    const { h } = rec({ loadHigh: true, rpeOver: 3, hrOver: 15, morningBad: true, easyFast: true })
    expect(h).toMatchObject({ verdict: 'down', heavy: 5 })
    const q = ws0.filter((w) => w.week === week && w.kind === 'quality')
    expect(h.changes!.filter((c) => c.easy).map((c) => c.id).sort()).toEqual(q.map((w) => w.id).sort())
    expect(h.toKm).toBeLessThanOrEqual(Math.round(h.fromKm * 0.85))
  })

  it('< 3 sinyal berdata → Data kurang, jadwal tidak diubah, cakupan tiap sinyal tertulis', () => {
    const { h } = rec({ noRpe: true, noHr: true, noCheckins: true, noLoads: true })
    expect(h).toMatchObject({ verdict: 'nodata', confidence: 'low' })
    expect(h.changes).toBeUndefined()
    expect(h.signals!.find((s) => s.key === 'rpe')!.cov).toMatch(/RPE di 0 dari/)
    expect(h.signals!.find((s) => s.key === 'morning')!.cov).toMatch(/0 dari 7 pagi/)
  })

  it('kepatuhan rendah tanpa data effort → tetap minimal Tahan (aturan penahanan lama)', () => {
    const { h } = rec({ onlyOneRun: true, noRpe: true, noHr: true, noCheckins: true, noLoads: true })
    expect(h.verdict).toBe('hold')
    expect(h.reason).toMatch(/tercatat \d+% dari volume rencana/)
    expect(h.changes!.some((c) => c.easy)).toBe(false) // karena kepatuhan saja: tanpa mengganti quality
  })

  it('Pakai → quality jadi easy (jejak rencana awal disimpan); Kembali → pulih; Tetap → tidak mengubah', () => {
    const { r, h } = rec({ loadHigh: true, rpeOver: 2, morningBad: true })
    expect(holdInEffect(h)).toBe(false)
    const kept = keepVerdict(r.plan, week)!
    expect(kept.holds.at(-1)!.status).toBe('kept')
    const a = applyVerdict(r.plan, ws0, week, week)!
    const q = a.changed.find((w) => h.changes!.find((c) => c.easy)!.id === w.id)!
    expect(q).toMatchObject({ kind: 'easy', title: 'Easy run', key: false, effort: EFFORT.easy })
    const ah = a.plan.holds.at(-1)!
    expect(ah.status).toBe('applied')
    expect(holdInEffect(ah)).toBe(true)
    expect(validPlan(a.plan)).toBe(true)
    const after = ws0.map((w) => a.changed.find((c) => c.id === w.id) ?? w)
    expect(applyVerdict(a.plan, after, week, week)).toBeNull()
    const u = undoVerdict(a.plan, after, week)!
    for (const c of u.changed) {
      const o = ws0.find((w) => w.id === c.id)!
      expect([c.kind, c.title, c.key, c.distanceKm, c.paceSec, c.effort, c.hrBpm]).toEqual([o.kind, o.title, o.key, o.distanceKm, o.paceSec, o.effort, o.hrBpm])
    }
    expect(u.plan.holds.at(-1)!.status).toBe('kept')
    expect(validPlan(u.plan)).toBe(true)
  })

  it('minggu pertama program → Tidak dinilai', () => {
    const first = ws0[0]!.week
    const r = evaluateWeek({ ...input(), today: first })!
    expect(r.plan.holds.at(-1)).toMatchObject({ verdict: 'skip', week: first })
  })
})
