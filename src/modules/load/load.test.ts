import { describe, expect, it } from 'vitest'
import { buildZones } from '../physio/physio'
import type { Activity, ActivityStream, PlanWorkout, StrengthSession } from '../storage/types'
import { acwr, computeLoads, loadInsight, loadWeeks, rpeByDate, rpeWeight, runLoad, strengthLoad, weekLoad, type LoadContext, type RunLoad } from './load'

let seq = 0
const act = (date: string, min: number, o: Partial<Activity> = {}): Activity => ({ id: `a${++seq}`, source: 'gpx', dedupeKey: `k${seq}`, name: 'x', sport: 'run', sportRaw: 'run', startTime: 0, date, distanceKm: 5, movingSec: min * 60, elapsedSec: min * 60, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 0, ...o })
function stream(id: string, segs: [number, number | null][]): ActivityStream {
  const t = [0], d = [0], hr: (number | null)[] = [segs[0]![1]], moving = [true]
  for (const [min, h] of segs)
    for (let i = 0; i < min * 60; i++) {
      t.push(t.at(-1)! + 1)
      d.push(d.at(-1)! + 3)
      hr.push(h)
      moving.push(true)
    }
  return { activityId: id, version: 1, source: 'gpx', fileName: 'x', startTime: 0, t, d, moving, ele: null, hr, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 0 }
}
const zones = buildZones(170, 190, 50)! // Friel: 145/153/162/170
const ctx = (o: Partial<LoadContext> = {}): LoadContext => ({ zones, maxHr: 190, streams: new Map(), types: new Map(), rpeByDate: new Map(), ...o })

describe('beban per lari', () => {
  it('rekaman HR: menit × bobot zona (TRIMP Edwards)', () => {
    const a = act('2026-12-10', 40)
    const s = stream(a.id, [[20, 150], [20, 165]]) // 20 mnt Z2 + 20 mnt Z4
    expect(runLoad(a, ctx({ streams: new Map([[a.id, s]]) }))).toMatchObject({ load: 20 * 2 + 20 * 4, method: 'hr' })
  })
  it('urutan cadangan: HR rata-rata → RPE jurnal → jenis lari → asumsi santai', () => {
    expect(runLoad(act('2026-12-10', 30, { avgHr: 158 }), ctx())).toMatchObject({ load: 90, method: 'avgHr' })
    expect(runLoad(act('2026-12-11', 30), ctx({ rpeByDate: new Map([['2026-12-11', 7]]) }))).toMatchObject({ load: 120, method: 'rpe' })
    expect(runLoad(act('2026-12-12', 30, { runType: { type: 'tempo', confirmedAt: 1 } }), ctx())).toMatchObject({ load: 105, method: 'type' })
    expect(runLoad(act('2026-12-13', 30), ctx())).toMatchObject({ load: 60, method: 'assumed' })
    expect(runLoad(act('2026-12-13', 30, { avgHr: 150 }), ctx({ zones: null }))!.method).toBe('assumed')
    expect(rpeWeight(1)).toBe(1)
    expect(rpeWeight(10)).toBe(5)
  })
  it('RPE jurnal hanya dipakai bila hari itu satu lari; strength sRPE terpisah', () => {
    const acts = [act('2026-12-01', 30), act('2026-12-02', 30), act('2026-12-02', 20)]
    const j = (date: string, rpe: number) => ({ id: date, sessionId: null, date, distance: null, averagePace: null, averageHeartRate: null, maxHeartRate: null, cadence: null, rpe, bodyCondition: '', notes: '' })
    expect([...rpeByDate([j('2026-12-01', 5), j('2026-12-02', 6)], acts)]).toEqual([['2026-12-01', 5]])
    // 11C: catatan yang dikaitkan ke lari → per lari, juga di hari dengan 2 lari
    const linked = { ...j('2026-12-02', 8), id: 'l', activityId: acts[2]!.id }
    const m = rpeByDate([linked], acts)
    expect([...m]).toEqual([[acts[2]!.id, 8]])
    expect(runLoad(acts[2]!, ctx({ zones: null, rpeByDate: m }))).toMatchObject({ method: 'rpe', load: 80 })
    expect(runLoad(acts[1]!, ctx({ zones: null, rpeByDate: m }))?.method).not.toBe('rpe')
    const st = (rpe: number | null, min: number): StrengthSession => ({ id: 's', date: '2026-12-01', startedAt: 0, finishedAt: min * 60000, templateId: null, name: '', entries: [], rpe, notes: '' })
    expect(strengthLoad(st(6, 40))).toBe(240)
    expect(strengthLoad(st(null, 40))).toBeNull()
  })
})

describe('rasio akut:kronis', () => {
  const T = '2026-12-14'
  const L = (date: string, load: number, method: RunLoad['method'] = 'hr'): RunLoad => ({ activityId: date, date, load, method })
  const steady = ['2026-11-17', '2026-11-20', '2026-11-24', '2026-11-27', '2026-12-01', '2026-12-04'].map((d) => L(d, 100))
  it('lonjakan: 7 hari 400 vs rata-rata 4 minggu → > 1,5× → peringatan', () => {
    const loads = [...steady, L('2026-12-09', 200), L('2026-12-12', 200)]
    const a = acwr(loads, '2026-11-01', T)
    expect(a.acute).toBe(400)
    expect(a.chronic).toBe(250)
    expect(a.ratio).toBe(1.6)
    expect(a.confidence).toBe('medium')
    const i = loadInsight(a, null)!
    expect(i.id).toBe('load-spike')
    expect(i.advice).toBeTruthy()
  })
  it('keyakinan rendah bila sebagian besar beban perkiraan → tanpa saran', () => {
    const loads = [...steady.map((l) => ({ ...l, method: 'type' as const })), L('2026-12-09', 200, 'type'), L('2026-12-12', 200, 'type')]
    const a = acwr(loads, '2026-11-01', T)
    expect(a.confidence).toBe('low')
    expect(loadInsight(a, null)!.advice).toBeNull()
  })
  it('riwayat < 4 minggu atau beban kecil → rasio null dengan alasan', () => {
    expect(acwr(steady, '2026-11-20', T).missing).toMatch(/4 minggu/)
    expect(acwr([L('2026-12-01', 30)], '2026-10-01', T).missing).toMatch(/terlalu kecil/)
  })
  it('turun dekat lomba = taper wajar; turun tanpa lomba tidak memicu apa-apa', () => {
    const loads = [...steady, L('2026-11-30', 100), L('2026-12-10', 60)]
    const a = acwr(loads, '2026-11-01', T)
    expect(a.ratio!).toBeLessThan(0.8)
    expect(loadInsight(a, 7)!.id).toBe('load-taper')
    expect(loadInsight(a, null)).toBeNull()
    expect(loadInsight(a, 30)).toBeNull()
  })
})

describe('beban per minggu', () => {
  it('jumlah per minggu, strength terpisah, minggu ringan dari program', () => {
    const a1 = act('2026-12-08', 40, { avgHr: 150 })
    const a2 = act('2026-12-01', 40)
    const loads = computeLoads([a1, a2], ctx())
    const w = (week: string, km: number, phase: PlanWorkout['phase'] = 'build'): PlanWorkout => ({ id: week, planId: 'p', date: week, week, phase, kind: 'easy', title: '', distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned' })
    const st: StrengthSession = { id: 's', date: '2026-12-09', startedAt: 0, finishedAt: 30 * 60000, templateId: null, name: '', entries: [], rpe: 5, notes: '' }
    const weeks = loadWeeks(loads, [st], [w('2026-11-30', 30), w('2026-12-07', 22), w('2026-12-14', 10, 'taper')], '2026-12-14', 3)
    expect(weeks.map((x) => [x.week, x.run, x.strength, x.light])).toEqual([
      ['2026-11-30', 80, null, false],
      ['2026-12-07', 80, 150, true],
      ['2026-12-14', 0, null, true],
    ])
    expect(weeks[1]!.measuredPct).toBe(100)
    expect(weeks[0]!.measuredPct).toBe(0)
  })
})

describe('beban satu minggu (ringkasan mingguan)', () => {
  it('vs rata-rata 4 minggu sebelumnya; minggu sebelum lari pertama tidak dihitung', () => {
    const L = (date: string, load: number): RunLoad => ({ activityId: date, date, load, method: 'hr' })
    const loads = [L('2026-11-24', 100), L('2026-12-01', 200), L('2026-12-08', 300)]
    expect(weekLoad(loads, '2026-12-07', '2026-11-24')).toEqual({ run: 300, runs: 1, prevAvg: 150, measuredPct: 100 })
    expect(weekLoad(loads, '2026-12-07', null).prevAvg).toBeNull()
  })
})
