import { describe, expect, it } from 'vitest'
import type { Prediction } from '../insights/predict'
import type { Activity, PlanRace } from '../storage/types'
import type { Split } from '../streams/analyze'
import { compareSplits, findRaceActivity, recentPain, goalTime, hrBand, pacePlan, raceChecklist, raceResult, validRacePlans } from './race'

const race = (o: Partial<PlanRace> = {}): PlanRace => ({ id: 'r', name: '10K April', date: '2027-04-04', distanceKm: 10, targetSec: null, ...o })
const pred = (range: [number, number], confidence: Prediction['confidence'] = 'medium'): Prediction => ({ distanceKm: 10, timeSec: (range[0] + range[1]) / 2, range, confidence, basis: null, considered: 1, notes: [] })
const act = (date: string, km: number, o: Partial<Activity> = {}): Activity => ({ id: `${date}-${km}`, source: 'gpx', dedupeKey: 'k', name: 'x', sport: 'run', sportRaw: 'run', startTime: 0, date, distanceKm: km, movingSec: 3000, elapsedSec: 3030, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 0, ...o })

describe('waktu acuan', () => {
  it('target diprioritaskan; ditandai bila lebih cepat dari prediksi', () => {
    const g = goalTime(race({ targetSec: 2900 }), pred([3000, 3120]))
    expect(g).toMatchObject({ sec: 2900, source: 'target', warn: true })
    expect(g.note).toMatch(/±10 dtk\/km/)
    expect(goalTime(race({ targetSec: 3050 }), pred([3000, 3120])).note).toMatch(/di dalam rentang/)
    expect(goalTime(race({ targetSec: 3050 }), pred([3000, 3120], 'low')).warn).toBe(false)
  })
  it('tanpa target: tengah prediksi; prediksi rendah → tidak ada angka', () => {
    expect(goalTime(race(), pred([3000, 3120]))).toMatchObject({ sec: 3060, source: 'prediction' })
    expect(goalTime(race(), pred([3000, 3120], 'low')).sec).toBeNull()
    expect(goalTime(race(), null).sec).toBeNull()
  })
})

describe('lomba santai', () => {
  it('acuan = target saja, tanpa membandingkan prediksi', () => {
    const g = goalTime(race({ goal: 'fun', targetSec: 2700 }), pred([3000, 3120]))
    expect(g).toMatchObject({ sec: 2700, source: 'target', warn: false })
    expect(g.note).toMatch(/santai/)
    expect(goalTime(race({ goal: 'fun' }), pred([3000, 3120]))).toMatchObject({ sec: null, source: null })
  })
  it('checklist keluarga, tanpa taper/target', () => {
    const base = { race: race({ goal: 'fun' }), today: '2027-03-30', workouts: null, checkins: [], pain: [], shoe: null }
    expect(raceChecklist(base).map((i) => i.id)).toEqual(['family', 'hday', 'gear', 'fuel', 'warmup'])
    const pain = [{ part: 'knee', label: 'Lutut', max3: 3, days: 1 }] as never
    expect(raceChecklist({ ...base, pain }).map((i) => i.id)).toContain('pain')
  })
})

describe('pacing', () => {
  it('total selalu sama dengan waktu acuan di semua strategi', () => {
    for (const s of ['even', 'conservative', 'negative'] as const) {
      const p = pacePlan(10, 3000, s)
      expect(p).toHaveLength(10)
      expect(p.at(-1)!.cumSec).toBe(3000)
    }
    const even = pacePlan(10, 3000, 'even')
    expect(new Set(even.map((r) => r.paceSec))).toEqual(new Set([300]))
    const c = pacePlan(10, 3000, 'conservative')
    expect(c[0]!.paceSec).toBeGreaterThan(c[4]!.paceSec)
    expect(c[9]!.paceSec).toBeLessThan(c[4]!.paceSec)
    const n = pacePlan(10, 3000, 'negative')
    expect(n[0]!.paceSec).toBeGreaterThan(n[9]!.paceSec)
  })
  it('jarak tidak bulat: baris terakhir parsial (21,1 km)', () => {
    const p = pacePlan(21.1, 7200, 'even')
    expect(p).toHaveLength(22)
    expect(p.at(-1)!.distM).toBe(100)
    expect(p.at(-1)!.cumSec).toBe(7200)
  })
  it('HR per jarak dari LTHR', () => {
    expect(hrBand(10, 170)).toEqual([162, 172])
    expect(hrBand(42.2, 170)).toEqual([143, 153])
  })
})

describe('checklist', () => {
  const base = { race: race(), today: '2027-03-30', workouts: null, checkins: [], pain: [], shoe: null }
  it('item dasar + asupan sesuai jarak', () => {
    const ids = raceChecklist(base).map((i) => i.id)
    expect(ids).toEqual(['taper', 'sleep', 'shoe', 'h1', 'hday', 'gear', 'warmup', 'fuel'])
    expect(raceChecklist(base).find((i) => i.id === 'fuel')!.detail).toMatch(/tidak diperlukan/)
    expect(raceChecklist({ ...base, race: race({ distanceKm: 21.1 }) }).find((i) => i.id === 'fuel')!.detail).toMatch(/Gel/)
  })
  it('tidur kurang, sepatu baru, nyeri → warn', () => {
    const ci = (date: string, h: number) => ({ id: date, date, sleepHours: h, sleepQuality: null, fatigue: null, soreness: null, pain: [], notes: '', createdAt: 0, updatedAt: 0 })
    const shoe = { shoe: { id: 's', name: 'Racer', startDate: '2027-03-01', startKm: 0, limitKm: 500, isDefault: true, retired: false, createdAt: 0 }, runs: 1, runKm: 12, totalKm: 12, ratio: 0.02, lastRun: null }
    const items = raceChecklist({ ...base, checkins: [ci('2027-03-28', 5.5), ci('2027-03-29', 6), ci('2027-03-30', 6)], shoe, pain: [{ key: 'knee-L', label: 'lutut kiri', days: 2, max3: 3, today: 0 }] })
    expect(items.find((i) => i.id === 'sleep')!.status).toBe('warn')
    expect(items.find((i) => i.id === 'shoe')!.detail).toMatch(/Masih baru/)
    expect(items.find((i) => i.id === 'pain')!.detail).toMatch(/tidak mendiagnosis/)
  })
  it('nyeri ringan 3 hari terakhir tetap diingatkan; lebih lama diabaikan', () => {
    const ci = (date: string, score: number) => ({ id: date, date, sleepHours: null, sleepQuality: null, fatigue: null, soreness: null, pain: [{ area: 'calf' as const, side: 'R' as const, score }], notes: '', createdAt: 0, updatedAt: 0 })
    expect(recentPain([ci('2027-03-29', 2)], '2027-03-30')).toMatchObject([{ max3: 2, days: 1 }])
    expect(recentPain([ci('2027-03-26', 6)], '2027-03-30')).toEqual([])
  })
})

describe('setelah lomba', () => {
  it('lari di tanggal lomba dengan jarak ±15%', () => {
    expect(findRaceActivity(race(), [act('2027-04-04', 3), act('2027-04-04', 10.1), act('2027-04-03', 10)])!.distanceKm).toBe(10.1)
    expect(findRaceActivity(race(), [act('2027-04-04', 5)])).toBeNull()
    // dua lari 10 km di hari lomba: bertanda lomba diutamakan, lalu pace tercepat
    const slow = act('2027-04-04', 10, { id: 'long', elapsedSec: 4300 })
    const fast = act('2027-04-04', 10, { id: 'fast', elapsedSec: 3100 })
    expect(findRaceActivity(race(), [slow, fast])!.id).toBe('fast')
    expect(findRaceActivity(race(), [fast, { ...slow, runType: { type: 'race', confirmedAt: 1 } }])!.id).toBe('long')
  })
  it('rencana vs aktual per km & hasil vs prediksi', () => {
    const plan = pacePlan(10, 3000, 'even')
    const splits = Array.from({ length: 10 }, (_, i): Split => ({ index: i + 1, distM: 1000, movingSec: 0, paceSec: i < 5 ? 295 : 310, hr: null, cad: null, gainM: null, lossM: null }))
    const c = compareSplits(plan, splits)
    expect(c[0]).toEqual({ km: 1, planPace: 300, actualPace: 295, deltaSec: -5 })
    expect(c[9]!.deltaSec).toBe(10)
    const r = raceResult(act('2027-04-04', 10, { elapsedSec: 3025 }), 3000, pred([3000, 3120]), splits)!
    expect(r).toMatchObject({ timeSec: 3025, basis: 'elapsed', vsGoalSec: 25, vsPrediction: 'within', halfDiff: 15 })
  })
  it('validasi setelan rencana', () => {
    expect(validRacePlans({ r: { strategy: 'even', checked: ['gear'], activityId: null } })).toBe(true)
    expect(validRacePlans({ r: { strategy: 'fast', checked: [], activityId: null } })).toBe(false)
    expect(validRacePlans([])).toBe(false)
  })
})
