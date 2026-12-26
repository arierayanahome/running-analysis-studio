import { describe, expect, it } from 'vitest'
import type { Activity } from '../storage/types'
import { matchRun, runMeta } from './runList'

const run = (o: Partial<Activity> = {}): Activity =>
  ({ id: 'a', source: 'strava', dedupeKey: 'a', name: 'Lari Pagi', sport: 'run', sportRaw: 'Run', startTime: Date.parse('2026-12-13T06:00:00+07:00'), date: '2026-12-13', distanceKm: 10.1, movingSec: 4040, elapsedSec: 4100, elevationGainM: 0, avgHr: 162, maxHr: null, importedAt: 1, checkedAt: 1, ...o }) as Activity

describe('runMeta (14U)', () => {
  it('nama sudah memuat km → durasi · pace · HR', () => {
    expect(runMeta(run(), 'Lari pagi · 10,1 km', 400)).toBe('1:07:20 · 6:40 /km · HR 162')
  })
  it('nama sendiri tanpa jarak → km ditulis', () => {
    expect(runMeta(run(), 'Lomba Desember', 400)).toBe('10,1 km · 1:07:20 · 6:40 /km · HR 162')
    expect(runMeta(run(), 'Lomba Desember 10K', 400)).toBe('1:07:20 · 6:40 /km · HR 162')
  })
  it('tanpa durasi/pace → "—", tanpa HR → dilewati', () => {
    expect(runMeta(run({ movingSec: null, elapsedSec: null, avgHr: null }), 'Lari · 5 km', null)).toBe('— · —')
  })
})

describe('matchRun (14U)', () => {
  it('cocok dengan tanggal pendek, bulan, ISO & nama', () => {
    expect(matchRun(run(), '13 des')).toBe(true)
    expect(matchRun(run(), 'desember')).toBe(true)
    expect(matchRun(run(), '2026-12')).toBe(true)
    expect(matchRun(run({ name: 'Lomba Desember 10K' }), 'lomba')).toBe(true)
    expect(matchRun(run(), '')).toBe(true)
  })
  it('semua kata harus cocok', () => {
    expect(matchRun(run(), '13 nov')).toBe(false)
    expect(matchRun(run(), 'zzz')).toBe(false)
  })
})
