import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Metric } from '../biomechanics/types'
import { newId, StudioDB } from '../storage/db'
import type { Session } from '../storage/types'
import { angleGroups, buildSeries, chartableKeys, chronological, latestVsPrevious, comparability, compareMetric, compareSessions, loadSessionsWithMetrics, sortChrono } from '.'

const sess = (o: Partial<Session> = {}): Session => ({
  id: newId(),
  date: '2026-12-01',
  videoName: 'a.mp4',
  videoDuration: 10,
  videoWidth: 1920,
  videoHeight: 1080,
  sourceFps: 100,
  cameraAngle: 'side-right',
  analysisStatus: 'completed',
  createdAt: 1,
  dataVersion: 2,
  qualitySummary: { overall: 'ready', items: [], analysisFps: 100, advice: [] },
  bioSummary: {
    view: 'side',
    direction: 'right',
    effectiveFps: 100,
    uniqueFrames: 900,
    reliableFrames: 880,
    steps: 30,
    strides: 14,
    viewConsistent: true,
    shoulderRatio: 0.2,
    cameraMoving: false,
    notes: [],
  },
  ...o,
})
const met = (key: string, value: number | null, o: Partial<Metric> = {}): Metric => ({
  key,
  category: 'running-metrics',
  label: key,
  unit: 'spm',
  value,
  variation: null,
  side: null,
  confidence: 'high',
  samples: 10,
  reason: null,
  explanation: '',
  timestamp: null,
  ...o,
})

describe('keterbandingan sesi', () => {
  it('sama persis → sebanding', () => {
    expect(comparability(sess(), sess())).toEqual({ level: 'comparable', reasons: [] })
  })
  it('samping vs depan atau sudut tak diketahui → tidak sebanding', () => {
    expect(comparability(sess(), sess({ cameraAngle: 'front' })).level).toBe('not-comparable')
    expect(comparability(sess(), sess({ cameraAngle: 'unknown' })).level).toBe('not-comparable')
  })
  it('sisi kamera, FPS, kamera bergerak, kualitas berbeda → sebagian dengan alasan', () => {
    const b = sess({ cameraAngle: 'side-left', bioSummary: { ...sess().bioSummary!, effectiveFps: 25, cameraMoving: true }, qualitySummary: { overall: 'warning', items: [], analysisFps: 25, advice: [] } })
    const r = comparability(sess(), b)
    expect(r.level).toBe('partial')
    expect(r.reasons.join(' ')).toMatch(/sisi berbeda/)
    expect(r.reasons.join(' ')).toMatch(/FPS berbeda \(100 vs 25\)/)
    expect(r.reasons.join(' ')).toMatch(/bergerak/)
    expect(r.reasons.join(' ')).toMatch(/kualitas video berbeda/)
  })
  it('sesi lama tanpa ringkasan → sebagian', () => {
    const old = sess({ dataVersion: 1, qualitySummary: undefined, bioSummary: undefined, sourceFps: 100 })
    const r = comparability(old, sess())
    expect(r.level).toBe('partial')
    expect(r.reasons.join(' ')).toMatch(/tidak tersedia/)
  })
})

describe('delta metrik', () => {
  it('berubah hanya bila melebihi variasi gabungan & resolusi minimum', () => {
    expect(compareMetric(met('cadence', 170, { variation: 3 }), met('cadence', 180, { variation: 4 })).status).toBe('changed')
    // selisih 4 < hypot(3,4)=5 → tidak berubah
    expect(compareMetric(met('cadence', 170, { variation: 3 }), met('cadence', 174, { variation: 4 })).status).toBe('no-change')
    // tanpa variasi: resolusi minimum spm = 3
    expect(compareMetric(met('cadence', 170), met('cadence', 172)).status).toBe('no-change')
    const r = compareMetric(met('cadence', 170), met('cadence', 176))
    expect(r.status).toBe('changed')
    expect(r.delta).toBe(6)
  })
  it('Low/Insufficient atau nilai tak diketahui → tidak dibandingkan', () => {
    expect(compareMetric(met('x', 1, { confidence: 'low' }), met('x', 30)).status).toBe('not-compared')
    expect(compareMetric(met('x', null), met('x', 30)).status).toBe('not-compared')
    expect(compareMetric(null, met('x', 30)).reason).toMatch(/salah satu sesi/)
  })
  it('sesi tidak sebanding → semua metrik tidak dibandingkan', () => {
    const a = { session: sess(), metrics: [met('cadence', 160)] }
    const b = { session: sess({ cameraAngle: 'front' }), metrics: [met('cadence', 180)] }
    const r = compareSessions(a, b)
    expect(r.comparability.level).toBe('not-comparable')
    expect(r.metrics.every((m) => m.status === 'not-compared')).toBe(true)
  })
  it('urutan kronologis', () => {
    const x = { session: sess({ date: '2026-12-05' }) }
    const y = { session: sess({ date: '2026-12-01' }) }
    expect(chronological(x, y)[0]).toBe(y)
  })
})

describe('deret grafik', () => {
  const list = [
    { session: sess({ date: '2026-12-03', createdAt: 3 }), metrics: [met('cadence', 175)] },
    { session: sess({ date: '2026-12-01', createdAt: 1 }), metrics: [met('cadence', 170, { confidence: 'medium' })] },
    { session: sess({ date: '2026-12-02', createdAt: 2 }), metrics: [met('cadence', 150, { confidence: 'low' })] },
    { session: sess({ date: '2026-12-02', createdAt: 5, cameraAngle: 'front' }), metrics: [met('cadence', 190)] },
  ]
  it('hanya satu kelompok sudut, urut tanggal, Low ditandai tidak dipakai garis', () => {
    const s = buildSeries(list, 'cadence', 'side-right')
    expect(s.map((p) => p.value)).toEqual([170, 150, 175])
    expect(s.map((p) => p.usable)).toEqual([true, false, true])
  })
  it('metrik yang dapat digrafikkan & kelompok sudut', () => {
    expect(chartableKeys(list, 'side-right')).toEqual([{ key: 'cadence', label: 'cadence', unit: 'spm', points: 2 }])
    expect(angleGroups(list)).toEqual([
      { angle: 'side-right', count: 3 },
      { angle: 'front', count: 1 },
    ])
    expect(sortChrono(list)[0]!.session.createdAt).toBe(1)
  })
})

describe('query sesi + metrik', () => {
  let db: StudioDB
  beforeEach(async () => {
    db = new StudioDB(`p-${newId()}`)
    await db.open()
  })
  afterEach(async () => {
    db.close()
    await db.delete()
  })
  it('filter tanggal & sudut, metrik ikut termuat', async () => {
    const a = sess({ date: '2026-11-01' })
    const b = sess({ date: '2026-12-10', cameraAngle: 'rear' })
    const c = sess({ date: '2026-12-12' })
    await db.sessions.bulkAdd([a, b, c])
    await db.analysisResults.add({ id: newId(), sessionId: c.id, category: 'running-metrics', metricName: 'Cadence', value: 172, unit: 'spm', confidence: 'high', timestamp: null, notes: '', key: 'cadence' })
    expect((await loadSessionsWithMetrics(db)).map((x) => x.session.id)).toEqual([c.id, b.id, a.id])
    const r = await loadSessionsWithMetrics(db, { from: '2026-12-01', angle: 'side' })
    expect(r.map((x) => x.session.id)).toEqual([c.id])
    expect(r[0]!.metrics[0]!.value).toBe(172)
    expect((await loadSessionsWithMetrics(db, { angle: 'frontal' })).map((x) => x.session.id)).toEqual([b.id])
  })
})

describe('14X: sesi terakhir vs sebelumnya (sudut sama)', () => {
  const sw = (date: string, angle: Session['cameraAngle'], cad: number, o: Partial<Metric> = {}) => ({ session: sess({ date, cameraAngle: angle }), metrics: [met('cadence', cad, o)] })
  it('pembanding = sesi sebelumnya dengan sisi kamera sama; sesi depan dilewati', () => {
    const a = sw('2026-12-01', 'side-right', 166)
    const b = sw('2026-12-09', 'side-right', 174)
    const c = sw('2026-12-10', 'front', 170)
    const d = sw('2026-12-11', 'side-right', 178)
    const r = latestVsPrevious([a, c, b, d])!
    expect(r.latest).toBe(d)
    expect(r.prev).toBe(b)
    expect(r.result!.metrics[0]).toMatchObject({ status: 'changed', delta: 4 })
  })
  it('tanpa sesi sebelumnya bersudut sama → prev null (tanpa angka karangan)', () => {
    const r = latestVsPrevious([sw('2026-12-01', 'side-right', 166), sw('2026-12-12', 'front', 176)])!
    expect(r.latest.session.cameraAngle).toBe('front')
    expect(r.prev).toBeNull()
    expect(r.result).toBeNull()
  })
  it('sisi lain dipakai bila sisi sama tidak ada; selisih kecil = tidak berubah; Low tidak dibandingkan', () => {
    const r = latestVsPrevious([sw('2026-12-01', 'side-left', 170), sw('2026-12-05', 'side-right', 172)])!
    expect(r.prev!.session.cameraAngle).toBe('side-left')
    expect(r.result!.comparability.level).toBe('partial')
    expect(r.result!.metrics[0]!.status).toBe('no-change')
    const low = latestVsPrevious([sw('2026-12-01', 'side-right', 150, { confidence: 'low' }), sw('2026-12-05', 'side-right', 172)])!
    expect(low.result!.metrics[0]!.status).toBe('not-compared')
  })
  it('tanpa sesi bermetrik → null', () => {
    expect(latestVsPrevious([{ session: sess(), metrics: [] }])).toBeNull()
  })
})
