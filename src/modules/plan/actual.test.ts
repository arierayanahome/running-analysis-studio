import { describe, expect, it } from 'vitest'
import type { Activity } from '../storage/types'
import { dayActual, kmDiff, paceVsTarget } from './actual'

const act = (id: string, date: string, km: number | null, sec: number | null, hr: number | null, start = 0, sport: Activity['sport'] = 'run'): Activity =>
  ({ id, source: 'gpx', dedupeKey: id, name: `Lari ${id}`, sport, sportRaw: 'running', startTime: start, date, distanceKm: km, movingSec: sec, elapsedSec: sec, elevationGainM: null, avgHr: hr, maxHr: null, importedAt: 1 }) as unknown as Activity

describe('10Q hasil lari hari ini', () => {
  it('satu lari: jarak, waktu, pace, HR', () => {
    const d = dayActual([act('a', '2026-12-20', 5.2, 2246, 148), act('b', '2026-12-19', 8, 3000, 150)], '2026-12-20')!
    expect(d.runs).toHaveLength(1)
    expect(d).toMatchObject({ km: 5.2, sec: 2246, avgHr: 148 })
    expect(Math.round(d.paceSec!)).toBe(432)
  })
  it('dua lari: total & HR tertimbang waktu, urut jam mulai', () => {
    const d = dayActual([act('pm', '2026-12-20', 3, 1200, 160, 2), act('am', '2026-12-20', 5, 1800, 140, 1)], '2026-12-20')!
    expect(d.runs.map((r) => r.id)).toEqual(['am', 'pm'])
    expect(d).toMatchObject({ km: 8, sec: 3000, avgHr: 148 })
    expect(d.paceSec).toBe(375)
  })
  it('tanpa HR / tanpa jarak → null, bukan angka palsu; tidak ada lari → null', () => {
    const d = dayActual([act('a', '2026-12-20', null, 1800, null)], '2026-12-20')!
    expect(d).toMatchObject({ km: null, paceSec: null, avgHr: null, sec: 1800 })
    expect(dayActual([], '2026-12-20')).toBeNull()
  })
  it('pace vs target dengan toleransi 5 dtk; selisih jarak', () => {
    expect(paceVsTarget(432, [420, 450])).toBe('in')
    expect(paceVsTarget(416, [420, 450])).toBe('in')
    expect(paceVsTarget(410, [420, 450])).toBe('fast')
    expect(paceVsTarget(460, [450, 420])).toBe('slow')
    expect(paceVsTarget(null, [420, 450])).toBeNull()
    expect(paceVsTarget(430, null)).toBeNull()
    expect(kmDiff(5.24, 5)).toBe(0.2)
    expect(kmDiff(5, null)).toBeNull()
  })
})
