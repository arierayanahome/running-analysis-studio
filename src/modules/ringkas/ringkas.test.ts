import { describe, expect, it } from 'vitest'
import { disciplineTone, raceChips, ringkasWeek, ringTone, rowBadge, validView } from './ringkas'
import type { CalendarRace } from '../race/calendar'
import type { PlanRace, PlanWorkout } from '../storage/types'

const wo = (date: string, o: Partial<PlanWorkout> = {}): PlanWorkout =>
  ({ id: `w-${date}-${o.kind ?? 'easy'}`, planId: 'p', date, week: o.week ?? '2026-12-21', phase: 'base', kind: 'easy', title: 'Lari santai', distanceKm: 5, durationMin: null, paceSec: [430, 470], effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned', ...o }) as PlanWorkout
const race = (o: Partial<PlanRace> = {}): PlanRace => ({ id: 'btn', name: 'BTN 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb', ...o })
const cal = (o: Partial<CalendarRace> = {}): CalendarRace => ({ id: 'c1', name: 'Depok 5K', date: '2027-01-31', distanceKm: 5, registered: false, createdAt: 1, ...o })

describe('chip lomba', () => {
  it('program + Jadwal lomba tanpa dobel, terdekat dulu, status daftar dari jadwal', () => {
    const chips = raceChips([race()], [cal(), cal({ id: 'dup', date: '2027-01-17', registered: true }), cal({ id: 'old', date: '2026-12-01' })], '2026-12-24')
    expect(chips.map((c) => `${c.id}:H-${c.daysLeft}`)).toEqual(['btn:H-24', 'c1:H-38'])
    expect(chips[0]).toMatchObject({ registered: true, fun: false, source: 'plan' })
    expect(chips[1]).toMatchObject({ registered: false, fun: true, source: 'calendar' })
  })
})

describe('minggu ringkas', () => {
  const today = '2026-12-24' // Kamis
  const workouts = [
    wo('2026-12-14', { week: '2026-12-14' }),
    wo('2026-12-21'),
    wo('2026-12-23', { kind: 'quality', title: 'Tempo' }),
    wo('2026-12-24'),
    wo('2026-12-26', { kind: 'long', distanceKm: 8 }),
    wo('2026-12-27', { status: 'skipped' }),
    wo('2026-12-25', { kind: 'strength', distanceKm: null }),
    wo('2026-12-28', { week: '2026-12-28' }),
  ]
  const acts = [{ id: 'a1', date: '2026-12-21', distanceKm: 6.1 }]
  const w = ringkasWeek({ today, activities: acts, workouts, matches: new Map([['w-2026-12-21-easy', { by: 'activity', km: 6.1, label: 'x' }]]), planRaces: [race(), race({ id: 'f', goal: 'fun', date: '2027-01-02' })] })
  it('status 7 hari', () => {
    expect(w.days.map((d) => d.status)).toEqual(['done', 'rest', 'missed', 'planned', 'rest', 'planned', 'skipped'])
    expect(w.days.find((d) => d.today)!.date).toBe(today)
  })
  it('header: minggu 2/3, fase, lomba PB utama (bukan santai)', () => {
    expect(w.header).toMatchObject({ weekNo: 2, totalWeeks: 3, phaseLabel: 'Dasar', current: 1, race: { name: 'BTN 5K', daysLeft: 24 } })
  })
  it('km & sesi: aktual vs rencana minggu ini (strength tidak dihitung)', () => {
    expect(w).toMatchObject({ km: 6.1, plannedKm: 28, runs: 1, sessionsDone: 1, sessionsPlanned: 5 })
  })
  it('tanpa program: tanpa target & tanpa "terlewat"', () => {
    const n = ringkasWeek({ today, activities: acts, workouts: null, matches: new Map(), planRaces: [] })
    expect(n.header).toBeNull()
    expect(n.days.map((d) => d.status)).toEqual(['done', 'none', 'none', 'none', 'none', 'none', 'none'])
    expect(n).toMatchObject({ km: 6.1, plannedKm: null, sessionsPlanned: null, runs: 1 })
  })
})

describe('badge Jadwal ringkas', () => {
  const day = (d: string) => ({ '2026-12-25': 'Jumat', '2026-12-27': 'Minggu' })[d] ?? d
  const lbl = (r: string) => (r === 'sick' ? 'sakit' : r)
  it('urutan badge & catatan pindah', () => {
    expect(rowBadge(wo('2026-12-21'), { by: 'activity', km: 6, label: 'x' }, '2026-12-24', day, lbl).badge.kind).toBe('done')
    expect(rowBadge(wo('2026-12-23'), undefined, '2026-12-24', day, lbl).badge).toEqual({ kind: 'missed', label: 'Belum tercatat' })
    expect(rowBadge(wo('2026-12-22', { status: 'skipped', skip: { reason: 'sick' } as never }), undefined, '2026-12-24', day, lbl).badge.label).toBe('Dilewati · sakit')
    expect(rowBadge(wo('2026-12-24'), undefined, '2026-12-24', day, lbl).badge.kind).toBe('today')
    const moved = wo('2026-12-27', { edit: { original: { date: '2026-12-25' } as never, reason: 'moved', rest: false, at: 1 } })
    expect(rowBadge(moved, undefined, '2026-12-24', day, lbl)).toEqual({ badge: { kind: 'moved', label: 'Dipindah' }, note: 'Dipindah dari Jumat' })
    expect(rowBadge(wo('2026-12-26', { edit: { original: { date: '2026-12-26' } as never, reason: 'manual', rest: false, at: 1 } }), undefined, '2026-12-24', day, lbl).badge.kind).toBe('edited')
    expect(rowBadge(wo('2026-12-26', { edit: { original: { date: '2026-12-26' } as never, reason: 'busy', rest: true, at: 1 } }), undefined, '2026-12-24', day, lbl).badge.kind).toBe('rest')
  })
  it('validasi pilihan tampilan', () => {
    expect(validView('compact') && validView('full')).toBe(true)
    expect(validView('x')).toBe(false)
  })
})

describe('15J: warna cincin', () => {
  it('hijau ≥ 100%, kuning ≥ 50%, merah hanya bila tertinggal, selain itu abu-abu', () => {
    expect(ringTone(20, 20, 10)).toBe('ok')
    expect(ringTone(11, 20, 15)).toBe('warn')
    expect(ringTone(4, 20, 10)).toBe('bad')
    expect(ringTone(0, 20, 0)).toBe('idle')
    expect(ringTone(5, 20, 5)).toBe('idle')
    expect(ringTone(0, 0, 0)).toBe('idle')
  })
  it('skor disiplin: ≥ 80 hijau, 50–79 kuning, < 50 merah, null abu-abu', () => {
    expect([disciplineTone(85), disciplineTone(80), disciplineTone(62), disciplineTone(30), disciplineTone(null)]).toEqual(['ok', 'ok', 'warn', 'bad', 'idle'])
  })
})
