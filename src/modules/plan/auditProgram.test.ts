import { describe, expect, it } from 'vitest'
import type { PlanRace, PlanStart } from '../storage/types'
import { DEFAULT_SETTINGS } from './defaults'
import { generatePlan } from './generate'

/** Audit program 31 Des, nomor 1: lomba HM/FM terlalu dekat dulu membuat generatePlan melempar "Invalid time value" (layar hitam). */
const START: PlanStart = { weeklyKm: 35, longestKm: 15, runsPerWeek: 4, ref: { distanceKm: 10, timeSec: 3000, date: '2026-12-01' }, source: 'manual' }
const race = (id: string, date: string, distanceKm: number): PlanRace => ({ id, name: id, date, distanceKm, targetSec: null, goal: 'pb' })
const iso = /^\d{4}-\d{2}-\d{2}$/

describe('audit program 1: lomba HM/FM yang mepet tidak membuat program crash', () => {
  const cases: [string, string, PlanRace[]][] = [
    ['HM di minggu ini', '2027-01-04', [race('hm', '2027-01-10', 21.1)]],
    ['FM di minggu ini', '2027-01-06', [race('fm', '2027-01-10', 42.2)]],
    ['HM lalu HM 2 minggu kemudian', '2027-01-04', [race('a', '2027-02-28', 21.1), race('b', '2027-03-14', 21.1)]],
    ['FM lalu HM 3 minggu kemudian', '2027-01-04', [race('a', '2027-03-28', 42.2), race('b', '2027-04-18', 21.1)]],
  ]
  for (const [name, today, races] of cases)
    it(name, () => {
      const { frames, workouts } = generatePlan({ today, races, settings: DEFAULT_SETTINGS, start: START })
      expect(frames.every((f) => iso.test(f.week))).toBe(true)
      expect(new Set(frames.map((f) => f.week)).size).toBe(frames.length)
      expect(workouts.every((w) => iso.test(w.date) && iso.test(w.week))).toBe(true)
      for (const r of races) expect(workouts.some((w) => w.kind === 'race' && w.date === r.date)).toBe(true)
    })

  it('HM di minggu ini → satu minggu lomba, tanpa minggu taper tambahan', () => {
    const { frames } = generatePlan({ today: '2027-01-04', races: [race('hm', '2027-01-10', 21.1)], settings: DEFAULT_SETTINGS, start: START })
    expect(frames.map((f) => f.phase)).toEqual(['race'])
  })
})
