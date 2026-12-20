import { describe, expect, it } from 'vitest'
import { confFromN, trendPeriods, trendSummary } from './trend'

describe('11O deret per periode', () => {
  it('12 minggu mulai Senin, minggu berjalan s.d. hari ini', () => {
    const w = trendPeriods('week', '2026-12-20')
    expect(w).toHaveLength(12)
    expect(w[11]).toMatchObject({ from: '2026-12-14', to: '2026-12-20', current: true, label: '14 Des' })
    expect(w[10]).toMatchObject({ from: '2026-12-07', to: '2026-12-13', current: false })
    expect(w[0]!.from).toBe('2026-09-28')
  })
  it('12 bulan lintas tahun, bulan berjalan s.d. hari ini', () => {
    const m = trendPeriods('month', '2026-12-20')
    expect(m[11]).toMatchObject({ key: '2026-12', from: '2026-12-01', to: '2026-12-20', label: 'Des 26' })
    expect(m[10]).toMatchObject({ key: '2026-11', to: '2026-11-30' })
    expect(m[0]).toMatchObject({ key: '2026-01', from: '2026-01-01', to: '2026-01-31' })
    expect(trendPeriods('month', '2026-03-05', 3).map((p) => p.key)).toEqual(['2026-01', '2026-02', '2026-03'])
    expect(trendPeriods('month', '2026-03-05', 3)[1]!.to).toBe('2026-02-28')
  })
  it('ringkasan: titik berisi pertama vs terakhir, arah baik sesuai metrik', () => {
    const pts = [null, 30.2, null, 31, 32.4, null].map((value) => ({ value }))
    expect(trendSummary(pts, 1)).toEqual({ diff: 2.2, span: 3, good: true })
    expect(trendSummary([{ value: 360 }, { value: 348 }], -1, 0)).toEqual({ diff: -12, span: 1, good: true })
    expect(trendSummary([{ value: 140 }, { value: 140 }], -1, 0)?.good).toBeNull()
    expect(trendSummary([{ value: 1 }, { value: null }], 1)).toBeNull()
    expect([0, 1, 2, 5].map(confFromN)).toEqual([null, 'low', 'medium', 'high'])
  })
})
