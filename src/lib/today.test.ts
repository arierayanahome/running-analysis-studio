import { beforeAll, afterEach, describe, expect, it, vi } from 'vitest'
import { _setOffsetForTest } from './tz'
import { checkToday, localDay, msToNextMidnight, refreshAll } from './today'


// tes lama memakai jam lokal perangkat (zona 'Ikuti HP'); zona tetap diuji di tz.test.ts
beforeAll(() => _setOffsetForTest(null))
describe('10P hari ini', () => {
  afterEach(() => vi.useRealTimers())
  it('localDay memakai tanggal lokal perangkat', () => {
    const ms = new Date(2026, 11, 20, 0, 30).getTime()
    expect(localDay(ms)).toBe('2026-12-20')
  })
  it('msToNextMidnight: sampai 00:00:01 berikutnya, minimal 1 dtk', () => {
    expect(msToNextMidnight(new Date(2026, 11, 19, 23, 0, 0).getTime())).toBe(3_601_000)
    expect(msToNextMidnight(new Date(2026, 11, 20, 0, 0, 0, 500).getTime())).toBe(86_400_500)
  })
  it('checkToday mendeteksi pergantian hari; refreshAll memperbarui tanggal', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 19, 22, 0))
    refreshAll()
    expect(checkToday()).toBe(false)
    vi.setSystemTime(new Date(2026, 11, 20, 6, 0))
    expect(checkToday()).toBe(true)
    expect(checkToday()).toBe(false)
  })
})
