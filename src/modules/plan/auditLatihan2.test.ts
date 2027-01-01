import { describe, expect, it } from 'vitest'
import type { Activity, PerformanceJournalEntry, PlanWorkout, TrainingPlan } from '../storage/types'
import { monthCalendar } from '../calendar'
import { journalNumbers } from '../journal'
import { planAddRace, planRemoveRace } from './addRace'
import { weekDiscipline } from './discipline'
import { applyWeekMode, buildEdit, editContext, moveSession, moveTo } from './edit'
import { addDays } from './generate'
import { matchWorkouts, scaleTo } from './track'

/** Audit Beranda, Lari & Latihan (1 Jan 2027), temuan 9–14. Data sintetis. */
const W = '2026-12-28' // Senin
const d = (i: number) => addDays(W, i)
const wo = (id: string, i: number, kind: PlanWorkout['kind'], km: number | null, o: Partial<PlanWorkout> = {}): PlanWorkout => ({
  id, planId: 'p', date: d(i), week: addDays(W, Math.floor(i / 7) * 7), phase: 'base', kind, title: kind, distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '',
  key: kind === 'quality' || kind === 'long', strengthTemplateId: null, status: 'planned', ...o,
})
const act = (id: string, i: number, km: number): Activity => ({
  id, source: 'strava', dedupeKey: id, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${d(i)}T00:00:00Z`), date: d(i), distanceKm: km, movingSec: km * 400, elapsedSec: null, elevationGainM: null, avgHr: 145, maxHr: null, importedAt: 0,
})
const plan: TrainingPlan = {
  id: 'p', status: 'active', createdAt: 0, updatedAt: 0, startDate: W, races: [{ id: 'r', name: 'Lomba', date: d(41), distanceKm: 10, targetSec: 3600, goal: 'pb' }],
  settings: { runDays: [1, 3, 5], longRunDay: 5, strengthPerWeek: 1, recoveryEvery: 4, strengthTemplates: ['core'] },
  start: { weeklyKm: 25, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [],
}
const ctx = editContext(plan, W)
const rest = (w: PlanWorkout) => buildEdit(w, 'rest', null, null, ctx, 1)
const parts = (ws: PlanWorkout[], as: Activity[]) => weekDiscipline(W, { workouts: ws, activities: as, matches: matchWorkouts(ws, as, []), checkins: [], today: d(7) }).parts

describe('audit: skor disiplin', () => {
  const ws = [wo('e', 1, 'easy', 5), wo('l', 5, 'long', 12)]
  it('tepat hari: geser, tombol pindah, dan lari di hari sebelah dinilai sama (setengah)', () => {
    const on = [act('a', 1, 5), act('b', 6, 12)]
    expect(parts([ws[0]!, moveSession(ws[1]!, d(6), ws, 1)[0]], on).accuracy).toBe(0.75)
    expect(parts([ws[0]!, moveTo(ws[1]!, d(6), 1, 'moved')], on).accuracy).toBe(0.75)
    expect(parts(ws, on).accuracy).toBe(0.75)
    expect(parts(ws, [act('a', 1, 5), act('b', 5, 12)]).accuracy).toBe(1)
  })
  it('isi sesi diubah tanpa pindah hari = tetap tepat hari', () => {
    expect(parts([ws[0]!, buildEdit(ws[1]!, 'long', 10, null, ctx, 1)], [act('a', 1, 5), act('b', 5, 10)]).accuracy).toBe(1)
  })
  it('resep tetap dicek bila larinya di hari sebelah', () => {
    expect(parts([ws[1]!], [act('b', 5, 4)]).prescription).toBe(0.5)
    expect(parts([ws[1]!], [act('b', 6, 4)]).prescription).toBe(0.5)
    expect(parts([ws[1]!], [act('b', 6, 12)]).prescription).toBe(1)
  })
})

describe('audit: tambah lomba', () => {
  const ws = [wo('e1', 1, 'easy', 5), wo('e3', 2, 'easy', 5), rest(wo('e2', 3, 'easy', 6)), wo('l', 6, 'long', 12), wo('z', 20, 'easy', 5)]
  const add = (i: number, list = ws) => {
    const r = planAddRace(plan, list, { name: 'F', date: d(i), distanceKm: 5, targetSec: null }, W, 'q', 1)
    if (!r.ok) throw new Error(r.error)
    return r
  }
  it('lomba di hari istirahat tetap mengurangi satu easy run; baris istirahat ikut diganti & bisa dikembalikan', () => {
    const r = add(3)
    expect(r.removed.map((w) => w.id)).toEqual(['e2', 'e1'])
    const left = ws.filter((w) => !r.removed.includes(w))
    const back = planRemoveRace({ ...plan, races: [...plan.races, r.race] }, left, 'q', W)
    expect(back.ok && back.restore.map((w) => w.id)).toEqual(['e2', 'e1'])
  })
  it('hari kosong: yang dihapus easy run sungguhan, bukan baris istirahat', () => {
    expect(add(5).removed.map((w) => w.id)).toEqual(['e3'])
  })
  it('hari yang berisi lari: hanya lari itu yang diganti', () => {
    expect(add(2).removed.map((w) => w.id)).toEqual(['e3'])
  })
})

describe('audit: penyesuaian volume tidak pernah menaikkan jarak', () => {
  it('penahanan: sesi < 3 km tetap, sesi berbasis menit tetap tanpa km', () => {
    expect(scaleTo([wo('a', 1, 'easy', 2), wo('b', 3, 'easy', null, { durationMin: 30 }), wo('c', 5, 'long', 12)], 14, 11).map((w) => [w.distanceKm, w.durationMin])).toEqual([[2, null], [null, 30], [9.5, null]])
  })
  it('minggu sibuk: 2 km tidak jadi 3 km; sesi 30 menit jadi 20 menit, bukan 3 km', () => {
    const out = applyWeekMode('busy', [wo('a', 1, 'easy', 2), wo('b', 3, 'easy', null, { durationMin: 30 }), wo('c', 5, 'easy', 10)], W, ctx, 1)
    expect(out.map((w) => [w.distanceKm, w.durationMin])).toEqual([[2, null], [null, 20], [6, null]])
  })
})

describe('audit: jurnal & kalender', () => {
  const e = { id: 'j', date: d(1), distance: null, averagePace: null, averageHeartRate: null, rpe: 4, activityId: 'a' } as unknown as PerformanceJournalEntry
  it('angka tren diambil dari lari yang ditautkan; tanpa lari dari isian manual', () => {
    expect(journalNumbers(e, act('a', 1, 5))).toEqual({ pace: 400, hr: 145, distance: 5 })
    expect(journalNumbers({ ...e, activityId: null, distance: 4, averagePace: 390, averageHeartRate: 150 }, null)).toEqual({ pace: 390, hr: 150, distance: 4 })
    expect(journalNumbers(e, null)).toEqual({ pace: null, hr: null, distance: null })
  })
  it('hari istirahat tidak bertanda "ada rencana"', () => {
    const c = monthCalendar('2026-12', { activities: [], strength: [], cross: [], workouts: [rest(wo('x', 2, 'easy', 5)), wo('y', 3, 'easy', 5), wo('z', 1, 'long', 9, { adjustment: { decision: 'applied', to: 'rest', km: null, reason: '', at: 1 } })] }, W)
    expect(c.days.filter((x) => x.planned).map((x) => x.date)).toEqual([d(3)])
  })
})
