import { describe, expect, it } from 'vitest'
import type { Checkin, PainEntry } from '../storage/types'
import { recoveryInsights } from './recovery'

const ci = (date: string, o: Partial<Checkin> = {}): Checkin => ({
  id: `checkin-${date}`,
  date,
  sleepHours: 7,
  sleepQuality: 3,
  fatigue: 2,
  soreness: 2,
  pain: [],
  notes: '',
  createdAt: 0,
  updatedAt: 0,
  ...o,
})
const knee = (score: number, side: PainEntry['side'] = 'L'): PainEntry => ({ area: 'knee', side, score })
const T = '2026-12-17'
const base = { today: T, loadSpike: false, hasData: true }

describe('recoveryInsights', () => {
  it('kondisi normal → tanpa insight', () => {
    expect(recoveryInsights({ ...base, checkins: [ci('2026-12-15'), ci('2026-12-16'), ci(T)] })).toEqual([])
  })

  it('nyeri area sama ≥ 3 dari 5 hari → peringatan + saran medis', () => {
    const r = recoveryInsights({ ...base, checkins: [ci('2026-12-13', { pain: [knee(2)] }), ci('2026-12-15', { pain: [knee(3)] }), ci(T, { pain: [knee(2), knee(2, 'R')] })] })
    expect(r).toHaveLength(1)
    expect(r[0]!.id).toBe('pain-knee:L')
    expect(r[0]!.title).toBe('Nyeri Lutut kiri berulang (3 dari 5 hari)')
    expect(r[0]!.advice).toMatch(/dokter atau fisioterapis/)
    expect(r[0]!.advice).not.toMatch(/Volume lari/)
  })

  it('nyeri ≥ 5/10 sekali dalam 3 hari → peringatan; digabung dengan lonjakan volume', () => {
    const r = recoveryInsights({ ...base, loadSpike: true, checkins: [ci('2026-12-16', { pain: [{ area: 'shin', side: 'R', score: 6 }] })] })
    expect(r[0]!.title).toBe('Nyeri Tulang kering kanan 6/10')
    expect(r[0]!.advice).toMatch(/Volume lari baru naik tajam/)
  })

  it('nyeri lama (> 5 hari) tidak dihitung', () => {
    expect(recoveryInsights({ ...base, checkins: [ci('2026-12-10', { pain: [knee(7)] }), ci('2026-12-11', { pain: [knee(7)] }), ci('2026-12-12', { pain: [knee(7)] })] })).toEqual([])
  })

  it('lelah/pegal ≥ 4 tiga hari berturut-turut (boleh berakhir kemarin)', () => {
    const r = recoveryInsights({ ...base, checkins: [ci('2026-12-14', { fatigue: 4 }), ci('2026-12-15', { soreness: 5 }), ci('2026-12-16', { fatigue: 4 })] })
    expect(r.map((i) => i.id)).toEqual(['fatigue'])
    // ada hari bolong → bukan berturut-turut
    expect(recoveryInsights({ ...base, checkins: [ci('2026-12-13', { fatigue: 5 }), ci('2026-12-15', { fatigue: 5 }), ci('2026-12-16', { fatigue: 5 })] })).toEqual([])
  })

  it('tidur rata-rata < 6 jam; satu malam saja tidak cukup', () => {
    const r = recoveryInsights({ ...base, checkins: [ci('2026-12-15', { sleepHours: 5 }), ci('2026-12-16', { sleepHours: 5.5 }), ci(T, { sleepHours: 6 })] })
    expect(r[0]!.id).toBe('sleep')
    expect(r[0]!.title).toBe('Tidur rata-rata 5,5 jam')
    expect(r[0]!.confidence).toBe('high')
    expect(recoveryInsights({ ...base, checkins: [ci(T, { sleepHours: 4 })] })).toEqual([])
  })

  it('pengingat cadangan > 14 hari atau belum pernah; tidak tampil tanpa data', () => {
    expect(recoveryInsights({ ...base, checkins: [], lastBackupDate: null })[0]!.title).toBe('Data belum pernah dicadangkan')
    expect(recoveryInsights({ ...base, checkins: [], lastBackupDate: '2026-11-30' })[0]!.title).toBe('Cadangan terakhir 17 hari lalu')
    expect(recoveryInsights({ ...base, checkins: [], lastBackupDate: '2026-12-10' })).toEqual([])
    expect(recoveryInsights({ ...base, hasData: false, checkins: [], lastBackupDate: null })).toEqual([])
  })
})
