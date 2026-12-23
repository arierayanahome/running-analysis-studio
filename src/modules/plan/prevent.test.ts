import { describe, expect, it } from 'vitest'
import type { PlanGoal, PlanStart } from '../storage/types'
import { dayOfWeek, DEFAULT_SETTINGS, defaultGoal, generatePlan, goalEndDate, type CoachFacts, type PlanInput } from '.'

const TODAY = '2026-12-21' // Senin
const START: PlanStart = { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: { distanceKm: 5, timeSec: 1800, date: '2026-12-10' }, source: 'manual' }
const FACTS: CoachFacts = { start: START, vdot: { value: 32, confidence: 'high' }, zoneBounds: [130, 145, 158, 170], maxHr: 185, cadence: 168, injuries: [], parqYes: false, age: 35 }
const goal = (): PlanGoal => ({ ...defaultGoal(TODAY, FACTS, 6), kind: 'base', endDate: goalEndDate(TODAY, 12, 6) })
const input = (extra: Partial<PlanInput> = {}): PlanInput => ({ today: TODAY, races: [], settings: DEFAULT_SETTINGS, start: START, goal: goal(), ...extra })
const prevOf = (ws: ReturnType<typeof generatePlan>['workouts']) => ws.filter((w) => w.kind === 'strength' && w.strengthTemplateId?.startsWith('prevent-'))

describe('program pencegahan di jadwal (v0.10.53)', () => {
  it('tanpa pilihan → tidak ada sesi pencegahan; jadwal lain tidak berubah', () => {
    const a = generatePlan(input()).workouts
    const b = generatePlan(input({ settings: { ...DEFAULT_SETTINGS, preventTemplate: null } })).workouts
    expect(prevOf(a)).toEqual([])
    expect(b).toEqual(a)
  })
  it('dipilih → tepat 1 per minggu, strength biasa & lari tetap sama', () => {
    const base = generatePlan(input()).workouts
    const { workouts, frames } = generatePlan(input({ settings: { ...DEFAULT_SETTINGS, preventTemplate: 'prevent-shin' } }))
    const prev = prevOf(workouts)
    const weeks = new Set(prev.map((w) => w.week))
    expect(prev.length).toBe(weeks.size)
    expect(weeks.size).toBe(frames.filter((f) => f.phase !== 'taper' && f.phase !== 'race').length)
    expect(workouts.filter((w) => !prevOf([w]).length)).toEqual(base)
    for (const w of prev) {
      expect(w.title).toBe('Pencegahan')
      expect(w.strengthTemplateId).toBe('prevent-shin')
      expect(w.description).toMatch(/bukan mengobati/)
    }
  })
  it('tidak di hari sesi kunci atau sehari sebelum long run/lomba, tidak di hari strength lain, hanya hari libur atau easy', () => {
    const { workouts } = generatePlan(input({ settings: { ...DEFAULT_SETTINGS, preventTemplate: 'prevent-knee' } }))
    for (const p of prevOf(workouts)) {
      const same = workouts.filter((w) => w.date === p.date && w !== p)
      expect(same.every((w) => w.kind === 'easy' || w.kind === 'strides'), p.date).toBe(true)
      const next = new Date(Date.parse(`${p.date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
      expect(workouts.some((w) => w.key && (w.date === p.date || (w.date === next && w.kind !== 'quality'))), p.date).toBe(false)
      expect(dayOfWeek(p.date)).toBeGreaterThanOrEqual(0)
    }
  })
  it('minggu taper & lomba dilewati', () => {
    const race = { id: 'r', name: 'Lomba 10K', date: '2027-03-14', distanceKm: 10, targetSec: null }
    const { workouts, frames } = generatePlan({ today: TODAY, races: [race], settings: { ...DEFAULT_SETTINGS, preventTemplate: 'prevent-ankle' }, start: START, goal: undefined })
    const light = new Set(frames.filter((f) => f.phase === 'taper' || f.phase === 'race').map((f) => f.week))
    expect(light.size).toBeGreaterThan(0)
    expect(prevOf(workouts).some((w) => light.has(w.week))).toBe(false)
    expect(prevOf(workouts).length).toBeGreaterThan(0)
  })
})
