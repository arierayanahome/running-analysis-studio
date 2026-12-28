import { describe, expect, it } from 'vitest'
import { checkinTrend, fmtTrend } from './trend'
import type { Checkin } from '../storage/types'
import { addDays } from '../../lib/dates'

const TODAY = '2026-12-27'
const ci = (date: string, o: Partial<Checkin>): Checkin => ({ id: `checkin-${date}`, date, sleepHours: null, sleepQuality: null, fatigue: null, soreness: null, pain: [], notes: '', createdAt: 1, updatedAt: 1, ...o })
/** n hari ke belakang, nilai dari fungsi i (0 = hari ini) */
const series = (n: number, f: (i: number) => Partial<Checkin> | null) =>
  Array.from({ length: n }, (_, i) => {
    const o = f(i)
    return o ? ci(addDays(TODAY, -i), o) : null
  }).filter((c): c is Checkin => !!c)

describe('tren check-in pagi (15O)', () => {
  it('kisaran normal 60 hari + rata-rata 7 hari; HRV turun di bawah kisaran → peringatan (keyakinan tinggi)', () => {
    const cs = series(90, (i) => ({ hrv: i < 7 ? 38 : 50 + (i % 3) - 1, rhr: 52, sleepHours: 7 }))
    const t = checkinTrend(cs, 'hrv', TODAY, 90)
    expect(t.band).not.toBeNull()
    expect(t.band!.lo).toBeLessThan(50)
    expect(t.now7).toBe(38)
    expect(t.confidence).toBe('high')
    expect(t.lines[0]!.tone).toBe('warn')
    expect(t.lines[0]!.text).toMatch(/di bawah kisaran biasanya/)
    expect(t.lines[0]!.text).toMatch(/boleh diganti easy/)
    expect(t.days).toHaveLength(90)
    expect(t.days.some((d) => d.unusual)).toBe(true)
  })
  it('data jarang → keyakinan rendah, tanpa saran, info kisaran belum ada', () => {
    const cs = series(12, (i) => (i % 2 ? null : { hrv: 30, rhr: 60 }))
    const t = checkinTrend(cs, 'hrv', TODAY, 30)
    expect(t.confidence).toBe('low')
    expect(t.band).toBeNull()
    expect(t.lines.some((l) => /Kisaran normal muncul setelah 20 hari/.test(l.text))).toBe(true)
    expect(t.lines.some((l) => /diganti easy/.test(l.text))).toBe(false)
  })
  it('RHR turun jangka panjang & pagi sesudah sesi keras', () => {
    const hard = new Set<string>()
    for (let i = 1; i < 60; i += 4) hard.add(addDays(TODAY, -i))
    const cs = series(90, (i) => ({ rhr: (i < 30 ? 50 : i >= 60 ? 54 : 52) + (hard.has(addDays(TODAY, -i - 1)) ? 3 : 0), hrv: 50 }))
    const t = checkinTrend(cs, 'rhr', TODAY, 90, hard)
    expect(t.lines.some((l) => /turun \d bpm dibanding 2 bulan lalu/.test(l.text))).toBe(true)
    expect(t.lines.some((l) => /sesudah sesi keras, RHR rata-rata \d bpm lebih tinggi/.test(l.text))).toBe(true)
    expect(t.days.filter((d) => d.hard).length).toBeGreaterThan(5)
  })
  it('tidur: format jam:menit & malam < 6 jam', () => {
    const cs = series(30, (i) => ({ sleepHours: i < 14 && i % 3 === 0 ? 5.5 : 7.25 }))
    const t = checkinTrend(cs, 'sleep', TODAY, 30)
    expect(fmtTrend('sleep', 7.25)).toBe('7:15')
    expect(t.lines.some((l) => /malam di bawah 6 jam/.test(l.text))).toBe(true)
    expect(t.filled).toEqual({ days: 30, of: 30 })
  })
})
