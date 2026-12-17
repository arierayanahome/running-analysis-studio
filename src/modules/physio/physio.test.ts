import { describe, expect, it } from 'vitest'
import type { Activity, ActivityStream } from '../storage/types'
import type { StreamAnalysis } from '../streams/analyze'
import { buildZones, EMPTY_PHYSIO, lastFourWeeksMix, mixAdvice, mixByWeek, mixInsight, validatePhysioForm, zoneContext, estimateHrVo2, estimateLthr, estimateVdot, intensityMix, lthrFromTest, paceAt, timeInZones, vdotOf, zoneOf } from './physio'

let seq = 0
const act = (date: string, km: number, sec: number, o: Partial<Activity> = {}): Activity => ({ id: `act-${String(++seq).padStart(4, '0')}`, source: 'gpx', dedupeKey: `k${seq}`, name: `Lari ${seq}`, sport: 'run', sportRaw: 'run', startTime: Date.parse(`${date}T06:00:00Z`), date, distanceKm: km, movingSec: sec, elapsedSec: sec, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 0, ...o })
/** rekaman 1 dtk: segmen [menit, pace dtk/km, hr] */
function stream(id: string, segs: [number, number, number | null][]): ActivityStream {
  const t = [0], d = [0], hr: (number | null)[] = [segs[0]![2]], moving = [true]
  for (const [min, pace, h] of segs)
    for (let i = 0; i < min * 60; i++) {
      t.push(t.at(-1)! + 1)
      d.push(d.at(-1)! + 1000 / pace)
      hr.push(h)
      moving.push(true)
    }
  return { activityId: id, version: 1, source: 'gpx', fileName: 'x.gpx', startTime: 0, t, d, moving, ele: null, hr, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 0 }
}
const T = '2026-12-17'

describe('VDOT & threshold pace', () => {
  it('rumus Daniels: 10K 50:00 ≈ VDOT 40, T-pace ≈ 5:05/km', () => {
    expect(vdotOf(10000, 3000)).toBeCloseTo(40, 0)
    expect(paceAt(40, 0.88)).toBeGreaterThan(300)
    expect(paceAt(40, 0.88)).toBeLessThan(310)
  })
  it('usaha keras ≤ 60 mnt → keyakinan tinggi; hanya santai → rendah, rentang condong ke atas', () => {
    const tempo = act('2026-12-10', 8, 8 * 300)
    const easy = act('2026-12-12', 8, 8 * 420)
    const hard = estimateVdot({ activities: [tempo, easy], types: new Map([[tempo.id, 'tempo']]), segments: new Map(), asOf: T })!
    expect(hard.confidence).toBe('high')
    expect(hard.basis.activityId).toBe(tempo.id)
    expect(hard.thresholdPace[0]).toBeLessThan(hard.thresholdPace[1])
    const low = estimateVdot({ activities: [easy], types: new Map([[easy.id, 'easy']]), segments: new Map(), asOf: T })!
    expect(low.confidence).toBe('low')
    expect(low.range[1]).toBeGreaterThan(low.value)
    expect(low.notes[0]).toMatch(/kemungkinan lebih tinggi/)
    expect(estimateVdot({ activities: [], types: new Map(), segments: new Map(), asOf: T })).toBeNull()
  })
})

describe('VO2max dari HR', () => {
  const an = (n: number): StreamAnalysis =>
    ({ paceCvPct: 4, splits: Array.from({ length: n }, (_, i) => ({ index: i, distM: 1000, movingSec: 300, paceSec: 300, hr: 148, cad: null, gainM: 0, lossM: 0 })) }) as unknown as StreamAnalysis
  const runs = [0, 1, 2].map((i) => ({ activity: act(`2026-12-1${i}`, 7, 2100), type: 'easy' as const, an: an(7) }))
  it('5:00/km @ 70% HRR → ±60,6; butuh HR istirahat', () => {
    const r = estimateHrVo2(runs, { value: 190, source: 'manual' }, 50, T)
    expect(r.value).toBeCloseTo(60.6, 1)
    expect(r.confidence).toBe('medium')
    expect(r.runs).toBe(3)
    expect(r.notes[0]).toMatch(/panas/)
    expect(estimateHrVo2(runs, { value: 190, source: 'manual' }, null, T).missing).toMatch(/HR istirahat/)
    expect(estimateHrVo2(runs, { value: 190, source: 'observed' }, 50, T).confidence).toBe('low')
    expect(estimateHrVo2(runs.slice(0, 1), { value: 190, source: 'manual' }, 50, T).value).toBeNull()
  })
})

describe('LTHR & zona', () => {
  it('tes 30 menit: rata-rata HR menit 10–30', () => {
    const s = stream('t', [[10, 300, 160], [25, 300, 170]])
    expect(lthrFromTest(s)).toEqual({ lthr: 170, paceSec: 300 })
    expect(lthrFromTest(stream('t2', [[20, 300, 160]]))).toBeNull()
  })
  it('otomatis dari tempo stabil 20 menit; tanpa usaha keras → rentang kasar', () => {
    const a = act('2026-12-10', 7, 35 * 60)
    const s = stream(a.id, [[5, 360, 140], [30, 300, 168]])
    const r = estimateLthr(EMPTY_PHYSIO, [{ activity: a, type: 'tempo', stream: s }], { value: 190, source: 'manual' }, T)!
    expect(r).toMatchObject({ value: 168, source: 'auto', confidence: 'medium' })
    const easy = estimateLthr(EMPTY_PHYSIO, [{ activity: a, type: 'easy', stream: stream(a.id, [[35, 400, 140]]) }], { value: 190, source: 'manual' }, T)!
    expect(easy).toMatchObject({ value: null, source: 'rough', confidence: 'low', range: [162, 175] })
    expect(estimateLthr({ ...EMPTY_PHYSIO, lthr: 172 }, [], { value: null, source: null }, T)).toMatchObject({ value: 172, source: 'manual', confidence: 'high' })
  })
  it('zona: LTHR (Friel) > Karvonen > % HR maks', () => {
    expect(buildZones(170, 190, 50)).toEqual({ method: 'lthr', bounds: [145, 153, 162, 170] })
    expect(buildZones(null, 190, 50)).toEqual({ method: 'hrr', bounds: [134, 148, 162, 176] })
    expect(buildZones(null, 190, null)?.method).toBe('hrmax')
    expect(buildZones(null, null, null)).toBeNull()
    const z = buildZones(170, 190, 50)!
    expect([120, 150, 160, 168, 175].map((h) => zoneOf(h, z))).toEqual([0, 1, 2, 3, 4])
  })
  it('waktu per zona & distribusi intensitas', () => {
    const z = buildZones(170, 190, 50)!
    const a1 = act('2026-12-10', 6, 40 * 60)
    const s1 = stream(a1.id, [[30, 400, 150], [10, 300, 172]])
    const t = timeInZones(s1, z, 190)!
    expect(t.sec[1]).toBe(1800)
    expect(t.sec[4]).toBe(600)
    expect(t.coveragePct).toBe(100)
    const a2 = act('2026-12-11', 5, 30 * 60)
    const s2 = stream(a2.id, [[30, 400, null]])
    const mix = intensityMix([a1, a2], new Map([[a1.id, s1], [a2.id, s2]]), z, 190, '2026-12-07', '2026-12-14')!
    expect(mix).toMatchObject({ lowPct: 75, midPct: 0, highPct: 25, runs: 1, totalRuns: 2 })
  })
})

describe('isian profil', () => {
  const from = { activityId: 'a', date: '2026-12-01' }
  it('valid: koma desimal, kosong = null, sumber tes ikut tersimpan; LTHR kosong → sumber dibuang', () => {
    const r = validatePhysioForm({ maxHr: '188', restHr: '', lthr: '170', zeppVo2: '47,5' }, from)
    expect(r.value).toEqual({ maxHr: 188, restHr: null, lthr: 170, lthrFrom: from, zeppVo2: 47.5 })
    expect(validatePhysioForm({ maxHr: '', restHr: '', lthr: '', zeppVo2: '' }, from).value?.lthrFrom).toBeNull()
  })
  it('menolak angka di luar rentang & kombinasi tidak masuk akal', () => {
    expect(validatePhysioForm({ maxHr: '300', restHr: '', lthr: '', zeppVo2: '' }, null).errors.maxHr).toBeTruthy()
    expect(validatePhysioForm({ maxHr: '180', restHr: '150', lthr: '', zeppVo2: '' }, null).errors.restHr).toBeTruthy()
    expect(validatePhysioForm({ maxHr: '180', restHr: '', lthr: '185', zeppVo2: '' }, null).errors.lthr).toBeTruthy()
    expect(validatePhysioForm({ maxHr: '180.5', restHr: '', lthr: '', zeppVo2: '' }, null).value).toBeNull()
  })
})

describe('distribusi intensitas & insight', () => {
  const mk = (n: number, hr: number, day: number) => Array.from({ length: n }, (_, i) => {
    const a = act(`2026-12-${String(day + i).padStart(2, '0')}`, 6, 1800)
    return { a, s: stream(a.id, [[30, 300, hr]]) }
  })
  it('saran hanya bila ≥ 4 lari ber-HR; < 72% rendah → info, keyakinan rendah tanpa saran bila zona perkiraan', () => {
    expect(mixAdvice(null)).toBeNull()
    const m = { lowPct: 60, midPct: 25, highPct: 15, runs: 3, totalRuns: 5, sec: 1 }
    expect(mixAdvice(m)).toBeNull()
    expect(mixAdvice({ ...m, runs: 4 })!.tone).toBe('warn')
    expect(mixAdvice({ ...m, runs: 4, lowPct: 80 })!.tone).toBe('ok')
    const i = mixInsight({ ...m, runs: 4 }, false)!
    expect(i.id).toBe('hr-low')
    expect(i.confidence).toBe('low')
    expect(i.advice).toBeNull()
    expect(mixInsight({ ...m, runs: 4 }, true)!.advice).toMatch(/Z2/)
    expect(mixInsight({ ...m, runs: 4, lowPct: 85 }, true)).toBeNull()
  })
  it('zoneContext: HR maks manual → zona andal; mix 4 minggu & per minggu', () => {
    const runs = [...mk(3, 140, 10), ...mk(2, 155, 2)]
    const acts = runs.map((r) => r.a)
    const ctx = zoneContext({ ...EMPTY_PHYSIO, maxHr: 190, restHr: 50 }, acts, runs.map((r) => r.s), () => 'easy', T)
    expect(ctx.reliable).toBe(true)
    expect(ctx.zones?.method).toBe('hrr')
    const m = lastFourWeeksMix(ctx, acts, T)!
    expect(m.runs).toBe(5)
    expect(m.lowPct).toBe(60)
    const weeks = mixByWeek(acts, ctx.streamMap, ctx.zones!, 190, '2026-12-14', 3)
    expect(weeks.map((w) => w.week)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14'])
    expect(weeks.map((w) => w.mix?.lowPct ?? null)).toEqual([0, 100, null])
    const noMax = zoneContext(EMPTY_PHYSIO, acts, runs.map((r) => r.s), () => null, T)
    expect(noMax.zones).toBeNull()
    expect(lastFourWeeksMix(noMax, acts, T)).toBeNull()
  })
})
