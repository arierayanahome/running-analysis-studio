import { describe, expect, it } from 'vitest'
import type { HrVo2Estimate, VdotEstimate } from './physio'
import { recapSunday, recapSundays, weeklyFitness } from './weeklyFitness'

const v = (value: number, date: string, km = 5, level: 'hard' | 'easy' = 'hard') => ({ value, confidence: level === 'hard' ? 'high' : 'low', basis: { activityId: 'x', name: 'x', date, km, timeSec: 1411, kind: 'run', level } }) as unknown as VdotEstimate
const o = (value: number | null) => ({ value, confidence: value === null ? null : 'medium', missing: value === null ? 'kurang' : null }) as HrVo2Estimate
const SUN = '2027-01-03'
const fill = <T,>(x: T, last: T) => [...Array<T>(7).fill(x), last]

describe('rekap kebugaran mingguan', () => {
  it('pindah ke Minggu baru setelah lari, atau mulai jam 9', () => {
    expect(recapSunday(SUN, 6, false)).toBe('2026-12-27')
    expect(recapSunday(SUN, 8, true)).toBe(SUN)
    expect(recapSunday(SUN, 9, false)).toBe(SUN)
    expect(recapSunday('2027-01-04', 1, false)).toBe(SUN)
    expect(recapSunday('2027-01-09', 23, true)).toBe(SUN)
    expect(recapSundays(SUN)).toHaveLength(8)
    expect(recapSundays(SUN)[0]).toBe('2026-11-15')
  })
  it('perubahan kecil = tetap; dasar VDOT berlaku 42 hari', () => {
    const r = weeklyFitness(SUN, SUN, fill(v(41, '2026-12-20'), v(41.2, '2026-12-20')), fill(o(43.1), o(43.5)))!
    expect([r.vdot.dir, r.vo2.dir]).toEqual(['same', 'same'])
    expect(r.basis).toMatchObject({ until: '2027-01-31', daysLeft: 28, warn: false })
    expect(r.text).toMatch(/stabil/)
    expect(weeklyFitness('2027-01-24', '2027-01-24', fill(v(41.2, '2026-12-20'), v(41.2, '2026-12-20')), fill(o(43), o(43)))!.basis).toMatchObject({ daysLeft: 7, warn: true })
  })
  it('batas tepat 0,3 VDOT dan 0,5 VO2max dihitung berubah', () => {
    const r = weeklyFitness(SUN, SUN, fill(v(40.9, '2026-12-20'), v(41.2, '2026-12-30')), fill(o(43.5), o(43)))!
    expect([r.vdot.dir, r.vdot.diff, r.vo2.dir, r.vo2.diff]).toEqual(['up', 0.3, 'down', -0.5])
    expect(r.text).toMatch(/5K hari Rabu/)
    expect(r.text).toMatch(/panas atau capek/)
  })
  it('VDOT turun karena usaha lama lewat 6 minggu', () => {
    const r = weeklyFitness('2027-02-07', '2027-02-07', fill(v(41.2, '2026-12-20'), v(39, '2027-01-20', 8.4, 'easy')), fill(o(43), o(43)))!
    expect(r.text).toMatch(/20 Des sudah lewat 6 minggu/)
    expect(r.vdot.low).toBe(true)
  })
  it('data kurang: tanpa angka → null, tanpa pembanding → dikatakan', () => {
    expect(weeklyFitness(SUN, SUN, fill(null, null), fill(o(null), o(null)))).toBeNull()
    const r = weeklyFitness(SUN, SUN, fill(null, v(41, '2026-12-30')), fill(o(null), o(null)))!
    expect(r.vdot.dir).toBeNull()
    expect(r.text).toMatch(/Belum ada angka/)
    expect(weeklyFitness(SUN, SUN, fill(v(41, '2026-12-20'), v(41, '2026-12-20')), fill(o(null), o(null)))!.text).toBe('VDOT stabil dibanding minggu sebelumnya.')
  })
})
