import { describe, expect, it } from 'vitest'
import type { Split } from '../streams/analyze'
import type { RaceAnswers } from './race'
import { hrDrift, raceInsights } from './review'
import { pastRaceRuns, pendingReview } from './races'
import { taperDays, taperStatus } from './taper'

const sp = (i: number, pace: number, hr: number | null): Split => ({ index: i, distM: 1000, movingSec: pace, paceSec: pace, hr, cad: null, gainM: null, lossM: null })
const ans = (p: Partial<RaceAnswers>): RaceAnswers => ({ officialSec: null, rpe: null, weather: null, start: null, sleep: null, pain: null, at: 1, ...p })
const result = (halfDiff: number | null, vsPrediction: 'faster' | 'within' | 'slower' | null = 'within') => ({ timeSec: 1650, basis: 'elapsed' as const, vsGoalSec: -150, vsPrediction, halfDiff })

describe('Paket L: analisa lomba', () => {
  it('start terlalu cepat: km 1 jauh lebih cepat & paruh kedua melambat', () => {
    const ins = raceInsights({ result: result(14), timeSec: 1650, distanceKm: 5, splits: null, compare: [{ km: 1, planPace: 324, actualPace: 308, deltaSec: -16 }], answers: ans({ start: 'fast' }), gpsKm: 5, fun: false, next: null })
    expect(ins[0]).toMatchObject({ id: 'pacing' })
    expect(ins[0]!.text).toMatch(/16 dtk/)
    expect(ins[0]!.text).toMatch(/kecepatan/)
  })
  it('HR drift + panas; sprint finis tidak dihitung', () => {
    const splits = [sp(1, 310, 160), sp(2, 320, 165), sp(3, 325, 170), sp(4, 330, 174)]
    expect(hrDrift(splits)).toBe(9)
    expect(hrDrift([sp(1, 310, 160), sp(2, 320, 165), sp(3, 320, 170), sp(4, 290, 180)])).toBeNull()
    const ins = raceInsights({ result: result(3), timeSec: 1650, distanceKm: 5, splits, compare: null, answers: ans({ weather: 'hot' }), gpsKm: 5, fun: false, next: null })
    expect(ins.find((i) => i.id === 'hr')!.title).toBe('Cuaca panas')
  })
  it('nyeri: bukan diagnosis; GPS beda; lomba berikutnya pakai Riegel', () => {
    const ins = raceInsights({ result: result(null), timeSec: 1632, distanceKm: 5, splits: null, compare: null, answers: ans({ pain: 'bad', officialSec: 1632 }), gpsKm: 5.15, fun: false, next: { name: 'JIM 10K', date: '2027-06-12', distanceKm: 10, targetSec: 3600 } })
    expect(ins.find((i) => i.id === 'pain')!.text).toMatch(/bukan diagnosis/)
    expect(ins.find((i) => i.id === 'gps')!.text).toMatch(/5,15 km/)
    expect(ins.find((i) => i.id === 'next')!.text).toMatch(/56:4\d untuk 10 km \(target 1:00:00\)/)
  })
  it('lomba santai: tanpa saran lomba berikutnya & tanpa penilaian usaha', () => {
    const ins = raceInsights({ result: result(0, 'slower'), timeSec: 2700, distanceKm: 5, splits: null, compare: null, answers: ans({ rpe: 10 }), gpsKm: 5, fun: true, next: { name: 'X', date: '2027-01-01', distanceKm: 10, targetSec: null } })
    expect(ins.map((i) => i.id)).toEqual(['even'])
  })
})

describe('Paket L: lomba yang perlu dievaluasi', () => {
  const NOW = Date.parse('2026-12-19T00:00:00Z')
  const acts = [{ id: 'a1', date: '2026-12-12', distanceKm: 5.15, movingSec: 1700, elapsedSec: 1720, name: 'x', sport: 'run', importedAt: NOW - 3600_000 }] as never
  const oldActs = [{ id: 'a1', date: '2026-12-12', distanceKm: 5.15, movingSec: 1700, elapsedSec: 1720, name: 'x', sport: 'run', importedAt: Date.parse('2026-12-01T00:00:00Z') }] as never
  const cal = [{ id: 'c5', name: 'Lomba 5K', date: '2026-12-12', distanceKm: 5, registered: true, targetSec: 1800, createdAt: 1 }]
  it('lari lomba baru di-import & belum dijawab → muncul; dijawab / bukan lomba / data lama → tidak', () => {
    expect(pendingReview(pastRaceRuns([], cal, {}, acts, '2026-12-19'), '2026-12-19', NOW)!.race.id).toBe('c5')
    const done = { c5: { strategy: 'even' as const, checked: [], activityId: null, review: ans({}) } }
    expect(pendingReview(pastRaceRuns([], cal, done, acts, '2026-12-19'), '2026-12-19', NOW)).toBeNull()
    const no = { c5: { strategy: 'even' as const, checked: [], activityId: null, dismissed: true } }
    expect(pendingReview(pastRaceRuns([], cal, no, acts, '2026-12-19'), '2026-12-19', NOW)).toBeNull()
    // data lama (di-import sebelum hari lomba / > 3 hari lalu) tidak memunculkan popup
    expect(pendingReview(pastRaceRuns([], cal, {}, oldActs, '2026-12-19'), '2026-12-19', NOW)).toBeNull()
    expect(pendingReview(pastRaceRuns([], cal, {}, acts, '2026-12-19'), '2026-12-19', NOW + 5 * 86_400_000)).toBeNull()
    expect(pendingReview(pastRaceRuns([], cal, {}, acts, '2027-01-05'), '2027-01-05', NOW)).toBeNull()
  })
})

describe('Paket L: masa taper', () => {
  const run = (date: string, km: number, type?: string) => ({ id: date + km, date, distanceKm: km, movingSec: km * 360, name: 'r', sport: 'run', runType: type ? { type } : undefined }) as never
  const base = Array.from({ length: 12 }, (_, i) => run(`2026-11-${String(10 + i * 2).padStart(2, '0')}`, 7))
  it('lama taper per jarak', () => {
    expect([taperDays(5), taperDays(10), taperDays(21.1)]).toEqual([7, 10, 14])
  })
  it('di luar masa taper / lomba santai → null', () => {
    expect(taperStatus({ race: { name: 'A', date: '2027-01-17', distanceKm: 5, goal: 'pb' }, today: '2026-12-19', activities: base, workouts: [], pastRaces: [] })).toBeNull()
    expect(taperStatus({ race: { name: 'A', date: '2026-12-24', distanceKm: 5, goal: 'fun' }, today: '2026-12-19', activities: base, workouts: [], pastRaces: [] })).toBeNull()
  })
  it('volume belum turun & lari keras di H-2 → peringatan; strip berakhir di LOMBA', () => {
    const acts = [...base, run('2026-12-14', 8), run('2026-12-16', 8), run('2026-12-18', 10)]
    const t = taperStatus({ race: { name: 'A', date: '2026-12-20', distanceKm: 5, goal: 'pb' }, today: '2026-12-19', activities: [...acts, run('2026-12-18', 3, 'interval')], workouts: [], pastRaces: [] })!
    expect(t.daysLeft).toBe(1)
    expect(t.warnings.some((w) => /belum turun|baru turun/.test(w))).toBe(true)
    expect(t.warnings.some((w) => /Lari keras H-2/.test(w))).toBe(true)
    expect(t.days.at(-1)!.kind).toBe('race')
  })
  it('lomba lain baru lewat → pulih dulu lalu taper mini', () => {
    const t = taperStatus({ race: { name: 'Depok', date: '2027-01-31', distanceKm: 5, goal: 'pb' }, today: '2027-01-19', activities: base, workouts: [], pastRaces: [{ name: 'BTN', date: '2027-01-17', distanceKm: 5, goal: 'pb' }] })!
    expect(t.after).toMatchObject({ name: 'BTN', recoverUntil: '2027-01-21' })
    expect(t.warnings[0]).toMatch(/Pulih dulu dari BTN/)
    expect(t.days).toHaveLength(7)
  })
})
