import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Activity, PlanWorkout, TrainingPlan } from '../storage/types'
import { StudioDB } from '../storage/db'
import { strengthTarget, todayStrength } from '../strength/hub'
import { buildRecap } from '../streams/recap'
import { disciplineSummary } from './discipline'
import { activeWeekMode, applyWeekMode, blankSession, buildEdit, editContext, moveSession, moveTo, undoWeekMode } from './edit'
import { addDays } from './generate'
import { programProgress } from './progress'
import { rebuildPlan } from './repo'
import { effectiveStatus, matchWorkouts, weekSummaries } from './track'

/** Audit Beranda, Lari & Latihan (1 Jan 2027), temuan 2–8. Data sintetis. */
const W = '2026-12-28' // Senin
const d = (i: number) => addDays(W, i)
const wo = (id: string, i: number, kind: PlanWorkout['kind'], km: number | null, o: Partial<PlanWorkout> = {}): PlanWorkout => ({
  id, planId: 'p', date: d(i), week: W, phase: 'base', kind, title: kind === 'strength' ? 'Strength' : kind === 'long' ? 'Long run' : 'Easy run', distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '',
  key: kind === 'quality' || kind === 'long', strengthTemplateId: kind === 'strength' ? 'core' : null, status: 'planned', ...o,
})
const act = (id: string, date: string, km: number): Activity => ({
  id, source: 'strava', dedupeKey: id, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T00:00:00Z`), date, distanceKm: km, movingSec: km * 400, elapsedSec: null, elevationGainM: null, avgHr: null, maxHr: null, importedAt: 0,
})
const plan: TrainingPlan = {
  id: 'p', status: 'active', createdAt: 0, updatedAt: 0, startDate: W, races: [{ id: 'r', name: 'Lomba', date: d(41), distanceKm: 10, targetSec: 3600, goal: 'pb' }],
  settings: { runDays: [1, 3, 5], longRunDay: 5, strengthPerWeek: 1, recoveryEvery: 4, strengthTemplates: ['core'] },
  start: { weeklyKm: 25, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [],
}
const ctx = editContext(plan, W)
const rest = (w: PlanWorkout) => buildEdit(w, 'rest', null, null, ctx, 1)
const recap = (ws: PlanWorkout[], as: Activity[], from = W, today = addDays(from, 7)) => buildRecap({ from, to: addDays(from, 7), today, activities: as, types: new Map(), workouts: ws })

describe('audit: susun ulang tidak menghapus catatan pelari', () => {
  let db: StudioDB
  beforeEach(() => { db = new StudioDB(`audit-${Math.random()}`) })
  afterEach(async () => { db.close(); await db.delete() })
  const rebuild = async (ws: PlanWorkout[], today: string) => {
    await db.trainingPlans.add(plan)
    await db.planWorkouts.bulkAdd(ws)
    let n = 0
    await rebuildPlan(db, plan, { today, races: plan.races, settings: plan.settings, start: plan.start }, { newId: () => `n${n++}`, now: 2, week: W })
    return db.planWorkouts.orderBy('date').toArray()
  }
  const added = (id: string, i: number) => buildEdit(blankSession(id, d(i), [wo('x', i, 'easy', 5)]), 'easy', 4, null, ctx, 1)
  const runsOn = (ws: PlanWorkout[], date: string) => ws.filter((w) => w.date === date && w.kind !== 'strength')

  it('sesi hari ini yang selesai / dilewati tetap, tanpa sesi kembar', async () => {
    const out = await rebuild([wo('l', 5, 'long', 12, { status: 'done' }), wo('old', 6, 'easy', 7)], d(5))
    expect(runsOn(out, d(5)).map((w) => [w.id, w.status])).toEqual([['l', 'done']])
    expect(out.some((w) => w.id === 'old')).toBe(false)
  })
  it('sesi tambahan pelari tetap di hari yang kosong; hari yang dipakai program baru mengikuti program', async () => {
    const out = await rebuild([wo('e', 1, 'easy', 5), added('sun', 6), added('clash', 5)], d(4))
    expect(runsOn(out, d(6)).map((w) => w.id)).toEqual(['sun'])
    expect(runsOn(out, d(5))).toHaveLength(1)
    expect(out.some((w) => w.id === 'clash')).toBe(false)
  })
  it('tambahan yang sudah dijadikan istirahat tidak dibawa, dan lomba tidak tergeser sesi tambahan', async () => {
    const out = await rebuild([rest(added('r1', 6)), { ...added('race', 41), week: d(35) }], d(4))
    expect(out.some((w) => w.id === 'r1' || w.id === 'race')).toBe(false)
    expect(runsOn(out, d(41)).map((w) => w.kind)).toEqual(['race'])
  })
})

describe('audit: Rekap sama dengan Jadwal', () => {
  it('sesi yang dijalani sehari kemudian = dijalani, bukan terlewat + tambahan', () => {
    const r = recap([wo('e', 1, 'easy', 5), wo('l', 5, 'long', 12)], [act('a', d(1), 5), act('b', d(6), 12)])
    expect(r.sessions.map((s) => [s.status, s.runs.map((x) => x.activityId)])).toEqual([['done-unknown', ['a']], ['done-unknown', ['b']]])
    expect(r.extras).toEqual([])
    expect(r.counts).toMatchObject({ done: 2, missed: 0 })
  })
  it('long run Minggu dijalani Senin: dihitung di minggu rencananya, bukan tambahan minggu baru', () => {
    const ws = [wo('l', 6, 'long', 12), wo('n', 9, 'easy', 5, { week: d(7) })]
    const as = [act('a', d(7), 12)]
    expect(recap(ws, as).sessions.map((s) => s.status)).toEqual(['done-unknown'])
    expect(recap(ws, as).actualKm).toBe(0)
    const next = recap(ws, as, d(7), d(8))
    expect(next.extras).toEqual([])
    expect(next.actualKm).toBe(12)
  })
  it('km rencana mengikuti "Pakai saran" di Jadwal, Rekap & Progres', () => {
    const ws = [wo('e', 1, 'easy', 5), wo('l', 5, 'long', 12, { adjustment: { decision: 'applied', to: 'rest', km: null, reason: 'x', at: 1 } }), wo('s', 3, 'easy', 8, { adjustment: { decision: 'applied', to: 'shorten', km: 6, reason: 'x', at: 1 } })]
    const m = matchWorkouts(ws, [], [])
    const discipline = disciplineSummary({ workouts: ws, activities: [], matches: m, checkins: [], today: d(6) })
    expect(weekSummaries(ws, [], m, d(6))[0]!.plannedKm).toBe(11)
    expect(recap(ws, [], W, d(6)).plannedKm).toBe(11)
    expect(programProgress({ plan, workouts: ws, discipline, today: d(6), vdotNow: null, checkins: [] }).weeks[0]!.plannedKm).toBe(11)
  })
})

describe('audit: strength', () => {
  it('strength yang diistirahatkan tidak dihitung & tidak disuruh latihan; tetap dihitung bila dikerjakan', () => {
    const ws = [wo('s1', 0, 'strength', null), rest(wo('s2', 2, 'strength', null)), wo('e', 1, 'easy', 5)]
    const sum = (ids: string[]) => weekSummaries(ws, [], new Map(ids.map((id) => [id, { by: 'strength' as const, km: null, label: '' }])), d(3))[0]!
    expect(sum([])).toMatchObject({ strengthPlanned: 1, strengthDone: 0 })
    expect(sum(['s1', 's2'])).toMatchObject({ strengthPlanned: 2, strengthDone: 2 })
    expect(todayStrength(ws, d(2))).toBeNull()
    expect(todayStrength(ws, d(0))?.id).toBe('s1')
  })
  it('target mingguan dari program; tanpa program 2×; program tanpa strength = tanpa target', () => {
    expect(strengthTarget(plan)).toBe(1)
    expect(strengthTarget(null)).toBe(2)
    expect(strengthTarget({ settings: { ...plan.settings, strengthPerWeek: 0 } })).toBeNull()
  })
})

describe('audit: lari di hari istirahat', () => {
  const long = wo('l', 5, 'long', 12)
  const off = rest(wo('e', 6, 'easy', 5))
  const st = (ws: PlanWorkout[], as: Activity[]) => { const m = matchWorkouts(ws, as, []); return ws.map((w) => effectiveStatus(w, m.get(w.id), d(7))) }
  it('dipakai untuk sesi sebelahnya; baris istirahat tetap istirahat', () => {
    expect(st([long, off], [act('a', d(6), 12)])).toEqual(['done', 'adjusted'])
    expect(recap([long, off], [act('a', d(6), 12)]).counts).toMatchObject({ done: 1, missed: 0, adjusted: 1 })
  })
  it('lari yang jauh lebih pendek tidak menggantikan sesi sebelahnya', () => {
    expect(st([long, off], [act('a', d(6), 3)])).toEqual(['missed', 'done'])
  })
  it('sesi sebelahnya sudah dijalani → lari itu tetap milik hari istirahat', () => {
    expect(st([long, off], [act('a', d(5), 12), act('b', d(6), 12)])).toEqual(['done', 'done'])
  })
})

describe('audit: batal mode minggu setelah sesi digeser', () => {
  const ws = [wo('e', 2, 'easy', 10), wo('l', 5, 'long', 20)]
  const busy = applyWeekMode('busy', ws, W, ctx, 1)
  it('jarak kembali penuh, hari pindahan tetap', () => {
    const week = [busy[0]!, moveSession(busy[1]!, d(6), busy, 2)[0]]
    expect(undoWeekMode(week).map((w) => [w.id, w.distanceKm, w.date])).toEqual([['e', 10, d(2)], ['l', 20, d(6)]])
  })
  it('semua sesi mode digeser → mode tetap dikenali; digeser dua kali tetap bisa dibatalkan', () => {
    const twice = moveTo(moveTo(busy[1]!, d(6), 2), d(4), 3, 'moved')
    expect(activeWeekMode([twice])).toBe('busy')
    expect(undoWeekMode([twice])[0]).toMatchObject({ distanceKm: 20, date: d(4), edit: { reason: 'moved' } })
  })
  it('diubah manual setelah mode → pilihan pelari tidak ditimpa', () => {
    const mine = buildEdit(moveTo(busy[1]!, d(6), 2), 'long', 16, null, ctx, 3)
    expect(activeWeekMode([mine])).toBeNull()
    expect(undoWeekMode([mine])).toEqual([])
  })
})
