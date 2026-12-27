import { describe, expect, it } from 'vitest'
import { overlappingIds, overlaps, runWindow } from './duplicates'

const T = Date.parse('2026-12-11T06:03:00+07:00')
const run = (id: string, startMin: number, sec: number | null, moving: number | null = sec) => ({ id, startTime: T + startMin * 60_000, elapsedSec: sec, movingSec: moving })

describe('lari kemungkinan dobel (15E)', () => {
  it('jendela lari dari waktu total, lalu waktu bergerak', () => {
    expect(runWindow(run('a', 0, 1800))).toEqual([T, T + 1_800_000])
    expect(runWindow(run('a', 0, null, 900))).toEqual([T, T + 900_000])
  })
  it('Zepp 06:03–06:33 & Strava 06:05–06:35 → dobel', () => {
    expect(overlaps(run('z', 0, 1800), run('s', 2, 1800))).toBe(true)
  })
  it('pagi & sore, atau lari lanjutan setelah jeda → bukan dobel', () => {
    expect(overlaps(run('p', 0, 1800), run('s', 600, 1800))).toBe(false)
    expect(overlaps(run('a', 0, 1800), run('b', 30, 600))).toBe(false)
  })
  it('tanpa durasi: hanya bila jam mulai ≤ 2 menit', () => {
    expect(overlaps(run('a', 0, null, null), run('b', 1, 1800))).toBe(true)
    expect(overlaps(run('a', 0, null, null), run('b', 10, 1800))).toBe(false)
  })
  it('daftar id yang tumpang tindih', () => {
    expect([...overlappingIds([run('a', 0, 1800), run('b', 2, 1800), run('c', 600, 1800)])].sort()).toEqual(['a', 'b'])
    expect(overlappingIds([run('a', 0, 1800)]).size).toBe(0)
  })
})
