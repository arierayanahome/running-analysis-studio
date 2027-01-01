import { describe, expect, it } from 'vitest'
import type { Activity, ActivityStream } from '../storage/types'
import type { StreamAnalysis } from '../streams/analyze'
import { buildZones, compareLt, EMPTY_PHYSIO, resolveZones, validPhysio, zoneMethodText, lastFourWeeksMix, mixAdvice, mixByWeek, mixInsight, validatePhysioForm, zoneContext, estimateHrVo2, estimateLthr, estimateVdot, intensityMix, lthrFromTest, paceAt, timeInZones, timeAtVdot, vdotOf, zoneOf, zoneConfidence, zoneDelta, easyPrevPct, zoneDistribution, zoneRanges, zoneStats } from './physio'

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
  it('11L: lari "keras" yang lambat tidak menurunkan VDOT di bawah lari lain yang lebih baik', () => {
    const slowHard = act('2026-12-15', 6, 6 * 570) // 9:30/km tapi ditandai tempo (mis. HR tinggi karena panas)
    const goodEasy = act('2026-12-08', 5, 5 * 360) // 5 km 30:00 → VDOT ±31
    const v = estimateVdot({ activities: [slowHard, goodEasy], types: new Map([[slowHard.id, 'tempo'], [goodEasy.id, 'easy']]), segments: new Map(), asOf: T })!
    expect(v.basis.activityId).toBe(goodEasy.id)
    expect(v.value).toBeGreaterThan(30)
    expect(v.confidence).toBe('low')
    // lari keras yang lebih cepat tetap dipakai, dengan keyakinan tinggi
    const fastHard = act('2026-12-14', 5, 5 * 340)
    const w = estimateVdot({ activities: [slowHard, goodEasy, fastHard], types: new Map([[slowHard.id, 'tempo'], [goodEasy.id, 'easy'], [fastHard.id, 'tempo']]), segments: new Map(), asOf: T })!
    expect(w.basis.activityId).toBe(fastHard.id)
    expect(w.confidence).toBe('high')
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
    expect(estimateLthr({ ...EMPTY_PHYSIO, lthr: 172, lthrFrom: { activityId: 'a', date: T } }, [], { value: null, source: null }, T)).toMatchObject({ value: 172, source: 'test', confidence: 'high' })
    // 10S: angka ketikan manual lama (tanpa tes) tidak menimpa analisa app
    expect(estimateLthr({ ...EMPTY_PHYSIO, lthr: 172 }, [], { value: null, source: null }, T)).toBeNull()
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
    expect(mix).toMatchObject({ lowPct: 75, midPct: 0, highPct: 25, zonePct: [0, 75, 0, 0, 25], runs: 1, totalRuns: 2 })
  })
})

const Z0 = { zeppLtHr: '', zeppLtPace: '', zeppLtDate: '', z2: '', z3: '', z4: '', z5: '' }

describe('isian profil', () => {
  const from = { activityId: 'a', date: '2026-12-01' }
  it('valid: koma desimal, kosong = null, sumber tes ikut tersimpan; LTHR kosong → sumber dibuang', () => {
    const r = validatePhysioForm({ maxHr: '188', restHr: '', lthr: '170', zeppVo2: '47,5', ...Z0 }, from)
    expect(r.value).toEqual({ maxHr: 188, restHr: null, lthr: 170, lthrFrom: from, zeppVo2: 47.5, zeppLt: null, ltSource: 'zepp', zonesManual: null })
    expect(validatePhysioForm({ maxHr: '', restHr: '', lthr: '', zeppVo2: '', ...Z0 }, from).value?.lthrFrom).toBeNull()
    expect(validatePhysioForm({ maxHr: '', restHr: '', lthr: '170', zeppVo2: '', ...Z0 }, null).value).toMatchObject({ lthr: null, lthrFrom: null })
  })
  it('menolak angka di luar rentang & kombinasi tidak masuk akal', () => {
    expect(validatePhysioForm({ maxHr: '300', restHr: '', lthr: '', zeppVo2: '', ...Z0 }, null).errors.maxHr).toBeTruthy()
    expect(validatePhysioForm({ maxHr: '180', restHr: '150', lthr: '', zeppVo2: '', ...Z0 }, null).errors.restHr).toBeTruthy()
    expect(validatePhysioForm({ maxHr: '180', restHr: '', lthr: '185', zeppVo2: '', ...Z0 }, null).errors.lthr).toBeTruthy()
    expect(validatePhysioForm({ maxHr: '180.5', restHr: '', lthr: '', zeppVo2: '', ...Z0 }, null).value).toBeNull()
  })
})

describe('distribusi intensitas & insight', () => {
  const mk = (n: number, hr: number, day: number) => Array.from({ length: n }, (_, i) => {
    const a = act(`2026-12-${String(day + i).padStart(2, '0')}`, 6, 1800)
    return { a, s: stream(a.id, [[30, 300, hr]]) }
  })
  it('saran hanya bila ≥ 4 lari ber-HR; < 72% rendah → info, keyakinan rendah tanpa saran bila zona perkiraan', () => {
    expect(mixAdvice(null)).toBeNull()
    const m = { lowPct: 60, midPct: 25, highPct: 15, zonePct: [20, 40, 25, 10, 5] as [number, number, number, number, number], runs: 3, totalRuns: 5, sec: 1 }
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

describe('distribusi zona HR per periode (10J)', () => {
  const z = buildZones(null, 190, null)! // % HR maks: 114 / 133 / 152 / 171
  it('waktu per zona dijumlah atas semua lari (ditimbang durasi), lari tanpa rekaman dihitung di totalRuns saja', () => {
    const a1 = act('2026-12-15', 6, 2400)
    const a2 = act('2026-12-17', 5, 1500)
    const a3 = act('2026-12-16', 5, 1800) // tanpa rekaman
    const streams = new Map([[a1.id, stream(a1.id, [[30, 420, 125], [10, 380, 160]])], [a2.id, stream(a2.id, [[20, 400, 120], [5, 330, 175]])]])
    const d = zoneDistribution([a1, a2, a3], streams, z, 190, '2026-12-13', '2026-12-20')!
    expect(d.runs).toBe(2)
    expect(d.totalRuns).toBe(3)
    expect(d.sec.map((s) => Math.round(s / 60))).toEqual([0, 50, 0, 10, 5])
    expect(d.pct).toEqual([0, 77, 0, 15, 8])
    expect(d.easyPct).toBe(77)
    expect(zoneDistribution([a3], streams, z, 190, '2026-12-13', '2026-12-20')).toBeNull()
  })
  it('rentang bpm & keyakinan', () => {
    expect(zoneRanges(z)).toEqual(['< 114', '114–132', '133–151', '152–170', '≥ 171'])
    const d = { sec: [0, 1, 0, 0, 0], pct: [0, 100, 0, 0, 0], totalSec: 1, runs: 2, totalRuns: 2, easyPct: 100 } as const
    expect(zoneConfidence({ ...d, sec: [...d.sec], pct: [...d.pct] } as never, true)).toBe('low') // < 3 lari
    expect(zoneConfidence({ ...d, runs: 5, totalRuns: 6 } as never, true)).toBe('medium')
    expect(zoneConfidence({ ...d, runs: 8, totalRuns: 10 } as never, true)).toBe('high')
    expect(zoneConfidence({ ...d, runs: 8, totalRuns: 20 } as never, true)).toBe('medium') // cakupan < 70%
    expect(zoneConfidence({ ...d, runs: 12, totalRuns: 12 } as never, false)).toBe('low') // zona perkiraan
    expect(zoneConfidence(null, true)).toBe('low')
  })
  it('periode 7/30/365 hari + selisih vs periode sebelumnya hanya bila keduanya ≥ 2 lari', () => {
    const runs = [act('2026-12-08', 4, 1800), act('2026-12-10', 5, 2160), act('2026-12-15', 6, 2400), act('2026-12-17', 5, 1500)]
    const segs: [number, number, number][][] = [[[30, 420, 128]], [[36, 400, 140]], [[30, 420, 125], [10, 380, 160]], [[20, 400, 120], [5, 330, 175]]]
    const streams = runs.map((a, i) => stream(a.id, segs[i]!))
    const ctx = zoneContext({ ...EMPTY_PHYSIO, maxHr: 190 }, runs, streams, () => 'easy', T)
    const st = zoneStats(ctx, runs, T)!
    expect(st.periods.week.from).toBe('2026-12-11')
    expect(st.periods.week.to).toBe('2026-12-18')
    expect(st.periods.week.cur!.runs).toBe(2)
    expect(st.periods.week.prev!.runs).toBe(2)
    expect(zoneDelta(st.periods.week)![1]).toBe(77 - 45)
    expect(st.periods.month.prev).toBeNull()
    expect(zoneDelta(st.periods.month)).toBeNull()
    expect(easyPrevPct(st.periods.week)).toBe(st.periods.week.prev!.easyPct)
    expect(easyPrevPct(st.periods.month)).toBeNull()
    expect(st.periods.year.cur!.runs).toBe(4)
    const none = zoneContext(EMPTY_PHYSIO, [], [], () => null, T)
    expect(zoneStats(none, [], T)).toBeNull()
  })
})

describe('10O ambang laktat Zepp vs analisa app', () => {
  const F = { maxHr: '186', restHr: '', lthr: '', zeppVo2: '', z2: '', z3: '', z4: '', z5: '' }
  it('isian Zepp: HR wajib, pace mm:ss & tanggal opsional, sumber ikut tersimpan', () => {
    const r = validatePhysioForm({ ...F, zeppLtHr: '168', zeppLtPace: '5:45', zeppLtDate: '2026-12-10' }, null, 'app', '2026-12-19')
    expect(r.value?.zeppLt).toEqual({ hr: 168, paceSec: 345, date: '2026-12-10' })
    expect(r.value?.ltSource).toBe('app')
    expect(validatePhysioForm({ ...F, zeppLtHr: '168', zeppLtPace: '', zeppLtDate: '' }, null).value?.zeppLt).toEqual({ hr: 168, paceSec: null, date: null })
  })
  it('isian Zepp: menolak pace salah, tanggal masa depan, HR ≥ HR maks, pace tanpa HR', () => {
    expect(validatePhysioForm({ ...F, zeppLtHr: '168', zeppLtPace: '5:75', zeppLtDate: '' }, null).errors.zeppLtPace).toBeTruthy()
    expect(validatePhysioForm({ ...F, zeppLtHr: '168', zeppLtPace: '', zeppLtDate: '2027-01-01' }, null, 'zepp', '2026-12-19').errors.zeppLtDate).toBeTruthy()
    expect(validatePhysioForm({ ...F, zeppLtHr: '190', zeppLtPace: '', zeppLtDate: '' }, null).errors.zeppLtHr).toBeTruthy()
    expect(validatePhysioForm({ ...F, zeppLtHr: '', zeppLtPace: '5:45', zeppLtDate: '' }, null).errors.zeppLtHr).toBeTruthy()
  })
  it('validPhysio menerima setelan lama (tanpa field 10O) & menolak zeppLt rusak', () => {
    expect(validPhysio({ maxHr: 186, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null })).toBe(true)
    expect(validPhysio({ ...EMPTY_PHYSIO, zeppLt: { hr: 168, paceSec: 345, date: '2026-12-10' }, ltSource: 'app' })).toBe(true)
    expect(validPhysio({ ...EMPTY_PHYSIO, zeppLt: { hr: 20, paceSec: null, date: null } })).toBe(false)
    expect(validPhysio({ ...EMPTY_PHYSIO, ltSource: 'lab' })).toBe(false)
  })
  it('zona: default Zepp, bisa pilih analisa app; analisa app tetap dihitung', () => {
    const zepp = { hr: 168, paceSec: 345, date: null }
    const TF = { activityId: 'tes', date: T }
    const z = resolveZones({ ...EMPTY_PHYSIO, maxHr: 186, lthr: 160, lthrFrom: TF, zeppLt: zepp }, [], [], T)
    expect(z.usedSource).toBe('zepp')
    expect(z.lthr?.value).toBe(168)
    expect(z.lthrApp).toMatchObject({ value: 160, source: 'test' })
    expect(z.zones).toMatchObject({ method: 'lthr', lthrFrom: 'zepp', bounds: [143, 151, 160, 168] })
    expect(zoneMethodText(z.zones!)).toBe('berbasis LTHR Zepp (Friel)')
    const a = resolveZones({ ...EMPTY_PHYSIO, maxHr: 186, lthr: 160, lthrFrom: TF, zeppLt: zepp, ltSource: 'app' }, [], [], T)
    expect(a.usedSource).toBe('app')
    expect(a.zones).toMatchObject({ method: 'lthr', lthrFrom: 'app', bounds: [136, 144, 152, 160] })
  })
  it('zona: pilih app tapi keyakinan rendah → tidak pakai LTHR; tanpa Zepp → perilaku lama', () => {
    const TF = { activityId: 'tes', date: T }
    const a = resolveZones({ ...EMPTY_PHYSIO, maxHr: 186, restHr: 50, zeppLt: { hr: 168, paceSec: null, date: null }, ltSource: 'app' }, [], [], T)
    expect(a.lthrApp?.source).toBe('rough')
    expect(a.zones?.method).toBe('hrr')
    const old = resolveZones({ ...EMPTY_PHYSIO, maxHr: 186, lthr: 165, lthrFrom: TF }, [], [], T)
    expect(old.usedSource).toBe('app')
    expect(old.zones?.lthrFrom).toBe('app')
  })
  it('selisih: HR & pace terhadap rentang app; "jauh" bila > 8 bpm atau > 15 dtk/km', () => {
    const app = { value: 165, range: null, confidence: 'medium' as const, source: 'auto' as const, basis: null, notes: [] }
    const near = compareLt({ hr: 168, paceSec: 345, date: null }, app, [338, 352])
    expect(near).toMatchObject({ hrDiff: 3, paceDiff: 0, far: false })
    expect(near.text).toBe('HR Zepp 3 bpm lebih tinggi · pace Zepp masuk rentang app')
    const far = compareLt({ hr: 155, paceSec: 380, date: null }, app, [338, 352])
    expect(far).toMatchObject({ hrDiff: -10, paceDiff: 28, far: true })
    expect(compareLt(null, app, null).text).toBeNull()
    const rough = compareLt({ hr: 168, paceSec: null, date: null }, { ...app, value: null, range: [158, 171], source: 'rough', confidence: 'low' }, null)
    expect(rough.text).toBe('HR Zepp masuk rentang kasar app')
  })
})

/** Audit program 31 Des, nomor 8: dulu dicari sampai 6 jam saja, jadi VDOT rendah untuk marathon selalu 6:00:00. */
describe('audit program 8: timeAtVdot di atas 6 jam', () => {
  it('VDOT 20 untuk marathon lebih dari 6 jam dan cocok balik ke VDOT 20', () => {
    const t = timeAtVdot(42195, 20)
    expect(t).toBeGreaterThan(6 * 3600)
    expect(vdotOf(42195, t)).toBeCloseTo(20, 1)
  })
})
