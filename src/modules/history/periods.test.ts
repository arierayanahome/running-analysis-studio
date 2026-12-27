import { describe, expect, it } from 'vitest'
import type { Activity } from '../storage/types'
import { changePct, currentVsPrevToDate, periodVolumes } from './periods'

const act = (id: string, date: string, km: number | null, sec: number | null = km ? km * 400 : null) => ({ id, date, distanceKm: km, movingSec: sec, elapsedSec: null }) as unknown as Activity
const T = '2026-12-24'

describe('periodVolumes', () => {
  const acts = [act('a', '2026-12-21', 5), act('b', '2026-12-23', 5.2), act('c', '2026-11-30', 10), act('d', '2025-03-02', 8), act('e', '2026-12-30', 99)]
  it('minggu: 12 minggu Senin, berakhir minggu ini, periode kosong 0 km', () => {
    const w = periodVolumes(acts, 'week', T)
    expect(w).toHaveLength(12)
    expect(w[11]).toMatchObject({ key: '2026-12-21', km: 10.2, runs: 2, label: '21 Des–27 Des', paceSec: 400 })
    expect(w[10]).toMatchObject({ key: '2026-12-14', km: 0, runs: 0, paceSec: null })
    expect(w[9]).toMatchObject({ key: '2026-12-07', km: 0 })
    expect(w.find((b) => b.key === '2026-11-30')).toMatchObject({ km: 10, runs: 1 })
  })
  it('bulan: 12 bulan, label huruf awal, lari masa depan tidak dihitung', () => {
    const m = periodVolumes(acts, 'month', T)
    expect(m.map((b) => b.key)[0]).toBe('2026-01')
    expect(m[11]).toMatchObject({ key: '2026-12', short: 'D', label: 'Des 2026', km: 10.2, runs: 2 })
    expect(m[10]).toMatchObject({ key: '2026-11', km: 10 })
  })
  it('semester & tahun mulai dari data pertama', () => {
    expect(periodVolumes(acts, 'semester', T).map((b) => b.key)).toEqual(['2025-1', '2025-2', '2026-1', '2026-2'])
    const y = periodVolumes(acts, 'year', T)
    expect(y.map((b) => [b.key, b.km])).toEqual([['2025', 8], ['2026', 20.2]])
    expect(periodVolumes([], 'year', T).map((b) => b.key)).toEqual(['2026'])
  })
  it('pace hanya dari lari dengan jarak & waktu', () => {
    // audit 15L: lari tanpa jarak tidak dihitung sebagai lari (sama dengan Laporan bulanan, Rapor, Widget)
    const w = periodVolumes([act('x', '2026-12-22', 5, null), act('y', '2026-12-22', null, 900)], 'week', T)
    expect(w[11]).toMatchObject({ runs: 1, km: 5, paceSec: null })
  })
  it('changePct: null bila periode sebelumnya 0', () => {
    const m = periodVolumes(acts, 'month', T)
    expect(changePct(m, 11)).toBe(2)
    expect(changePct(m, 10)).toBeNull()
    expect(changePct(m, 0)).toBeNull()
  })
})

describe('Paket I: periode berjalan vs periode lalu s.d. titik yang sama', () => {
  const run = (date: string, km: number) => ({ id: date + km, date, distanceKm: km, movingSec: km * 400, elapsedSec: null }) as unknown as import('../storage/types').Activity
  const acts = [run('2026-11-05', 10), run('2026-11-18', 10), run('2026-11-25', 30), run('2026-12-03', 8), run('2026-12-15', 8)]
  it('bulan: 1–19 Des dibanding 1–19 Nov (bukan November penuh)', () => {
    const bars = periodVolumes(acts, 'month', '2026-12-19')
    expect(currentVsPrevToDate(acts, bars, 'month', '2026-12-19')).toEqual({ pct: -20, prevKm: 20, to: '2026-11-19' })
  })
  it('tanggal 31 dibatasi panjang bulan lalu; minggu: Senin–hari ini vs Senin–hari yang sama minggu lalu', () => {
    const a = [run('2026-11-30', 5), run('2026-12-31', 5)]
    expect(currentVsPrevToDate(a, periodVolumes(a, 'month', '2026-12-31'), 'month', '2026-12-31')!.to).toBe('2026-11-30')
    const w = [run('2026-12-08', 6), run('2026-12-12', 6), run('2026-12-15', 3)]
    expect(currentVsPrevToDate(w, periodVolumes(w, 'week', '2026-12-16'), 'week', '2026-12-16')).toEqual({ pct: -50, prevKm: 6, to: '2026-12-09' })
  })
  it('pembanding kosong → null', () => {
    const a = [run('2026-12-03', 5)]
    expect(currentVsPrevToDate(a, periodVolumes(a, 'month', '2026-12-19'), 'month', '2026-12-19')).toBeNull()
  })
})
