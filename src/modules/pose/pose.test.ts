import { describe, expect, it } from 'vitest'
import { inferenceSize, planFrames, type PoseFrame } from './analyzer'
import { assessFrame } from './confidence'
import { encodeLandmarks, L, LANDMARK_FLOATS, point } from './landmarks'
import { containRect, colorFor, findFrameAt } from './skeleton'
import { OneEuro, smoothSequence } from './smoothing'
import { summarizePose } from './summary'

/** Pose lengkap (berdiri) dengan visibility tertentu; sisi kiri bisa dibuat samar. */
function pose(vis = 0.95, opts: { leftVis?: number; footY?: number } = {}): Float32Array {
  const pts = Array.from({ length: 33 }, (_, i) => ({
    x: 0.5,
    y: 0.1 + (i / 33) * 0.8,
    z: 0,
    visibility: [11, 23, 25, 27, 29, 31].includes(i) && opts.leftVis !== undefined ? opts.leftVis : vis,
    presence: 0.99,
  }))
  if (opts.footY !== undefined) for (const i of [L.rightAnkle, L.rightHeel, L.rightFootIndex, L.leftAnkle, L.leftHeel, L.leftFootIndex]) pts[i]!.y = opts.footY
  return encodeLandmarks(pts)
}

describe('landmark encoding', () => {
  it('33 × 5 float; nilai yang tidak ada = NaN', () => {
    const d = encodeLandmarks([{ x: 0.1, y: 0.2, z: 0.3, visibility: 0.9 }])
    expect(d.length).toBe(LANDMARK_FLOATS)
    expect(point(d, 0)).toMatchObject({ x: expect.closeTo(0.1), visibility: expect.closeTo(0.9) })
    expect(point(d, 0).presence).toBeNaN()
    expect(point(d, 5).x).toBeNaN()
  })
})

describe('confidence per frame', () => {
  it('tanpa pose → Insufficient', () => {
    expect(assessFrame(null)).toMatchObject({ level: 'insufficient', bodyComplete: false })
  })
  it('titik jelas & tubuh lengkap → High', () => {
    expect(assessFrame(pose(0.95))).toMatchObject({ level: 'high', bodyComplete: true })
  })
  it('side view: sisi jauh tertutup tetap High (memakai sisi terbaik)', () => {
    const c = assessFrame(pose(0.95, { leftVis: 0.1 }))
    expect(c.level).toBe('high')
    expect(c.side).toBe('right')
  })
  it('visibility sedang → Medium, rendah → Low/Insufficient', () => {
    expect(assessFrame(pose(0.75)).level).toBe('medium')
    expect(assessFrame(pose(0.55)).level).toBe('low')
    expect(assessFrame(pose(0.3)).level).toBe('insufficient')
  })
  it('kaki keluar frame → tubuh tidak lengkap, maksimal Low', () => {
    const c = assessFrame(pose(0.95, { footY: 1.2 }))
    expect(c.bodyComplete).toBe(false)
    expect(c.level).toBe('low')
    expect(c.reason).toMatch(/luar frame/)
  })
})

describe('perencanaan frame', () => {
  it('setiap frame unik di segmen, dibatasi jumlah frame file', () => {
    expect(planFrames(0, 10.031, 30, 1, 300)).toHaveLength(300)
    expect(planFrames(0, 10.031, 30, 1).at(-1)).toBe(300)
    expect(planFrames(1, 2, 25, 1)).toEqual(Array.from({ length: 25 }, (_, i) => 25 + i))
    expect(planFrames(0, 1, 120, 2)).toHaveLength(60)
  })
  it('ukuran inferensi: sisi panjang 960, rasio tetap, tidak memperbesar', () => {
    expect(inferenceSize(1920, 1080)).toEqual({ width: 960, height: 540 })
    expect(inferenceSize(2160, 3840)).toEqual({ width: 540, height: 960 })
    expect(inferenceSize(640, 360)).toEqual({ width: 640, height: 360 })
  })
})

describe('skeleton overlay', () => {
  it('memilih frame hasil sesuai waktu tampil, null di luar segmen/celah', () => {
    const ts = [1.0, 1.04, 1.08, 1.12]
    expect(findFrameAt(ts, 1.05, 0.04)).toBe(1)
    expect(findFrameAt(ts, 1.0, 0.04)).toBe(0)
    expect(findFrameAt(ts, 0.9, 0.04)).toBeNull()
    expect(findFrameAt(ts, 1.5, 0.04)).toBeNull()
    expect(findFrameAt([], 1, 0.04)).toBeNull()
  })
  it('object-fit contain: letterbox dihitung benar', () => {
    expect(containRect(400, 400, 1920, 1080)).toEqual({ x: 0, y: 87.5, width: 400, height: 225 })
  })
  it('warna mengikuti visibility; titik samar disembunyikan', () => {
    expect(colorFor(0.9)).toBe('#3ddc97')
    expect(colorFor(0.6)).toBe('#f5c044')
    expect(colorFor(0.35)).toBe('#ff9a4d')
    expect(colorFor(0.1)).toBeNull()
    expect(colorFor(Number.NaN)).toBeNull()
  })
})

describe('penghalusan (One Euro)', () => {
  it('meredam getaran tanpa mengubah data mentah', () => {
    const f = new OneEuro({ minCutoff: 1, beta: 0, dCutoff: 1 })
    const out = [0.5, 0.52, 0.48, 0.52, 0.48].map((v, i) => f.filter(v, i / 30))
    const spread = (a: number[]) => Math.max(...a) - Math.min(...a)
    expect(spread(out.slice(1))).toBeLessThan(0.04)
    const raw = pose()
    const copy = raw.slice()
    smoothSequence([{ timestamp: 0, data: raw }, { timestamp: 0.04, data: pose() }])
    expect(raw).toEqual(copy)
  })
  it('frame tanpa pose tetap null', () => {
    expect(smoothSequence([{ timestamp: 0, data: null }])).toEqual([null])
  })
})

describe('ringkasan pose', () => {
  const f = (kind: PoseFrame['kind'], level: PoseFrame['level'], bodyComplete = false): PoseFrame => ({
    frameIndex: 0, timestamp: 0, kind, landmarks: null, level, score: 0, bodyComplete, duplicateOf: null,
  })
  it('duplikat & tak terbaca tidak dihitung sebagai frame dianalisis', () => {
    const s = summarizePose([f('pose', 'high', true), f('pose', 'medium', true), f('no-pose', 'insufficient'), f('duplicate', 'high', true), f('unread', 'insufficient')])
    expect(s).toMatchObject({ analyzed: 3, duplicates: 1, unread: 1, poseDetected: 2 })
    expect(s.readablePct).toBeCloseTo(66.67, 1)
    expect(s.bodyCompletePct).toBeCloseTo(66.67, 1)
  })
  it('tanpa frame → persentase null (bukan 0 karangan)', () => {
    expect(summarizePose([]).readablePct).toBeNull()
  })
})

describe('adaptiveRate', () => {
  it('menyesuaikan kecepatan putar dengan kemampuan AI', async () => {
    const { adaptiveRate } = await import('./analyzer')
    // 100 ms/frame → AI 10 fps; video 30 fps → 0.85·10/30
    expect(adaptiveRate(100, 30, 1)).toBeCloseTo(0.2833, 3)
    // duplikat 1/6 → frame unik lebih sedikit → boleh lebih cepat
    expect(adaptiveRate(100, 30, 1, 5 / 6)).toBeCloseTo(0.34, 2)
    // dibatasi 1× dan minimal 1/16
    expect(adaptiveRate(5, 30, 1)).toBe(1)
    expect(adaptiveRate(2000, 120, 1)).toBe(0.0625)
  })
})
