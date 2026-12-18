import { describe, expect, it } from 'vitest'
import type { Activity } from '../storage/types'
import { monthlyVolume, weeklyVolume, yearlyVolume } from './fitness'

const act = (date: string, km: number): Activity => ({ id: `${date}-${km}`, source: 'gpx', dedupeKey: 'k', name: 'x', sport: 'run', sportRaw: 'run', startTime: 0, date, distanceKm: km, movingSec: km * 400, elapsedSec: null, elevationGainM: null, avgHr: null, maxHr: null, importedAt: 0 })

describe('mileage bulanan', () => {
  it('bulan berjalan, bulan lalu di tanggal sama & penuh, rata-rata 3 bulan, 12 bulan', () => {
    const acts = [act('2026-08-05', 50), act('2026-09-03', 60), act('2026-10-10', 70), act('2026-11-05', 10), act('2026-11-20', 30), act('2026-12-02', 8), act('2026-12-15', 12), act('2026-12-20', 99)]
    const v = monthlyVolume(acts, '2026-12-17')
    expect(v.months).toHaveLength(12)
    expect(v.months[0]!.ym).toBe('2026-01')
    expect(v.current).toEqual({ ym: '2026-12', km: 20, runs: 2 }) // 20 Des belum terjadi
    expect(v.dayOfMonth).toBe(17)
    expect(v.lastSameDay).toEqual({ ym: '2026-11', km: 10, runs: 1 })
    expect(v.lastFull).toEqual({ ym: '2026-11', km: 40, runs: 2 })
    expect(v.avg3Km).toBe(56.7) // (60 + 70 + 40) / 3
  })
  it('riwayat < 3 bulan penuh → rata-rata kosong', () => {
    const v = monthlyVolume([act('2026-11-05', 10)], '2026-12-17')
    expect(v.avg3Km).toBeNull()
    expect(v.current.km).toBe(0)
  })
})

describe('mileage mingguan & tahunan (10I)', () => {
  it('12 minggu Senin–Minggu, minggu berjalan terakhir, lari setelah hari ini tidak dihitung', () => {
    // 2026-12-17 = Kamis → minggu berjalan mulai Senin 14 Des
    const w = weeklyVolume([act('2026-12-14', 5), act('2026-12-17', 7), act('2026-12-18', 9), act('2026-12-13', 10), act('2026-09-20', 4)], '2026-12-17')
    expect(w).toHaveLength(12)
    expect(w.at(-1)).toEqual({ week: '2026-12-14', km: 12, runs: 2 })
    expect(w.at(-2)).toEqual({ week: '2026-12-07', km: 10, runs: 1 })
    expect(w[0]!.week).toBe('2026-09-28')
    expect(w.reduce((s, x) => s + x.runs, 0)).toBe(3)
  })
  it('tahun berjalan vs tahun lalu di tanggal yang sama; tanpa riwayat tahun lalu → null', () => {
    const y = yearlyVolume([act('2025-03-01', 10), act('2025-12-30', 20), act('2026-01-05', 5), act('2026-12-17', 6), act('2026-12-20', 50)], '2026-12-17')
    expect(y.current).toEqual({ km: 11, runs: 2 })
    expect(y.lastSameDay).toEqual({ km: 10, runs: 1 })
    expect(y.lastFull).toEqual({ km: 30, runs: 2 })
    expect(y.months).toHaveLength(12)
    expect(y.months[0]).toEqual({ ym: '2026-01', km: 5, runs: 1 })
    expect(yearlyVolume([act('2026-02-01', 3)], '2026-12-17').lastSameDay).toBeNull()
  })
})
