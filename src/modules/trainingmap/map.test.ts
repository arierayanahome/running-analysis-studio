import { describe, expect, it } from 'vitest'
import type { PlanWorkout } from '../storage/types'
import { bubbleLabel, bubbleScale, buildTrainingMap, mapTitle, plannedRunKm, raceShort, weekOfToday } from './map'

const act = (date: string, distanceKm: number | null) => ({ date, distanceKm })
const pw = (date: string, km: number | null, extra: Partial<PlanWorkout> = {}) => ({ id: date, planId: 'p', date, week: date, phase: 'base', kind: 'easy', title: '', distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned', ...extra }) as PlanWorkout

describe('buildTrainingMap', () => {
  it('12 minggu Senin–Minggu, berakhir di minggu hari ini; lari ganda dijumlah', () => {
    const m = buildTrainingMap({ activities: [act('2026-12-19', 5), act('2026-12-19', 3.2), act('2026-12-13', 14), act('2026-09-20', 9)], today: '2026-12-19' })
    expect(m.weeks).toHaveLength(12)
    expect(m.from).toBe('2026-09-28')
    expect(m.to).toBe('2026-12-20')
    expect(m.weeks[11]!.days[5]!.km).toBe(8.2)
    expect(m.weeks[11]!.days[5]!.today).toBe(true)
    expect(m.weeks[11]!.days[6]!.future).toBe(true)
    expect(m.runDays).toBe(2) // 20 Sep di luar peta
    expect(m.totalKm).toBe(22.2)
    expect(m.longestKm).toBe(14)
    expect(m.heaviest).toEqual({ index: 10, km: 14 })
    expect(mapTitle(m)).toBe('12 minggu, 2 hari lari')
  })

  it('peta lomba: berakhir di minggu lomba, lari setelah lomba diabaikan, minggu terberat tanpa lomba', () => {
    const m = buildTrainingMap({ activities: [act('2027-01-17', 5.1), act('2027-01-15', 6), act('2027-01-18', 4), act('2027-01-10', 12)], today: '2027-01-20', race: { date: '2027-01-17', distanceKm: 5 } })
    const last = m.weeks[11]!
    expect(last.start).toBe('2027-01-11')
    expect(last.race).toBe(true)
    expect(last.days[6]!.race).toBe(true)
    expect(last.days[6]!.km).toBe(5.1)
    expect(m.runDays).toBe(3)
    expect(m.heaviest).toEqual({ index: 10, km: 12 })
  })

  it('Jadwal: hari yang belum lewat memakai rencana; dilewati, istirahat dan strength tidak dihitung', () => {
    const plan = [pw('2026-12-20', 14, { kind: 'long' }), pw('2026-12-22', 6, { status: 'skipped' }), pw('2026-12-23', 5, { kind: 'strength' }), pw('2026-12-24', 8, { adjustment: { decision: 'applied', to: 'shorten', km: 5, reason: '', at: 0 } }), pw('2026-12-26', 6, { adjustment: { decision: 'applied', to: 'rest', km: null, reason: '', at: 0 } }), pw('2026-12-18', 7)]
    const m = buildTrainingMap({ activities: [act('2026-12-19', 5)], today: '2026-12-19', race: { date: '2027-01-17', distanceKm: 5 }, plan })
    const days = m.weeks.flatMap((w) => w.days)
    const at = (d: string) => days.find((x) => x.date === d)!
    expect(at('2026-12-20').planKm).toBe(14)
    expect(at('2026-12-22').planKm).toBeNull()
    expect(at('2026-12-23').planKm).toBeNull()
    expect(at('2026-12-24').planKm).toBe(5)
    expect(at('2026-12-26').planKm).toBeNull()
    expect(at('2026-12-18').planKm).toBeNull() // sudah lewat: tidak ada rencana yang diakui sebagai lari
    expect(at('2026-12-19').km).toBe(5)
    expect(m.plannedDays).toBe(2)
    expect(weekOfToday(m, '2026-12-19')).toBe(8)
  })

  it('hari tanpa lari tetap null (bukan 0 km)', () => {
    const m = buildTrainingMap({ activities: [act('2026-12-15', null), act('2026-12-16', 0)], today: '2026-12-19' })
    expect(m.runDays).toBe(0)
    expect(m.weeks[11]!.days[1]!.km).toBeNull()
    expect(m.heaviest).toBeNull()
    expect(m.longestKm).toBeNull()
  })
})

describe('helper', () => {
  it('label & ukuran', () => {
    expect(raceShort(5)).toBe('5K')
    expect(raceShort(21.1)).toBe('HM')
    expect(raceShort(42.195)).toBe('FM')
    expect(raceShort(7.5)).toBe('7,5K')
    expect(bubbleLabel(9.9)).toBe('')
    expect(bubbleLabel(14.4)).toBe('14')
    expect(bubbleScale(20, 20)).toBe(1)
    expect(bubbleScale(5, 20)).toBeCloseTo(0.69, 2)
    expect(plannedRunKm(pw('2026-12-20', 0))).toBeNull()
  })
})
