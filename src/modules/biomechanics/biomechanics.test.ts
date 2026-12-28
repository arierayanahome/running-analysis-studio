import { describe, expect, it } from 'vitest'
import { LANDMARK_STRIDE, L } from '../pose/landmarks'
import { analyzeBiomechanics } from './analyze'
import { angleAt, angleFromDown, angleFromUp, flexion, lineTilt } from './geometry'
import { findPeaks, timing } from './gait'
import { cv, symmetryIndex } from './stats'
import { syntheticRunner, type RunnerSpec } from './synthetic'
import type { BioFrame, BioInput, GaitEvent, Metric } from './types'

const input = (frames: BioFrame[], o: Partial<BioInput> = {}): BioInput => ({
  frames,
  cameraAngle: 'side-right',
  frameWidth: 1920,
  frameHeight: 1080,
  cameraMoving: false,
  ...o,
})
const run = (spec: RunnerSpec, o: Partial<BioInput> = {}) =>
  analyzeBiomechanics(input(syntheticRunner(spec), { frameWidth: spec.width ?? 1920, frameHeight: spec.height ?? 1080, ...o }))
const m = (r: { metrics: Metric[] }, key: string) => {
  const x = r.metrics.find((k) => k.key === key)
  if (!x) throw new Error(`metrik ${key} tidak ada`)
  return x
}

describe('geometri sudut', () => {
  it('sudut dalam dengan nilai diketahui', () => {
    expect(angleAt({ x: 0, y: -1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(90)
    expect(angleAt({ x: 0, y: -1 }, { x: 0, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(180)
    expect(flexion({ x: 0, y: -1 }, { x: 0, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(0)
    const a = 30 * (Math.PI / 180)
    expect(flexion({ x: 0, y: -1 }, { x: 0, y: 0 }, { x: Math.sin(a), y: Math.cos(a) })).toBeCloseTo(30)
  })
  it('sudut terhadap vertikal bertanda sesuai arah lari', () => {
    const hip = { x: 100, y: 100 }
    const sh = { x: 100 + Math.tan(10 * (Math.PI / 180)) * 50, y: 50 }
    expect(angleFromUp(hip, sh, 1)).toBeCloseTo(10)
    expect(angleFromUp(hip, sh, -1)).toBeCloseTo(-10)
    expect(angleFromDown({ x: 0, y: 0 }, { x: 1, y: 1 }, 1)).toBeCloseTo(45)
    expect(lineTilt({ x: 0, y: 0 }, { x: 10, y: -10 })).toBeCloseTo(45)
    expect(lineTilt({ x: 10, y: -10 }, { x: 0, y: 0 })).toBeCloseTo(45)
  })
  it('landmark hilang → null, bukan tebakan', () => {
    expect(angleAt(null, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeNull()
    expect(angleAt({ x: NaN, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeNull()
    expect(angleAt({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeNull()
    expect(angleFromUp(null, { x: 0, y: 0 }, 1)).toBeNull()
  })
})

describe('statistik', () => {
  it('indeks simetri & CV', () => {
    expect(symmetryIndex(0.3, 0.3)).toBe(0)
    expect(symmetryIndex(0.33, 0.3)).toBeCloseTo((0.03 / 0.315) * 100)
    expect(symmetryIndex(null, 1)).toBeNull()
    expect(cv([1, 1, 1])).toBe(0)
  })
})

describe('deteksi puncak & timing', () => {
  it('tidak menandai puncak di tepi celah data', () => {
    const s = Array.from({ length: 40 }, (_, i) => ({ t: i / 30, frameIndex: i, v: Math.sin((2 * Math.PI * i) / 20) }))
    const peaks = findPeaks(s, { minProm: 0.5, window: 0.25, minSep: 0.35, maxGap: 0.15, edge: 0.06 })
    expect(peaks.map((p) => p.frameIndex)).toEqual([5, 25])
    const gap = s.filter((p) => p.frameIndex < 4 || p.frameIndex > 6)
    expect(findPeaks(gap, { minProm: 0.5, window: 0.25, minSep: 0.35, maxGap: 0.09, edge: 0.06 }).map((p) => p.frameIndex)).toEqual([25])
  })
  it('langkah tidak wajar dibuang', () => {
    const ev = (side: 'left' | 'right', t: number): GaitEvent => ({ type: 'IC', side, timestamp: t, frameIndex: Math.round(t * 30) })
    const tm = timing([ev('left', 0), ev('right', 0.33), ev('left', 0.66), ev('right', 2.0)])
    expect(tm.steps.map((s) => s.dur.toFixed(2))).toEqual(['0.33', '0.33'])
  })
})

describe('pelari sintetis (side view)', () => {
  it.each([25, 50, 120])('cadence 180 spm terbaca pada %i fps', (fps) => {
    const r = run({ fps, duration: 5 })
    expect(r.direction).toBe(1)
    const c = m(r, 'cadence')
    expect(c.value).not.toBeNull()
    expect(Math.abs(c.value! - 180)).toBeLessThan(3)
    expect(c.confidence).toBe('high')
    expect(r.legSwapsFixed).toBe(0)
    expect(r.events.filter((e) => e.type === 'IC').length).toBeGreaterThanOrEqual(12)
  })

  it('cadence lain (165 spm) & arah lari ke kiri', () => {
    const r = run({ fps: 60, duration: 5, cadence: 165, dir: -1 })
    expect(r.direction).toBe(-1)
    expect(Math.abs(m(r, 'cadence').value! - 165)).toBeLessThan(3)
    expect(m(r, 'trunk-lean').value).toBeCloseTo(8, 0)
  })

  it('GCT & flight time ditahan di bawah 50 fps', () => {
    const r = run({ fps: 25, duration: 5 })
    const g = m(r, 'ground-contact-time')
    expect(g.value).toBeNull()
    expect(g.confidence).toBe('insufficient')
    expect(g.reason).toMatch(/50/)
    expect(m(r, 'flight-time').value).toBeNull()
  })

  it('GCT & flight time pada 50 fps (maks. Medium) dan 120 fps', () => {
    const r50 = run({ fps: 50, duration: 5 })
    const g50 = m(r50, 'ground-contact-time')
    expect(Math.abs(g50.value! - 250)).toBeLessThanOrEqual(20)
    expect(g50.confidence).toBe('medium')
    const r120 = run({ fps: 120, duration: 5 })
    const g = m(r120, 'ground-contact-time')
    const f = m(r120, 'flight-time')
    expect(Math.abs(g.value! - 250)).toBeLessThanOrEqual(10)
    expect(Math.abs(f.value! - (1000 * (60 / 180) - 250))).toBeLessThanOrEqual(10)
    expect(g.confidence).toBe('high')
    expect(m(r120, 'gct-symmetry').value!).toBeLessThan(5)
  })

  it('sudut postur & lengan sesuai nilai yang dibangun', () => {
    const r = run({ fps: 60, duration: 4, trunkLean: 8, headRel: 10, armSwing: 35 })
    expect(m(r, 'trunk-lean').value).toBeCloseTo(8, 0)
    expect(m(r, 'head-position').value).toBeCloseTo(10, 0)
    expect(m(r, 'elbow-angle-left').value).toBeCloseTo(90, 0)
    // rentang p5–p95 dari ±35°
    expect(m(r, 'arm-swing-right').value!).toBeGreaterThan(60)
    expect(m(r, 'arm-swing-right').value!).toBeLessThanOrEqual(70)
    expect(m(r, 'arm-swing-diff').value!).toBeLessThan(2)
  })

  it('0.11.15: titik garis plumb di tiap IC = angka metrik posisi kaki', () => {
    const r = run({ fps: 60, duration: 5 })
    const ics = r.events.filter((e) => e.type === 'IC')
    expect(r.icMarks.length).toBe(ics.length)
    expect(r.icMarks.map((x) => x.timestamp)).toEqual([...r.icMarks.map((x) => x.timestamp)].sort((a, b) => a - b))
    for (const x of r.icMarks) {
      for (const v of [x.pelvis.x, x.pelvis.y, x.heel.x, x.heel.y]) expect(v >= 0 && v <= 1).toBe(true)
      // tumit di depan panggul searah lari (generator: dir = 1, ke kanan)
      expect(x.heel.x).toBeGreaterThan(x.pelvis.x)
    }
    for (const side of ['left', 'right'] as const) {
      const fp = r.icMarks.filter((x) => x.side === side).map((x) => x.footPos).sort((a, b) => a - b)
      const med = fp.length % 2 ? fp[(fp.length - 1) / 2]! : (fp[fp.length / 2 - 1]! + fp[fp.length / 2]!) / 2
      expect(med).toBeCloseTo(m(r, `foot-position-ic-${side}`).value!, 0)
    }
  })

  it('metrik event tubuh bawah konsisten & masuk akal', () => {
    const r = run({ fps: 120, duration: 5 })
    for (const side of ['left', 'right']) {
      // kaki mendarat 40% tungkai di depan panggul (tumit), sesuai generator
      expect(m(r, `foot-position-ic-${side}`).value!).toBeCloseTo(40, -1)
      expect(m(r, `knee-flexion-stance-${side}`).value!).toBeGreaterThanOrEqual(m(r, `knee-flexion-ic-${side}`).value!)
      expect(m(r, `hip-extension-to-${side}`).value!).toBeGreaterThan(0)
      expect(m(r, `foot-angle-ic-${side}`).value).toBeCloseTo(0, 0)
      expect(m(r, `foot-angle-ic-${side}`).confidence).toBe('medium')
    }
    expect(m(r, 'step-time-symmetry').value!).toBeLessThan(3)
    expect(m(r, 'step-time-symmetry').confidence).toBe('medium')
  })

  it('invarian terhadap skala, rotasi kecil kamera tidak mengubah sudut sendi, aspek dihitung di piksel', () => {
    const base = run({ fps: 60, duration: 4 })
    const scaled = run({ fps: 60, duration: 4, scale: 0.6 })
    const portrait = run({ fps: 60, duration: 4, width: 1080, height: 1920 })
    for (const key of ['cadence', 'knee-flexion-stance-left', 'elbow-angle-right', 'trunk-lean']) {
      expect(m(scaled, key).value!).toBeCloseTo(m(base, key).value!, 0)
      expect(m(portrait, key).value!).toBeCloseTo(m(base, key).value!, 0)
    }
    const rolled = run({ fps: 60, duration: 4, roll: 5 })
    // sudut sendi tidak bergantung rotasi; sudut terhadap vertikal bergeser sebesar rotasi (keterbatasan, didokumentasikan)
    expect(m(rolled, 'elbow-angle-left').value!).toBeCloseTo(m(base, 'elbow-angle-left').value!, 0)
    expect(m(rolled, 'trunk-lean').value!).toBeCloseTo(13, 0)
  })

  it('derau landmark ±4 px: cadence tetap, tanpa event palsu', () => {
    const r = run({ fps: 30, duration: 5, noise: 4 })
    expect(Math.abs(m(r, 'cadence').value! - 180)).toBeLessThan(4)
    const ics = r.events.filter((e) => e.type === 'IC').length
    expect(ics).toBeGreaterThanOrEqual(12)
    expect(ics).toBeLessThanOrEqual(16)
    expect(m(r, 'elbow-angle-left').value!).toBeCloseTo(90, -1)
  })

  it('label kaki tertukar sesaat dikoreksi', () => {
    const frames = syntheticRunner({ fps: 60, duration: 5 })
    const swap = (f: BioFrame) => {
      const d = f.landmarks!
      for (const [a, b] of [
        [L.leftHip, L.rightHip],
        [L.leftKnee, L.rightKnee],
        [L.leftAnkle, L.rightAnkle],
        [L.leftHeel, L.rightHeel],
        [L.leftFootIndex, L.rightFootIndex],
      ]) {
        for (let k = 0; k < LANDMARK_STRIDE; k++) {
          const t = d[a! * LANDMARK_STRIDE + k]!
          d[a! * LANDMARK_STRIDE + k] = d[b! * LANDMARK_STRIDE + k]!
          d[b! * LANDMARK_STRIDE + k] = t
        }
      }
    }
    // tukar 3 frame berturut-turut (saat kaki berjauhan)
    for (const i of [70, 71, 72]) swap(frames[i]!)
    const r = analyzeBiomechanics(input(frames))
    expect(r.legSwapsFixed).toBe(3) // tiap frame yang tertukar dikembalikan
    expect(Math.abs(m(r, 'cadence').value! - 180)).toBeLessThan(3)
  })
})

describe('validitas & confidence', () => {
  it('landmark kaki hilang → metrik kaki & gait ditahan, postur tetap ada', () => {
    const frames = syntheticRunner({ fps: 30, duration: 4 })
    for (const f of frames) for (const j of [L.leftAnkle, L.rightAnkle, L.leftHeel, L.rightHeel, L.leftFootIndex, L.rightFootIndex]) f.landmarks![j * LANDMARK_STRIDE + 3] = 0.1
    const r = analyzeBiomechanics(input(frames))
    expect(m(r, 'cadence').value).toBeNull()
    expect(m(r, 'knee-flexion-ic-left').value).toBeNull()
    expect(m(r, 'trunk-lean').value).not.toBeNull()
  })

  it('confidence rendah: visibility 0,6 → Low; frame andal < 50% → semua Insufficient', () => {
    const low = run({ fps: 30, duration: 4, visibility: 0.6 })
    expect(m(low, 'trunk-lean').confidence).toBe('low')
    const frames = syntheticRunner({ fps: 30, duration: 4 }).map((f, i) => (i % 3 === 0 ? f : { ...f, kind: 'no-pose' as const, landmarks: null }))
    const r = analyzeBiomechanics(input(frames))
    expect(r.metrics.every((x) => x.value === null && x.confidence === 'insufficient')).toBe(true)
    expect(r.notes.join(' ')).toMatch(/butuh ≥ 50%/)
  })

  it('klip terlalu pendek (< 2 siklus) → metrik event Insufficient', () => {
    const r = run({ fps: 60, duration: 0.9 })
    expect(m(r, 'cadence').value).toBeNull()
    expect(m(r, 'knee-flexion-ic-left').confidence).toBe('insufficient')
  })

  it('kamera bergerak membatasi postur ke Medium', () => {
    const r = run({ fps: 60, duration: 4 }, { cameraMoving: true })
    expect(m(r, 'trunk-lean').confidence).toBe('medium')
    expect(m(r, 'trunk-lean').reason).toMatch(/Kamera bergerak/)
  })

  it('duplikat tidak dihitung sebagai frame waktu', () => {
    // 30 fps berisi 20% duplikat (pola konversi 25→30): FPS efektif ±25
    const frames = syntheticRunner({ fps: 30, duration: 5 }).map((f, i) =>
      i % 6 === 5 ? { ...f, kind: 'duplicate' as const } : f,
    )
    const r = analyzeBiomechanics(input(frames))
    expect(Math.round(r.effectiveFps!)).toBe(25)
    expect(r.uniqueFrames).toBe(frames.length - frames.filter((f) => f.kind === 'duplicate').length)
    expect(Math.abs(m(r, 'cadence').value! - 180)).toBeLessThan(4)
  })

  it('cek sudut kamera: bahu lebar pada "samping" → sudut sagital maks. Low; cadence tetap', () => {
    const ok = run({ fps: 60, duration: 4 })
    expect(ok.viewConsistent).toBe(true)
    const diag = run({ fps: 60, duration: 4, halfWidth: 90 })
    expect(diag.viewConsistent).toBe(false)
    expect(m(diag, 'knee-flexion-stance-left').confidence).toBe('low')
    expect(m(diag, 'knee-flexion-stance-left').reason).toMatch(/diagonal/)
    expect(m(diag, 'cadence').confidence).toBe('high')
    const wrongFront = run({ fps: 60, duration: 4 }, { cameraAngle: 'front' })
    expect(wrongFront.viewConsistent).toBe(false)
    expect(wrongFront.notes.join(' ')).toMatch(/periksa pilihan sudut kamera/)
  })

  it('sudut kamera tidak diketahui → tidak ada metrik', () => {
    const r = run({ fps: 30 }, { cameraAngle: 'unknown' })
    expect(r.metrics).toHaveLength(0)
    expect(r.notes[0]).toMatch(/Sudut kamera/)
  })

  it('tampak depan: metrik sagital disembunyikan', () => {
    const r = run({ fps: 30, duration: 4 }, { cameraAngle: 'front' })
    expect(r.metrics.find((x) => x.key.startsWith('knee-flexion'))).toBeUndefined()
    expect(r.metrics.find((x) => x.key === 'lateral-lean')).toBeDefined()
    expect(r.metrics.find((x) => x.key === 'ground-contact-time')).toBeUndefined()
  })
})
