import { describe, expect, it } from 'vitest'
import { addDays, dayMs, daysBetween, isoOfMs, mondayOf } from './dates'

describe('lib/dates', () => {
  it('geser hari melewati bulan, tahun & kabisat', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
    expect(addDays('2026-12-19', -365)).toBe('2025-12-19')
  })
  it('selisih hari, Senin, bolak-balik ms', () => {
    expect(daysBetween('2026-12-19', '2027-01-17')).toBe(29)
    expect(mondayOf('2026-12-19')).toBe('2026-12-14')
    expect(mondayOf('2026-12-14')).toBe('2026-12-14')
    expect(mondayOf('2026-12-20')).toBe('2026-12-14')
    expect(isoOfMs(dayMs('2026-02-28'))).toBe('2026-02-28')
  })
})
