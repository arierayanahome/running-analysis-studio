import { describe, expect, it } from 'vitest'
import type { Activity, PlanWorkout, RunType } from '../storage/types'
import { buildMonthly, defaultMonth, shiftMonth } from './monthly'

let seq = 0
function run(date: string, km: number, paceSec: number, hr: number | null, extra: Partial<Activity> = {}): Activity {
  const t = Date.parse(`${date}T06:00:00Z`)
  return {
    id: `a${++seq}`,
    source: 'strava',
    dedupeKey: `k${seq}`,
    name: `Lari ${date}`,
    sport: 'run',
    sportRaw: 'Run',
    startTime: t,
    date,
    distanceKm: km,
    movingSec: Math.round(km * paceSec),
    elapsedSec: Math.round(km * paceSec),
    elevationGainM: km * 5,
    avgHr: hr,
    maxHr: null,
    importedAt: 0,
    ...extra,
  }
}

/** 3×/minggu (Sen, Rab, Sab) dengan km per lari & pace/HR yang bisa diatur per bulan */
function month(ym: string, kmPer: number, pace: number, hr: number, longKm?: number): Activity[] {
  const out: Activity[] = []
  const days = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate()
  for (let d = 1; d <= days; d++) {
    const iso = `${ym}-${String(d).padStart(2, '0')}`
    const wd = new Date(`${iso}T00:00:00Z`).getUTCDay()
    if (wd === 1 || wd === 3) out.push(run(iso, kmPer, pace, hr))
    if (wd === 6) out.push(run(iso, longKm ?? kmPer, pace + 10, hr))
  }
  return out
}

const none = new Map<string, RunType>()

describe('buildMonthly', () => {
  it('volume stabil + aerobic base membaik bila ≥ 2 indikator sejalan', () => {
    const acts = [...month('2026-07', 6, 420, 150), ...month('2026-08', 6, 415, 149), ...month('2026-09', 6, 410, 149), ...month('2026-10', 6, 395, 144)]
    const r = buildMonthly({ activities: acts, types: none, ym: '2026-10', today: '2026-12-17' })
    expect(r.current.runs).toBeGreaterThan(10)
    expect(r.load.status).toBe('stable')
    expect(r.load.confidence).toBe('high')
    expect(r.aerobic.verdict).toBe('better')
    expect(r.findings.find((f) => f.id === 'aerobic')?.title).toMatch(/meningkat/)
    // jarak sama (6 km bukan bucket; long 6 km juga) → tidak ada bucket
    expect(r.distances).toHaveLength(0)
  })

  it('lonjakan volume & long run → peringatan + saran', () => {
    const acts = [...month('2026-07', 5, 420, 150, 8), ...month('2026-08', 5, 420, 150, 8), ...month('2026-09', 5, 420, 150, 8), ...month('2026-10', 8, 420, 150, 14)]
    const r = buildMonthly({ activities: acts, types: none, ym: '2026-10', today: '2026-12-17' })
    expect(r.load.status).toBe('spike')
    expect(r.load.confidence).toBe('high')
    const f = r.findings.find((x) => x.id === 'load')!
    expect(f.tone).toBe('warn')
    expect(f.advice).toMatch(/menahan volume/)
    expect(r.longRunSpikes.length).toBeGreaterThanOrEqual(1)
    expect(r.longRunSpikes[0]!.prevLongestKm).toBe(8)
    expect(r.weekSpikes.length).toBeGreaterThanOrEqual(1)
    expect(r.findings.filter((x) => x.id === 'weeks')).toHaveLength(1)
  })

  it('riwayat pendek → tidak menilai, tanpa saran', () => {
    const acts = month('2026-11', 5, 420, 150)
    const r = buildMonthly({ activities: acts, types: none, ym: '2026-11', today: '2026-12-17' })
    expect(r.load.status).toBeNull()
    expect(r.load.confidence).toBe('low')
    expect(r.aerobic.verdict).toBeNull()
    expect(r.findings.every((f) => f.confidence !== 'low' || f.advice === null)).toBe(true)
  })

  it('bulan berjalan dinormalkan per hari yang sudah lewat', () => {
    const acts = [...month('2026-09', 5, 420, 150), ...month('2026-10', 5, 420, 150), ...month('2026-11', 5, 420, 150), ...month('2026-12', 5, 420, 150)]
    const r = buildMonthly({ activities: acts, types: none, ym: '2026-12', today: '2026-12-17' })
    expect(r.partial).toBe(true)
    expect(r.current.days).toBe(17)
    expect(r.current.runs).toBe(acts.filter((a) => a.date >= '2026-12-01' && a.date <= '2026-12-17').length)
    expect(r.load.status).toBe('stable')
    expect(r.load.confidence).toBe('medium')
  })

  it('jarak sama: lebih cepat & HR lebih rendah = efisiensi naik; lari keras dikecualikan', () => {
    const acts = [
      run('2026-08-02', 10, 420, 152),
      run('2026-08-16', 10, 418, 151),
      run('2026-09-06', 10, 415, 151),
      run('2026-09-20', 10, 416, 150),
      run('2026-10-04', 10, 400, 146),
      run('2026-10-18', 10, 398, 145),
      run('2026-10-25', 10, 330, 175),
    ]
    const types = new Map<string, RunType>([[acts[6]!.id, 'tempo']])
    const r = buildMonthly({ activities: acts, types, ym: '2026-10', today: '2026-12-17' })
    const d = r.distances.find((x) => x.id === '10k')!
    expect(d.now.n).toBe(2)
    expect(d.quadrant).toBe('efficient')
    expect(d.confidence).toBe('medium')
    expect(r.findings.some((f) => f.id === 'dist-10k' && f.tone === 'ok')).toBe(true)
  })

  it('jarak sama: lebih lambat & HR lebih tinggi = perlu perhatian', () => {
    const acts = [run('2026-09-06', 5, 400, 145), run('2026-09-20', 5, 400, 145), run('2026-10-04', 5, 420, 152)]
    const r = buildMonthly({ activities: acts, types: none, ym: '2026-10', today: '2026-12-17' })
    expect(r.distances[0]!.quadrant).toBe('strained')
    expect(r.distances[0]!.confidence).toBe('low')
  })

  it('volume turun saat fase taper → wajar, tanpa saran', () => {
    const acts = [...month('2026-07', 8, 420, 150), ...month('2026-08', 8, 420, 150), ...month('2026-09', 8, 420, 150), ...month('2026-10', 4, 420, 150)]
    const w = (date: string, phase: PlanWorkout['phase']): PlanWorkout => ({ id: date, planId: 'p', date, week: date, phase, kind: 'easy', title: 'Easy', distanceKm: 5, durationMin: null, paceSec: null, effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned' })
    const r = buildMonthly({ activities: acts, types: none, ym: '2026-10', today: '2026-12-17', workouts: [w('2026-10-05', 'taper'), w('2026-10-12', 'race')] })
    expect(r.load.status).toBe('down')
    const f = r.findings.find((x) => x.id === 'load')!
    expect(f.title).toMatch(/sesuai fase/)
    expect(f.advice).toBeNull()
    expect(r.plan?.plannedKm).toBe(10)
  })

  it('porsi intensitas dari jenis lari', () => {
    const acts = month('2026-10', 6, 420, 150)
    const types = new Map<string, RunType>(acts.map((a, i) => [a.id, i % 2 ? 'tempo' : 'easy']))
    const r = buildMonthly({ activities: acts, types, ym: '2026-10', today: '2026-12-17' })
    expect(r.mix.knownPct).toBe(100)
    expect(r.mix.easyPct).toBeLessThan(70)
    expect(r.findings.find((f) => f.id === 'mix')?.advice).toMatch(/pace/)
  })
})

describe('helper bulan', () => {
  it('shiftMonth & defaultMonth', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(defaultMonth([run('2026-11-03', 5, 400, 140)], '2026-12-17')).toBe('2026-11')
    expect(defaultMonth([run('2026-12-03', 5, 400, 140)], '2026-12-17')).toBe('2026-12')
  })
})
