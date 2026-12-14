import { describe, expect, it } from 'vitest'
import type { Mp4Info } from '../mp4/parseMp4'
import { evaluateQuality, type FrameSamples, type QualityInput } from './evaluate'
import {
  analyzeDuplicates,
  downscale,
  effectiveFps,
  estimateShift,
  laplacianVariance,
  meanAbsDiff,
  meanLuma,
  toGray,
  type GrayFrame,
} from './metrics'

const frame = (w: number, h: number, fn: (x: number, y: number) => number): GrayFrame => {
  const data = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = fn(x, y)
  return { width: w, height: h, data }
}
// Pola bertekstur deterministik
const texture = (x: number, y: number) => (((x * 37) ^ (y * 91)) * 2654435761) % 251

describe('metrics', () => {
  it('toGray & meanLuma', () => {
    const g = toGray(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]), 2, 1)
    expect([...g.data]).toEqual([255, 0])
    expect(meanLuma(g)).toBeCloseTo(127.5)
  })

  it('ketajaman: gambar rata = 0, bertekstur > blur', () => {
    expect(laplacianVariance(frame(20, 20, () => 100))).toBe(0)
    const sharp = frame(40, 40, texture)
    const blur = frame(40, 40, (x, y) => (texture(x, y) + texture(x + 1, y) + texture(x, y + 1) + texture(x + 1, y + 1)) / 4)
    expect(laplacianVariance(sharp)).toBeGreaterThan(laplacianVariance(blur) * 2)
  })

  it('meanAbsDiff', () => {
    expect(meanAbsDiff(frame(4, 4, () => 10), frame(4, 4, () => 13))).toBe(3)
  })

  it('deteksi duplikat periodik 25->30 FPS', () => {
    const diffs = Array.from({ length: 30 }, (_, i) => (i % 6 === 1 ? 0.1 : 5 + (i % 3)))
    const d = analyzeDuplicates(diffs)
    expect(d.reliability).toBe('reliable')
    expect(d.period).toBe(6)
    expect(effectiveFps(30, d.duplicateRatio)).toBe(25)
  })

  it('satu duplikat palsu tidak menggeser FPS efektif', () => {
    const diffs = Array.from({ length: 30 }, (_, i) => (i % 6 === 1 || i === 10 ? 0.1 : 5))
    const d = analyzeDuplicates(diffs)
    expect(d.period).toBe(6)
    expect(effectiveFps(30, d.duplicateRatio)).toBe(25)
  })

  it('pasangan tak terukur (seek gagal pindah frame, NaN) diabaikan', () => {
    const diffs = Array.from({ length: 30 }, (_, i) => (i % 6 === 1 ? 0.1 : [3, 8, 15, 22].includes(i) ? Number.NaN : 5))
    const d = analyzeDuplicates(diffs)
    expect(d.period).toBe(6)
    expect(effectiveFps(30, d.duplicateRatio)).toBe(25)
    expect(analyzeDuplicates(Array.from({ length: 30 }, (_, i) => (i < 20 ? Number.NaN : 5))).reliability).toBe('too-few-frames')
  })

  it('tetap terdeteksi pada video gelap (selisih kecil)', () => {
    const diffs = Array.from({ length: 30 }, (_, i) => (i % 6 === 1 ? 0.02 : 0.8))
    expect(analyzeDuplicates(diffs).period).toBe(6)
  })

  it('tanpa duplikat & adegan diam', () => {
    expect(analyzeDuplicates(Array(30).fill(5)).duplicatePairs).toHaveLength(0)
    expect(analyzeDuplicates(Array(30).fill(0.05)).reliability).toBe('static-scene')
    expect(analyzeDuplicates([1, 2, 3]).reliability).toBe('too-few-frames')
  })

  it('estimateShift menemukan pergeseran yang diketahui', () => {
    const a = frame(48, 32, texture)
    const b = frame(48, 32, (x, y) => texture(x - 3, y + 2))
    expect(estimateShift(a, b, 6)).toMatchObject({ dx: 3, dy: -2 })
    expect(estimateShift(a, a, 6)).toMatchObject({ dx: 0, dy: 0 })
  })

  it('downscale rata-rata blok', () => {
    const d = downscale(frame(4, 2, (x) => (x < 2 ? 0 : 200)), 2)
    expect([d.width, d.height, ...d.data]).toEqual([2, 1, 0, 200])
  })
})

const info = (over: Partial<NonNullable<Mp4Info['video']>> = {}): Mp4Info => ({
  majorBrand: 'isom',
  durationSec: 10,
  creationTime: null,
  moovAtEnd: false,
  video: {
    codecTag: 'avc1',
    codecFamily: 'h264',
    codecString: 'avc1.640028',
    profileLabel: 'High',
    bitDepth: 8,
    codedWidth: 1920,
    codedHeight: 1080,
    rotation: 0,
    displayWidth: 1920,
    displayHeight: 1080,
    durationSec: 10,
    timing: { sampleCount: 250, nominalFps: 25, averageFps: 25, constant: true, minFrameDuration: 0.04, maxFrameDuration: 0.04 },
    keyframeCount: 10,
    averageGop: 25,
    encoderName: null,
    ...over,
  },
})

const goodSamples: FrameSamples = {
  sampleWidth: 320,
  lumaMeans: [110, 120, 115],
  sharpness: [800, 900, 850],
  consecutiveDiffs: Array(30).fill(5),
  cameraShiftPctPerSec: [0, 0.3, 0],
}

const base: QualityInput = { info: info(), displayWidth: 1920, displayHeight: 1080, segmentDuration: 8, cameraAngleChosen: true, samples: goodSamples }
const item = (r: ReturnType<typeof evaluateQuality>, key: string) => r.items.find((i) => i.key === key)

describe('evaluateQuality', () => {
  it('video DJI 1080p 25 FPS dengan tripod -> Ready', () => {
    const r = evaluateQuality(base)
    expect(r.overall).toBe('ready')
    expect(r.analysisFps).toBe(25)
    expect(item(r, 'body')?.status).toBe('pending')
  })

  it('hasil AI pose mengisi item tubuh & landmark dengan data nyata', () => {
    const good = evaluateQuality({ ...base, pose: { analyzed: 200, bodyCompletePct: 95, readablePct: 90 } })
    expect(item(good, 'body')).toMatchObject({ status: 'ok', value: '95% frame' })
    expect(item(good, 'landmarks')?.status).toBe('ok')
    expect(good.overall).toBe('ready')
    const cut = evaluateQuality({ ...base, pose: { analyzed: 200, bodyCompletePct: 30, readablePct: 60 } })
    expect(item(cut, 'body')?.status).toBe('bad')
    expect(item(cut, 'landmarks')?.status).toBe('warn')
    expect(cut.overall).toBe('insufficient')
    expect(cut.advice.join(' ')).toMatch(/seluruh tubuh/)
    // Tidak ada frame dianalisis -> tetap pending, bukan 0% karangan.
    expect(item(evaluateQuality({ ...base, pose: { analyzed: 0, bodyCompletePct: null, readablePct: null } }), 'body')?.status).toBe('pending')
  })

  it('kasus WhatsApp: 1024×576, 30 FPS dengan duplikat, kamera bergerak -> Warning, FPS efektif 25', () => {
    const r = evaluateQuality({
      ...base,
      info: info({ timing: { sampleCount: 300, nominalFps: 30, averageFps: 30, constant: true, minFrameDuration: 1 / 30, maxFrameDuration: 1 / 30 }, keyframeCount: 1, averageGop: 300 }),
      displayWidth: 1024,
      displayHeight: 576,
      samples: { ...goodSamples, consecutiveDiffs: Array.from({ length: 30 }, (_, i) => (i % 6 === 1 ? 0.1 : 5.4)), cameraShiftPctPerSec: [6.5, 6.3, 7] },
    })
    expect(r.overall).toBe('warning')
    expect(r.analysisFps).toBe(25)
    expect(item(r, 'fps')?.value).toContain('efektif ±25')
    expect(item(r, 'resolution')?.status).toBe('warn')
    expect(item(r, 'camera')?.status).toBe('warn')
    expect(item(r, 'codec')?.detail).toMatch(/Hanya 1 keyframe/)
    expect(r.advice.filter((a) => /file asli/.test(a))).toHaveLength(1)
    expect(r.advice.length).toBeGreaterThan(0)
  })

  it('terlalu gelap atau segmen < 1 detik -> Insufficient', () => {
    expect(evaluateQuality({ ...base, samples: { ...goodSamples, lumaMeans: [15, 18, 17] } }).overall).toBe('insufficient')
    expect(evaluateQuality({ ...base, segmentDuration: 0.5 }).overall).toBe('insufficient')
  })

  it('FPS tidak diketahui -> tidak dikarang', () => {
    const r = evaluateQuality({ ...base, info: null })
    expect(r.analysisFps).toBeNull()
    expect(item(r, 'fps')?.value).toBe('Tidak diketahui')
  })

  it('HEVC 10-bit -> peringatan codec', () => {
    const r = evaluateQuality({ ...base, info: info({ codecFamily: 'hevc', codecTag: 'hvc1', bitDepth: 10, profileLabel: 'Main 10' }) })
    expect(item(r, 'codec')?.status).toBe('warn')
  })

  it('sudut kamera belum dipilih -> warning', () => {
    expect(item(evaluateQuality({ ...base, cameraAngleChosen: false }), 'angle')?.status).toBe('warn')
    expect(item(evaluateQuality({ ...base, viewConsistent: true }), 'angle')?.status).toBe('ok')
    expect(item(evaluateQuality({ ...base, viewConsistent: false }), 'angle')?.status).toBe('warn')
    expect(item(evaluateQuality(base), 'angle')?.status).toBe('pending')
  })

  it('tanpa sampel frame: metrik gambar tidak ditampilkan (bukan dikarang)', () => {
    const r = evaluateQuality({ ...base, samples: null })
    expect(item(r, 'lighting')).toBeUndefined()
    expect(item(r, 'sharpness')).toBeUndefined()
  })
})
