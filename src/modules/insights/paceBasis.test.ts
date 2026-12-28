import { describe, expect, it } from 'vitest'
import type { Activity } from '../storage/types'
import { paceBasisFrom, predict } from './predict'
import { raceTiles } from './tiles'
import { validPlan } from '../backup/backup'

const run = (id: string, date: string, km: number, sec: number, avgHr: number | null): Activity =>
  ({ id, source: 'strava', dedupeKey: id, name: `Lari ${id}`, sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: km, movingSec: sec, elapsedSec: sec, elevationGainM: 0, avgHr, maxHr: null, importedAt: 1 }) as Activity

describe('0.11.5 dasar pace = prediksi 10K Beranda', () => {
  const today = '2026-12-28'
  it('keyakinan Rendah (hanya lari santai) → tanpa dasar; usaha keras → 10K dengan tanggal dasar', () => {
    const easy = predict({ activities: [run('a', '2026-12-20', 8, 8 * 400, 130)], types: new Map([['a', 'easy']]), segments: new Map(), asOf: today, maxHr: 185, distanceKm: 10 })
    expect(easy.confidence).toBe('low')
    expect(paceBasisFrom(easy)).toBeNull()
    const hard = predict({ activities: [run('b', '2026-12-19', 8, 8 * 300, 172)], types: new Map([['b', 'tempo']]), segments: new Map(), asOf: today, maxHr: 185, distanceKm: 10 })
    expect(hard.confidence).not.toBe('low')
    expect(paceBasisFrom(hard)).toEqual({ distanceKm: 10, timeSec: hard.timeSec, date: '2026-12-19' })
  })
  it('kotak 10K Beranda (dengan HR maks setelan) = prediksi dasar pace: waktu & keyakinan sama', () => {
    const acts = [run('b', '2026-12-19', 8, 8 * 300, 160), run('c', '2026-12-12', 12, 12 * 360, 140)]
    const input = { activities: acts, types: new Map(), segments: new Map(), asOf: today, maxHr: 175 }
    const t10 = raceTiles(input, null).find((t) => t.key === '10K')!
    const p10 = predict({ ...input, distanceKm: 10 })
    expect([t10.timeSec, t10.confidence]).toEqual([p10.timeSec, p10.confidence])
  })
  it('backup menerima paceMode yang sah saja', () => {
    const base = { id: 'PLAN-0001', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-07', races: [], settings: { runDays: [1, 3, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] }
    expect(validPlan({ ...base, paceMode: 'prediction' })).toBe(true)
    expect(validPlan({ ...base, paceMode: 'ref' })).toBe(true)
    expect(validPlan({ ...base, paceMode: 'x' })).toBe(false)
  })
})
