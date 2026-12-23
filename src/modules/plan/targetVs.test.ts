import { describe, expect, it } from 'vitest'
import type { Activity, PlanWorkout } from '../storage/types'
import type { Split } from '../streams/analyze'
import { compareSplits, pickPlanned, weeklyHrNote, weeklyTargetVs, workoutTarget, zoneHrBand } from './targetVs'

const BOUNDS = [120, 140, 155, 170] as const

const wk = (date: string, kind: PlanWorkout['kind'], extra: Partial<PlanWorkout> = {}): PlanWorkout => ({
  id: `w-${date}-${kind}`,
  planId: 'p1',
  date,
  week: extra.week ?? date,
  phase: 'base',
  kind,
  title: kind === 'quality' ? 'Tempo' : 'Easy',
  distanceKm: 6,
  durationMin: null,
  paceSec: [420, 400],
  effort: '',
  description: '',
  key: false,
  strengthTemplateId: null,
  status: 'planned',
  ...extra,
})

const run = (id: string, date: string, km: number, sec: number, hr: number | null, sport: Activity['sport'] = 'run'): Activity =>
  ({ id, date, sport, distanceKm: km, movingSec: sec, elapsedSec: sec, avgHr: hr, name: 'Lari' }) as Activity

const split = (index: number, paceSec: number | null, hr: number | null, distM = 1000): Split => ({ index, distM, movingSec: paceSec ?? 0, paceSec, hr, cad: null, gainM: null, lossM: null })

describe('workoutTarget', () => {
  it('pace diurutkan cepat → lambat', () => {
    expect(workoutTarget(wk('2026-12-01', 'easy'), null).pace).toEqual([400, 420])
  })
  it('HR dari program diutamakan', () => {
    const t = workoutTarget(wk('2026-12-01', 'easy', { hrBpm: [138, 125] }), BOUNDS)
    expect(t.hr).toEqual([125, 138])
    expect(t.hrFrom).toBe('program')
  })
  it('HR dari zona sesuai jenis sesi', () => {
    expect(zoneHrBand({ kind: 'easy', title: 'Easy' }, BOUNDS)).toEqual([120, 139])
    expect(zoneHrBand({ kind: 'long', title: 'Long run' }, BOUNDS)).toEqual([120, 139])
    expect(zoneHrBand({ kind: 'quality', title: 'Tempo' }, BOUNDS)).toEqual([140, 155])
    expect(zoneHrBand({ kind: 'quality', title: 'Interval' }, BOUNDS)).toEqual([155, 170])
    expect(zoneHrBand({ kind: 'quality', title: 'Checkpoint 5 km' }, BOUNDS)).toBeNull()
    expect(zoneHrBand({ kind: 'race', title: 'Lomba' }, BOUNDS)).toBeNull()
    expect(workoutTarget(wk('2026-12-01', 'easy'), BOUNDS).hrFrom).toBe('zona')
  })
  it('tanpa zona & tanpa panduan HR → HR null', () => {
    const t = workoutTarget(wk('2026-12-01', 'easy', { paceSec: null }), null)
    expect(t).toEqual({ pace: null, hr: null, hrFrom: null })
  })
})

describe('pickPlanned', () => {
  it('abaikan strength, pilih jarak terdekat', () => {
    const a = wk('2026-12-01', 'easy', { distanceKm: 5 })
    const b = wk('2026-12-01', 'quality', { distanceKm: 10 })
    const s = wk('2026-12-01', 'strength', { distanceKm: null })
    expect(pickPlanned([s, a, b], 9.6)).toBe(b)
    expect(pickPlanned([s, a], 9.6)).toBe(a)
    expect(pickPlanned([s], 5)).toBeNull()
  })
})

describe('compareSplits', () => {
  const t = workoutTarget(wk('2026-12-01', 'easy'), BOUNDS) // pace 400–420, HR 120–139
  it('hitung km di pita, terlalu cepat/lambat, HR lewat batas pertama', () => {
    const r = compareSplits([split(1, 410, 130), split(2, 390, 138), split(3, 430, 145), split(4, 418, 150), split(5, 405, null, 300)], t)
    expect(r.rows).toHaveLength(4) // split 300 m dibuang
    expect(r.pace).toEqual({ in: 2, n: 4, fast: 1, slow: 1 })
    expect(r.hr).toEqual({ in: 2, n: 4, low: 0, high: 2, firstHigh: 'km 3' })
  })
  it('toleransi pace 5 dtk & HR 2 bpm', () => {
    const r = compareSplits([split(1, 396, 141), split(2, 425, 142)], t)
    expect(r.rows.map((x) => x.paceVs)).toEqual(['in', 'in'])
    expect(r.rows.map((x) => x.hrVs)).toEqual(['in', 'high'])
  })
  it('km terakhir tidak penuh: posisi = jarak sebenarnya', () => {
    const r = compareSplits([split(1, 410, 130), split(2, 410, 130, 600)], t)
    expect(r.rows[1]).toMatchObject({ x: 1.6, label: 'km 1+600 m' })
  })
  it('tanpa target → ringkasan null', () => {
    const r = compareSplits([split(1, 410, 130)], { pace: null, hr: null, hrFrom: null })
    expect(r.pace).toBeNull()
    expect(r.hr).toBeNull()
  })
})

describe('weeklyTargetVs', () => {
  const W1 = '2026-11-23'
  const W2 = '2026-11-30'
  const workouts = [
    wk('2026-11-24', 'easy', { week: W1 }),
    wk('2026-11-26', 'quality', { week: W1 }),
    wk('2026-11-29', 'long', { week: W1, paceSec: [440, 460] }),
    wk('2026-12-01', 'easy', { week: W2, hrBpm: [125, 135] }),
    wk('2026-12-03', 'easy', { week: W2, status: 'skipped' }),
    wk('2026-12-20', 'easy', { week: '2026-12-14' }),
  ]
  const acts = [
    run('a', '2026-11-24', 6, 2460, 130), // 410/km
    run('b', '2026-11-26', 8, 2800, 160), // tempo — tidak dihitung
    run('c', '2026-11-29', 10, 4500, 140), // 450/km
    run('d', '2026-12-01', 5, 2000, null),
    run('e', '2026-12-03', 5, 2000, 150), // sesi dilewati — tidak dihitung
    run('f', '2026-12-20', 5, 2000, 130), // setelah hari ini
    run('g', '2026-11-24', 2, 900, null, 'badminton' as Activity['sport']),
  ]
  const ws = weeklyTargetVs(workouts, acts, BOUNDS, '2026-12-10')
  it('hanya lari di hari easy/long yang sudah lewat', () => {
    expect(ws.map((w) => [w.week, w.runs])).toEqual([
      [W1, 2],
      [W2, 1],
    ])
  })
  it('HR tertimbang waktu, pace total waktu / total km, pita rata-rata', () => {
    expect(ws[0]).toMatchObject({ hr: Math.round((130 * 2460 + 140 * 4500) / 6960), pace: Math.round(6960 / 16), hrBand: [120, 139], paceBand: [420, 440] })
    expect(ws[1]).toMatchObject({ hr: null, pace: 400, hrBand: [125, 135] })
  })
  it('batasi jumlah minggu', () => {
    expect(weeklyTargetVs(workouts, acts, BOUNDS, '2026-12-10', 1).map((w) => w.week)).toEqual([W2])
  })
  it('catatan HR', () => {
    expect(weeklyHrNote(ws)).toBe('HR rata-rata lari easy/long ada di bawah batas atas target di 1 dari 1 minggu.')
    expect(weeklyHrNote([{ week: W1, runs: 1, hr: 150, hrBand: [120, 139], pace: null, paceBand: null }])).toContain('di atas batas atas target di 1 dari 1')
    expect(weeklyHrNote([{ week: W1, runs: 1, hr: 130, hrBand: [120, 139], pace: null, paceBand: null }])).toContain('di bawah batas atas target di 1 dari 1')
    expect(weeklyHrNote([])).toBeNull()
  })
})
