/**
 * Persiapan frame untuk biomekanika:
 * - hanya frame unik (duplikat dikeluarkan dari perhitungan waktu) yang landmark-nya andal;
 * - koordinat dikonversi ke piksel;
 * - titik dengan visibility/presence < VIS_MIN dianggap tidak ada (null);
 * - koreksi tertukarnya label kaki kiri/kanan antar-frame (umum pada side view).
 */
import { L, LANDMARK_COUNT, LANDMARK_STRIDE } from '../pose/landmarks'
import type { Vec } from './geometry'
import { dist, midpoint } from './geometry'
import { median } from './stats'
import type { BioFrame, BioInput } from './types'

export const VIS_MIN = 0.5

export interface PFrame {
  frameIndex: number
  timestamp: number
  pts: (Vec | null)[]
  vis: number[]
}

const LEG_PAIRS: [number, number][] = [
  [L.leftHip, L.rightHip],
  [L.leftKnee, L.rightKnee],
  [L.leftAnkle, L.rightAnkle],
  [L.leftHeel, L.rightHeel],
  [L.leftFootIndex, L.rightFootIndex],
]

export function toPFrame(f: BioFrame, w: number, h: number): PFrame | null {
  const d = f.landmarks
  if (!d || d.length < LANDMARK_COUNT * LANDMARK_STRIDE) return null
  const pts: (Vec | null)[] = []
  const vis: number[] = []
  for (let i = 0; i < LANDMARK_COUNT; i++) {
    const o = i * LANDMARK_STRIDE
    const v = Math.min(d[o + 3]!, d[o + 4]!)
    const conf = Number.isFinite(v) ? v : 0
    vis.push(conf)
    pts.push(conf >= VIS_MIN && Number.isFinite(d[o]!) && Number.isFinite(d[o + 1]!) ? { x: d[o]! * w, y: d[o + 1]! * h } : null)
  }
  return { frameIndex: f.frameIndex, timestamp: f.timestamp, pts, vis }
}

/** Frame unik (bukan duplikat) yang diproses; dipakai untuk FPS efektif & cakupan. */
export const uniqueFrames = (frames: readonly BioFrame[]) => frames.filter((f) => f.kind !== 'duplicate')

/**
 * FPS efektif = (jumlah frame unik − 1) ÷ rentang waktunya. Frame duplikat (konversi FPS)
 * tidak menambah informasi waktu, jadi klip 25 fps yang dikemas 30 fps terbaca ±25.
 */
export function effectiveFps(frames: readonly BioFrame[]): number | null {
  const u = uniqueFrames(frames)
  if (u.length < 2) return null
  const span = u[u.length - 1]!.timestamp - u[0]!.timestamp
  return span > 0 ? (u.length - 1) / span : null
}

/** Panjang tungkai (pinggul→lutut→pergelangan kaki), median kedua sisi, piksel. */
export function legLength(frames: readonly PFrame[]): number | null {
  const xs: number[] = []
  for (const f of frames) {
    for (const [hip, knee, ankle] of [
      [L.leftHip, L.leftKnee, L.leftAnkle],
      [L.rightHip, L.rightKnee, L.rightAnkle],
    ] as const) {
      const a = f.pts[hip]
      const b = f.pts[knee]
      const c = f.pts[ankle]
      if (a && b && c) xs.push(dist(a, b) + dist(b, c))
    }
  }
  return median(xs)
}

function swapLegs(f: PFrame) {
  for (const [a, b] of LEG_PAIRS) {
    ;[f.pts[a], f.pts[b]] = [f.pts[b]!, f.pts[a]!]
    ;[f.vis[a], f.vis[b]] = [f.vis[b]!, f.vis[a]!]
  }
}

/**
 * Koreksi label kaki tertukar. Posisi lutut & pergelangan kaki diprediksi dari dua frame
 * sebelumnya (kecepatan konstan); bila pasangan silang jauh lebih cocok (< 50% biaya
 * pasangan langsung), label kaki pada frame ini ditukar. Mengembalikan jumlah koreksi.
 * Catatan: identitas kiri/kanan tetap mengikuti label model pada awal klip.
 */
export function fixLegSwaps(frames: PFrame[], maxGapSec: number): number {
  const J: [number, number][] = [
    [L.leftKnee, L.rightKnee],
    [L.leftAnkle, L.rightAnkle],
  ]
  let fixes = 0
  for (let i = 1; i < frames.length; i++) {
    const cur = frames[i]!
    const p1 = frames[i - 1]!
    if (cur.timestamp - p1.timestamp > maxGapSec) continue
    const p0 = i >= 2 && p1.timestamp - frames[i - 2]!.timestamp <= maxGapSec ? frames[i - 2]! : null
    const pred = (j: number): Vec | null => {
      const b = p1.pts[j]
      if (!b) return null
      const a = p0?.pts[j]
      if (!a || !p0) return b
      const k = (cur.timestamp - p1.timestamp) / Math.max(1e-6, p1.timestamp - p0.timestamp)
      return { x: b.x + (b.x - a.x) * k, y: b.y + (b.y - a.y) * k }
    }
    let direct = 0
    let crossed = 0
    let n = 0
    for (const [l, r] of J) {
      const pl = pred(l)
      const pr = pred(r)
      const cl = cur.pts[l]
      const cr = cur.pts[r]
      if (!pl || !pr || !cl || !cr) continue
      direct += dist(pl, cl) + dist(pr, cr)
      crossed += dist(pl, cr) + dist(pr, cl)
      n++
    }
    if (n === 2 && crossed < 0.5 * direct) {
      swapLegs(cur)
      fixes++
    }
  }
  return fixes
}

/** Arah lari (side view): mayoritas arah tumit→ujung kaki; cadangan: hidung vs telinga. */
export function runDirection(frames: readonly PFrame[]): 1 | -1 | null {
  let pos = 0
  let neg = 0
  for (const f of frames) {
    for (const [heel, toe] of [
      [L.leftHeel, L.leftFootIndex],
      [L.rightHeel, L.rightFootIndex],
    ] as const) {
      const h = f.pts[heel]
      const t = f.pts[toe]
      if (!h || !t) continue
      if (t.x > h.x) pos++
      else if (t.x < h.x) neg++
    }
  }
  const total = pos + neg
  if (total >= 6 && Math.abs(pos - neg) / total >= 0.4) return pos > neg ? 1 : -1
  // cadangan: wajah menghadap arah lari
  pos = neg = 0
  for (const f of frames) {
    const ear = midpoint(f.pts[L.leftEar]!, f.pts[L.rightEar]!)
    const nose = f.pts[L.nose]
    if (!ear || !nose) continue
    if (nose.x > ear.x) pos++
    else if (nose.x < ear.x) neg++
  }
  const t2 = pos + neg
  if (t2 >= 6 && Math.abs(pos - neg) / t2 >= 0.5) return pos > neg ? 1 : -1
  return null
}

export function prepare(input: BioInput) {
  const unique = uniqueFrames(input.frames)
  const pframes: PFrame[] = []
  for (const f of unique) {
    if (f.kind !== 'pose' || f.level === 'insufficient') continue
    const p = toPFrame(f, input.frameWidth, input.frameHeight)
    if (p) pframes.push(p)
  }
  pframes.sort((a, b) => a.timestamp - b.timestamp)
  return { unique, pframes }
}
