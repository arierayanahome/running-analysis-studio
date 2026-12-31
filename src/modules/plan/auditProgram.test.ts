import { describe, expect, it } from 'vitest'
import type { PlanRace, PlanStart } from '../storage/types'
import { DEFAULT_SETTINGS } from './defaults'
import { generatePlan } from './generate'
import { assessPlan } from './assess'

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

/** Audit program 31 Des, nomor 5: long run HM/FM dulu dibatasi 33% volume → marathon mentok ±21 km dan bisa turun di bawah kebiasaan. */
describe('audit program 5: long run half/full marathon', () => {
  const six = { ...DEFAULT_SETTINGS, runDays: [0, 1, 2, 3, 4, 6], longRunDay: 6 }
  const st = (weeklyKm: number, longestKm: number): PlanStart => ({ ...START, weeklyKm, longestKm, runsPerWeek: 5 })
  const peakLong = (r: ReturnType<typeof generatePlan>) => Math.max(...r.workouts.filter((w) => w.kind === 'long').map((w) => w.distanceKm ?? 0))
  const firstLong = (r: ReturnType<typeof generatePlan>) => r.workouts.find((w) => w.kind === 'long')!.distanceKm!

  it('FM, 6 hari, 50 km/minggu → long run puncak ±26 km (40% dari 65 km), bukan 21,5', () => {
    const r = generatePlan({ today: '2027-01-04', races: [race('fm', '2027-07-25', 42.2)], settings: six, start: st(50, 22) })
    expect(peakLong(r)).toBeGreaterThanOrEqual(25.5)
    expect(peakLong(r)).toBeLessThanOrEqual(26.5)
  })
  it('FM: long run minggu 1 tidak di bawah lari terpanjang 8 minggu (22 km), dulu 16,5', () => {
    const r = generatePlan({ today: '2027-01-04', races: [race('fm', '2027-07-25', 42.2)], settings: six, start: st(50, 22) })
    expect(firstLong(r)).toBeGreaterThanOrEqual(22)
  })
  it('FM: pelari 70 km/minggu yang rutin 28 km tetap dapat 28 km, dulu 23', () => {
    const r = generatePlan({ today: '2027-01-04', races: [race('fm', '2027-07-25', 42.2)], settings: six, start: st(70, 28) })
    expect(firstLong(r)).toBeGreaterThanOrEqual(28)
    expect(peakLong(r)).toBeLessThanOrEqual(32)
  })
  it('batas bawah tidak melebihi 50% volume minggu itu (lari terpanjang 30 km, volume 40 km)', () => {
    const r = generatePlan({ today: '2027-01-04', races: [race('hm', '2027-05-02', 21.1)], settings: six, start: st(40, 30) })
    for (const f of r.frames) if (f.longKm > 0) expect(f.longKm).toBeLessThanOrEqual(Math.max(f.volKm * 0.5, 19) + 0.01)
    expect(peakLong(r)).toBeLessThanOrEqual(19) // batas jarak HM
  })
  it('10K tidak berubah: tetap 33% volume', () => {
    const r = generatePlan({ today: '2027-01-04', races: [race('t', '2027-03-28', 10)], settings: { ...DEFAULT_SETTINGS, runDays: [0, 1, 3, 4, 6] }, start: st(25, 10) })
    for (const f of r.frames) if (f.longKm > 0 && !f.easyWeek && f.phase !== 'taper') expect(f.longKm).toBeLessThanOrEqual(f.volKm * 0.33 + 0.05)
  })
  it('cek realistis FM menjelaskan batas 40% volume bila long run < 28 km', () => {
    const input = { today: '2027-01-04', races: [race('fm', '2027-07-25', 42.2)], settings: { ...DEFAULT_SETTINGS, runDays: [1, 3, 5, 6] }, start: st(30, 14) }
    const a = assessPlan(input, generatePlan(input).workouts)
    expect(a.races[0]!.messages.join(' ')).toMatch(/dibatasi ±40% volume mingguan/)
  })
})
