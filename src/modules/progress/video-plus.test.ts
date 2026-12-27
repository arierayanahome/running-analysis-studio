import { describe, expect, it } from 'vitest'
import type { Metric } from '../biomechanics/types'
import { evaluateQuick, quickTimes } from '../pose/quickCheck'
import type { Activity, ActivityStream, Session } from '../storage/types'
import { cadenceCheck, focusProgress, latestVsPrevious, minuteStats, paceGap, rerecordReminder, runCandidates, runSnapshot } from '.'

// ── cek cepat ──
type P = [number, number]
function lm(pts: Partial<Record<number, P>>): Float32Array {
  const f = new Float32Array(33 * 5).fill(Number.NaN)
  for (const [i, p] of Object.entries(pts)) if (p) f.set([p[0], p[1], 0, 0.9, 0.9], Number(i) * 5)
  return f
}
// samping: bahu bertumpuk (lebar 0,01 dari 1000 px vs batang tubuh 0,25 dari 1000 px)
const side = (feet = true) => lm({ 0: [0.5, 0.15], 7: [0.5, 0.15], 11: [0.5, 0.25], 12: [0.505, 0.25], 23: [0.5, 0.5], 24: [0.505, 0.5], ...(feet ? { 27: [0.5, 0.85], 28: [0.52, 0.86] } : {}) })
const wide = () => lm({ 0: [0.5, 0.15], 11: [0.42, 0.25], 12: [0.58, 0.25], 23: [0.46, 0.5], 24: [0.54, 0.5], 27: [0.48, 0.85], 28: [0.52, 0.85] })

describe('cek cepat video', () => {
  it('samping, badan utuh, segmen 4 dtk → siap', () => {
    const r = evaluateQuick({ frames: Array.from({ length: 12 }, () => side()), width: 1000, height: 1000, angle: 'side-right', segmentSec: 4 })
    expect(r.overall).toBe('ready')
    expect(r.items.map((i) => i.key)).toEqual(['pose', 'body', 'size', 'angle', 'segment'])
    expect(r.items.find((i) => i.key === 'size')!.title).toMatch(/71% tinggi frame/)
  })
  it('kaki terpotong di 8 dari 12 frame → masalah, dengan saran', () => {
    const frames = [...Array.from({ length: 8 }, () => side(false)), ...Array.from({ length: 4 }, () => side())]
    const r = evaluateQuick({ frames, width: 1000, height: 1000, angle: 'side-left', segmentSec: 4 })
    expect(r.overall).toBe('bad')
    const b = r.items.find((i) => i.key === 'body')!
    expect(b.title).toBe('Kaki terpotong di bawah')
    expect(b.detail).toMatch(/8 dari 12 frame/)
  })
  it('dipilih samping tapi bahu melebar → sudut tidak cocok; pelari jarang terdeteksi → masalah', () => {
    const r = evaluateQuick({ frames: [...Array.from({ length: 5 }, () => wide()), ...Array.from({ length: 7 }, () => null)], width: 1000, height: 1000, angle: 'side-right', segmentSec: 2 })
    expect(r.items.find((i) => i.key === 'angle')!.status).toBe('bad')
    expect(r.items.find((i) => i.key === 'pose')!.status).toBe('bad')
    expect(r.items.find((i) => i.key === 'segment')!.status).toBe('warn')
  })
  it('depan: bahu melebar → cocok', () => {
    const r = evaluateQuick({ frames: Array.from({ length: 12 }, () => wide()), width: 1000, height: 1000, angle: 'front', segmentSec: 5 })
    expect(r.items.find((i) => i.key === 'angle')!.status).toBe('ok')
  })
  it('waktu sampel tersebar di dalam segmen', () => {
    const t = quickTimes(2, 8)
    expect(t).toHaveLength(12)
    expect(t[0]).toBeCloseTo(2.25)
    expect(t[11]).toBeCloseTo(7.75)
  })
})

// ── sambung ke lari ──
const act = (o: Partial<Activity> = {}): Activity => ({
  id: 'a1', source: 'gpx', dedupeKey: 'k', name: 'Easy run', sport: 'run', sportRaw: 'run', startTime: Date.UTC(2026, 11, 19, 0, 2), date: '2026-12-19',
  distanceKm: 6.2, movingSec: 2700, elapsedSec: 2700, elevationGainM: null, avgHr: 140, maxHr: 160, importedAt: 0, ...o,
})
function stream(): ActivityStream {
  const t: number[] = [], d: number[] = [], hr: number[] = [], cad: number[] = []
  // 2,5 m/dtk = 6:40 /km; HR naik pelan, cadence 164
  for (let i = 0; i <= 2700; i++) { t.push(i); d.push(i * 2.5); hr.push(130 + Math.floor(i / 100)); cad.push(164) }
  return { activityId: 'a1', version: 1, source: 'gpx', fileName: 'x.gpx', startTime: 0, t, d, moving: t.map(() => true), ele: null, hr, cad, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 0 }
}

describe('sambung video ke lari', () => {
  it('lari yang mencakup jam video diurutkan pertama', () => {
    const late = act({ id: 'a2', startTime: Date.UTC(2026, 11, 19, 10), name: 'Sore' })
    const c = runCandidates([late, act(), act({ id: 'x', date: '2026-12-18' })], '2026-12-19', Date.UTC(2026, 11, 19, 0, 21))
    expect(c.map((x) => x.activity.id)).toEqual(['a1', 'a2'])
    expect(c[0]!.covers).toBe(true)
    expect(c[0]!.atSec).toBe(19 * 60)
  })
  it('menit rekaman → pace/HR/cadence dari rekaman ±30 dtk', () => {
    const [c] = runCandidates([act()], '2026-12-19', Date.UTC(2026, 11, 19, 0, 21))
    const s = runSnapshot(c!, stream(), 1)
    expect(s).toMatchObject({ basis: 'minute', atSec: 1140, paceSec: 400, hr: 141, cad: 164 })
  })
  it('jam video tidak diketahui → rata-rata seluruh lari, cadence tidak ditebak', () => {
    const [c] = runCandidates([act()], '2026-12-19', null)
    expect(runSnapshot(c!, stream(), 1)).toMatchObject({ basis: 'average', atSec: null, paceSec: 435, hr: 140, cad: null })
  })
  it('jendela tanpa gerak cukup → null', () => {
    const st = stream()
    st.moving = st.t.map(() => false)
    expect(minuteStats(st, 600)).toBeNull()
  })
  it('selisih pace & cek cadence', () => {
    expect(paceGap({ paceSec: 418 } as never, { paceSec: 425 } as never)).toBe(7)
    expect(paceGap({ paceSec: null } as never, { paceSec: 425 } as never)).toBeNull()
    expect(cadenceCheck(166, 164)!.ok).toBe(true)
    expect(cadenceCheck(150, 164)!.ok).toBe(false)
    expect(cadenceCheck(null, 164)).toBeNull()
  })
})

// ── pembanding pace mirip, rekam ulang & fokus ──
const sess = (id: string, date: string, paceSec: number | null, o: Partial<Session> = {}): Session => ({
  id, date, videoName: 'a.mp4', videoDuration: 10, videoWidth: 1920, videoHeight: 1080, sourceFps: 100, cameraAngle: 'side-right', analysisStatus: 'completed', createdAt: 1, dataVersion: 2,
  qualitySummary: { overall: 'ready', items: [], analysisFps: 100, advice: [] },
  run: paceSec === null ? null : { activityId: 'r', basis: 'minute', atSec: 0, paceSec, hr: null, cad: null, linkedAt: 0 },
  ...o,
})
const cad = (v: number, confidence: Metric['confidence'] = 'high'): Metric => ({ key: 'cadence', category: 'running-metrics', label: 'Cadence', unit: 'spm', value: v, variation: 2, side: null, confidence, samples: 10, reason: null, explanation: '', timestamp: null })

describe('pembanding pace mirip', () => {
  it('sesi dengan pace selisih > 20 dtk/km dilewati', () => {
    const r = latestVsPrevious([
      { session: sess('old', '2026-10-03', 340), metrics: [cad(170)] },
      { session: sess('mid', '2026-11-21', 425), metrics: [cad(158)] },
      { session: sess('new', '2026-12-19', 418), metrics: [cad(166)] },
    ])!
    expect(r.prev!.session.id).toBe('mid')
    expect(r.skippedPace.map((s) => s.session.id)).toEqual([])
    const r2 = latestVsPrevious([
      { session: sess('old', '2026-11-21', 340), metrics: [cad(170)] },
      { session: sess('new', '2026-12-19', 418), metrics: [cad(166)] },
    ])!
    expect(r2.prev).toBeNull()
    expect(r2.skippedPace.map((s) => s.session.id)).toEqual(['old'])
  })
  it('pace tidak diketahui → tetap dibandingkan (seperti dulu)', () => {
    const r = latestVsPrevious([
      { session: sess('old', '2026-11-21', null), metrics: [cad(170)] },
      { session: sess('new', '2026-12-19', 418), metrics: [cad(166)] },
    ])!
    expect(r.prev!.session.id).toBe('old')
  })
})

describe('rekam ulang setelah drill', () => {
  const focus = { session: sess('f', '2026-11-21', 425), metrics: [cad(140)] }
  it('≥ 28 hari setelah sesi berfokus & belum direkam ulang → pengingat', () => {
    const r = rerecordReminder([focus], '2026-12-19')!
    expect(r).toMatchObject({ sessionId: 'f', days: 28, finding: { id: 'cadence-low' } })
    expect(r.drills.length).toBeGreaterThan(0)
  })
  it('belum 28 hari, sudah ditutup, atau sudah ada sesi baru sudut sama → tanpa pengingat', () => {
    expect(rerecordReminder([focus], '2026-12-18')).toBeNull()
    expect(rerecordReminder([focus], '2026-12-30', ['f'])).toBeNull()
    expect(rerecordReminder([focus, { session: sess('n', '2026-12-10', 420), metrics: [cad(141)] }], '2026-12-30')).toBeNull()
  })
  it('tanpa area perbaikan → tanpa pengingat', () => {
    expect(rerecordReminder([{ session: sess('ok', '2026-10-01', 425), metrics: [cad(172)] }], '2026-12-19')).toBeNull()
  })
  it('kemajuan fokus: tidak lagi di luar kisaran / masih / belum bisa dinilai', () => {
    const next = (v: number, c: Metric['confidence'] = 'high') => ({ session: sess('n', '2026-12-19', 418), metrics: [cad(v, c)] })
    expect(focusProgress(focus, next(166))).toMatchObject({ status: 'resolved', finding: { id: 'cadence-low' } })
    expect(focusProgress(focus, next(144))!.status).toBe('still')
    expect(focusProgress(focus, next(166, 'low'))!.status).toBe('unknown')
    expect(focusProgress(focus, { ...next(166), session: sess('n', '2026-12-19', 418, { cameraAngle: 'front' }) })).toBeNull()
  })
})
