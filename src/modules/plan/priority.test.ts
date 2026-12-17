import { describe, expect, it } from 'vitest'
import type { PlanRace, PlanStart } from '../storage/types'
import { assessPlan, DEFAULT_SETTINGS, generatePlan, isFunRace, type PlanInput } from '.'

const START: PlanStart = { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: { distanceKm: 10, timeSec: 3600, date: '2026-12-01' }, source: 'manual' }
const RACES: PlanRace[] = [
  { id: 'btn', name: 'BTN Run', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' },
  { id: 'depok', name: 'Depok', date: '2027-01-31', distanceKm: 5, targetSec: 2700, goal: 'fun' },
  { id: 'tring', name: 'Tring', date: '2027-04-04', distanceKm: 10, targetSec: 4800, goal: 'fun' },
  { id: 'jim', name: 'JIM', date: '2027-06-12', distanceKm: 10, targetSec: 3600, goal: 'pb' },
  { id: 'jrf', name: 'JRF', date: '2027-10-17', distanceKm: 10, targetSec: 3000 },
  { id: 'jekate', name: 'Jekate', date: '2027-12-12', distanceKm: 10, targetSec: 4200, goal: 'fun' },
]
const INPUT: PlanInput = { today: '2026-12-17', races: RACES, settings: DEFAULT_SETTINGS, start: START }
const byDate = <T extends { date: string }>(ws: T[], d: string) => ws.filter((w) => w.date === d)

describe('prioritas lomba', () => {
  it('isFunRace: goal kosong = Kejar PB', () => {
    expect(RACES.map(isFunRace)).toEqual([false, true, true, false, false, true])
  })

  it('lomba santai jadi sesi lomba santai, tanpa taper & bukan sesi kunci', () => {
    const g = generatePlan(INPUT)
    for (const id of ['depok', 'tring', 'jekate']) {
      const r = RACES.find((x) => x.id === id)!
      const day = byDate(g.workouts, r.date).filter((w) => w.kind !== 'strength')
      expect(day).toHaveLength(1)
      expect(day[0]!.kind).toBe('race')
      expect(day[0]!.key).toBe(false)
      expect(day[0]!.title).toMatch(/santai/)
      // tidak ada strength di hari H & H-1
      const prev = new Date(Date.parse(`${r.date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
      expect([...byDate(g.workouts, r.date), ...byDate(g.workouts, prev)].some((w) => w.kind === 'strength')).toBe(false)
    }
    // lomba PB tetap sesi kunci
    for (const id of ['btn', 'jim', 'jrf']) {
      const r = RACES.find((x) => x.id === id)!
      const race = byDate(g.workouts, r.date).find((w) => w.kind === 'race')!
      expect(race.key).toBe(true)
    }
    // minggu lomba Tring bukan taper (fase build), sedangkan JIM ada fase taper sebelumnya
    const tringWeek = g.workouts.find((w) => w.date === '2027-04-04' && w.kind === 'race')!
    expect(['taper', 'race']).not.toContain(tringWeek.phase)
    // lomba PB (JIM) tetap punya minggu lomba (taper 10K) sebelum hari H
    expect(g.workouts.find((w) => w.date === '2027-06-08')?.phase).toBe('race')
    // program tetap berjalan sampai lomba terakhir (Jekate, santai)
    expect(g.workouts.some((w) => w.date >= '2027-12-01')).toBe(true)
  })

  it('cek realistis: lomba santai tidak dinilai', () => {
    const g = generatePlan(INPUT)
    const a = assessPlan(INPUT, g.workouts)
    expect(a.races.filter((r) => r.verdict === 'fun').map((r) => r.race.id)).toEqual(['depok', 'tring', 'jekate'])
    const allFun = assessPlan({ ...INPUT, races: RACES.map((r) => ({ ...r, goal: 'fun' as const })) }, [])
    expect(allFun.warnings.join(' ')).toMatch(/Semua lomba santai/)
  })
})
