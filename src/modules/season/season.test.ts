import { describe, expect, it } from 'vitest'
import type { PredictionPoint } from '../insights/predict'
import type { Activity, PlanRace } from '../storage/types'
import { monthsBetween, pbTrend, phaseBlocks, seasonRaces, seasonSummary } from './season'

const race = (id: string, date: string, km: number, targetSec: number | null, goal?: 'pb' | 'fun'): PlanRace => ({ id, name: id, date, distanceKm: km, targetSec, goal })
const act = (id: string, date: string, km: number, elapsedSec: number): Activity => ({ id, source: 'gpx', dedupeKey: id, name: id, sport: 'run', sportRaw: 'run', startTime: 0, date, distanceKm: km, movingSec: elapsedSec - 20, elapsedSec, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 0 })
const pt = (ym: string, timeSec: number | null, confidence: PredictionPoint['confidence'] = 'medium'): PredictionPoint => ({ ym, timeSec, range: null, confidence, level: null })

describe('fase', () => {
  it('minggu berurutan dengan fase sama digabung; fase minggu = terbanyak', () => {
    const w = (week: string, phase: 'base' | 'build' | 'race', n = 1) => Array.from({ length: n }, () => ({ week, phase }))
    const b = phaseBlocks([...w('2027-01-04', 'base', 3), ...w('2027-01-11', 'base', 3), ...w('2027-01-18', 'build', 2), ...w('2027-01-18', 'race', 1), ...w('2027-01-25', 'race', 3)])
    expect(b.map((x) => [x.phase, x.start, x.end, x.weeks])).toEqual([
      ['base', '2027-01-04', '2027-01-17', 2],
      ['build', '2027-01-18', '2027-01-24', 1],
      ['race', '2027-01-25', '2027-01-31', 1],
    ])
  })
})

describe('lomba musim', () => {
  const races = [race('btn', '2027-01-17', 5, 1800, 'pb'), race('depok', '2027-01-31', 5, 2700, 'fun'), race('jim', '2027-06-12', 10, 3600), race('tring', '2027-04-04', 10, 4800, 'fun')]
  const acts = [act('a-btn', '2027-01-17', 5.02, 1790), act('a-depok', '2027-01-31', 5.1, 2650), act('other', '2027-04-04', 10, 4900)]
  it('status, hasil, selisih target; pilihan manual diutamakan', () => {
    const rs = seasonRaces(races, acts, { tring: { strategy: 'even', checked: [], activityId: 'other' } }, '2027-04-05')
    expect(rs.map((r) => r.race.id)).toEqual(['btn', 'depok', 'tring', 'jim'])
    expect(rs.map((r) => r.status)).toEqual(['done', 'done', 'done', 'upcoming'])
    expect(rs[0]!.vsTargetSec).toBe(-10)
    expect(rs[2]!.activity?.id).toBe('other')
    expect(rs[3]!.daysLeft).toBe(68)
    expect(rs[3]!.timeSec).toBeNull()
    const s = seasonSummary(rs)
    expect(s).toEqual({ total: 4, done: 3, pbDone: 1, pbJudged: 1, pbHit: 1, missing: 0, funDone: 2 })
  })
  it('lomba lewat tanpa lari → hasil kosong, dihitung "belum ada hasil"', () => {
    const rs = seasonRaces(races, [], {}, '2027-02-01')
    expect(rs[0]!.timeSec).toBeNull()
    expect(seasonSummary(rs)).toMatchObject({ done: 2, pbJudged: 0, pbHit: 0, missing: 2 })
  })
})

describe('arah prediksi', () => {
  it('bulan', () => {
    expect(monthsBetween('2026-11-20', '2027-02-01')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
  })
  it('< 3 bulan andal → tanpa arah; titik keyakinan rendah tidak dihitung', () => {
    const t = pbTrend([pt('2027-01', 3700), pt('2027-02', 3500, 'low'), pt('2027-03', 3650), pt('2027-04', null)], 3600)
    expect(t.direction).toBeNull()
    expect(t.reliable).toHaveLength(2)
    expect(t.gapSec).toBe(50)
    expect(t.text).toMatch(/Belum cukup data/)
  })
  it('membaik melewati ambang → makin dekat; stabil di bawah ambang', () => {
    const f = pbTrend([pt('2027-01', 3800), pt('2027-02', 3750), pt('2027-03', 3700)], 3600)
    expect(f).toMatchObject({ direction: 'faster', changeSec: -100, gapSec: 100 })
    expect(f.text).toMatch(/Makin dekat/)
    const s = pbTrend([pt('2027-01', 3700), pt('2027-02', 3690), pt('2027-03', 3680)], 3600)
    expect(s.direction).toBe('flat')
    const under = pbTrend([pt('2027-01', 3700), pt('2027-02', 3600), pt('2027-03', 3550)], 3600)
    expect(under.text).toMatch(/di bawah target/)
    const slow = pbTrend([pt('2027-01', 3600), pt('2027-02', 3650), pt('2027-03', 3700)], null)
    expect(slow).toMatchObject({ direction: 'slower', gapSec: null })
  })
})
