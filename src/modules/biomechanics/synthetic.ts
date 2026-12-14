/**
 * Generator pelari sintetis (khusus pengujian) dengan parameter yang DIKETAHUI:
 * cadence, ground contact time, condong tubuh, posisi kepala, sudut siku, ayunan lengan.
 * Bukan data palsu untuk pengguna — hanya dipakai unit test untuk memvalidasi rumus.
 */
import { LANDMARK_COUNT, LANDMARK_STRIDE, L } from '../pose/landmarks'
import type { BioFrame } from './types'

export interface RunnerSpec {
  fps: number
  duration?: number
  cadence?: number
  /** detik */
  gct?: number
  dir?: 1 | -1
  width?: number
  height?: number
  trunkLean?: number
  headRel?: number
  armSwing?: number
  visibility?: number
  /** derajat rotasi kamera (roll) untuk uji perspektif */
  roll?: number
  /** skala (jarak kamera) */
  scale?: number
  /** setengah lebar bahu/pinggul horizontal (piksel); besar = kamera diagonal */
  halfWidth?: number
  /** derau posisi landmark (piksel, deterministik) */
  noise?: number
}

const RAD = Math.PI / 180
const THIGH = 200
const SHANK = 200

type P = [number, number]

export function syntheticRunner(spec: RunnerSpec): BioFrame[] {
  const { fps, duration = 4, cadence = 180, gct = 0.25, dir = 1, width = 1920, height = 1080 } = spec
  const { trunkLean = 8, headRel = 10, armSwing = 35, visibility = 0.95, roll = 0, scale = 1, noise = 0, halfWidth = 4 } = spec
  let seed = 12345
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648 - 0.5
  }
  const T = 120 / cadence
  const A = 0.4 * (THIGH + SHANK)
  const hip: P = [960, 480]
  const frames: BioFrame[] = []
  const n = Math.round(duration * fps)

  const footOffset = (t: number): { dx: number; lift: number } => {
    const ph = ((t % T) + T) % T
    if (ph <= gct) return { dx: A - (2 * A * ph) / gct, lift: 0 }
    const u = (ph - gct) / (T - gct)
    return { dx: -A * Math.cos(Math.PI * u), lift: 110 * Math.sin(Math.PI * u) }
  }
  const knee = (h: P, a: P): P => {
    const dx = a[0] - h[0]
    const dy = a[1] - h[1]
    const d = Math.min(Math.hypot(dx, dy), THIGH + SHANK - 1e-3)
    const mid: P = [h[0] + dx / 2, h[1] + dy / 2]
    const hgt = Math.sqrt(Math.max(0, THIGH ** 2 - (d / 2) ** 2))
    // tegak lurus ke arah depan
    let px = -dy / Math.hypot(dx, dy)
    let py = dx / Math.hypot(dx, dy)
    if (px * dir < 0) {
      px = -px
      py = -py
    }
    return [mid[0] + px * hgt, mid[1] + py * hgt]
  }

  for (let i = 0; i < n; i++) {
    const t = i / fps
    const pts = new Map<number, P>()
    const shoulder: P = [hip[0] + 300 * Math.sin(trunkLean * RAD) * dir, hip[1] - 300 * Math.cos(trunkLean * RAD)]
    const headAng = (trunkLean + headRel) * RAD
    const ear: P = [shoulder[0] + 80 * Math.sin(headAng) * dir, shoulder[1] - 80 * Math.cos(headAng)]
    pts.set(L.leftHip, [hip[0] - halfWidth * 0.7, hip[1]]).set(L.rightHip, [hip[0] + halfWidth * 0.7, hip[1]])
    pts.set(L.leftShoulder, [shoulder[0] - halfWidth, shoulder[1]]).set(L.rightShoulder, [shoulder[0] + halfWidth, shoulder[1]])
    pts.set(L.leftEar, ear).set(L.rightEar, ear).set(L.nose, [ear[0] + 25 * dir, ear[1] + 5])
    for (const side of ['left', 'right'] as const) {
      const off = footOffset(t + (side === 'right' ? T / 2 : 0))
      const heel: P = [hip[0] + off.dx * dir, 880 - off.lift]
      const ankle: P = [heel[0] + 8 * dir, heel[1] - 25]
      const toe: P = [heel[0] + 60 * dir, heel[1]]
      const k = knee(hip, ankle)
      const idx = side === 'left'
        ? [L.leftKnee, L.leftAnkle, L.leftHeel, L.leftFootIndex, L.leftElbow, L.leftWrist]
        : [L.rightKnee, L.rightAnkle, L.rightHeel, L.rightFootIndex, L.rightElbow, L.rightWrist]
      pts.set(idx[0]!, k).set(idx[1]!, ankle).set(idx[2]!, heel).set(idx[3]!, toe)
      // lengan berlawanan fase dengan tungkai sisi yang sama; siku 90°
      const th = armSwing * Math.cos((2 * Math.PI * (t + (side === 'right' ? T / 2 : 0))) / T + Math.PI) * RAD
      const s = side === 'left' ? pts.get(L.leftShoulder)! : pts.get(L.rightShoulder)!
      const elbow: P = [s[0] + 120 * Math.sin(th) * dir, s[1] + 120 * Math.cos(th)]
      const wrist: P = [elbow[0] + 110 * Math.cos(th) * dir, elbow[1] - 110 * Math.sin(th)]
      pts.set(idx[4]!, elbow).set(idx[5]!, wrist)
    }
    const data = new Float32Array(LANDMARK_COUNT * LANDMARK_STRIDE).fill(NaN)
    const cx = 960
    const cy = 540
    for (const [j, [x, y]] of pts) {
      // rotasi + skala terhadap pusat gambar, lalu normalisasi
      const rx = cx + scale * ((x - cx) * Math.cos(roll * RAD) - (y - cy) * Math.sin(roll * RAD))
      const ry = cy + scale * ((x - cx) * Math.sin(roll * RAD) + (y - cy) * Math.cos(roll * RAD))
      const o = j * LANDMARK_STRIDE
      data[o] = (rx + noise * 2 * rnd()) / width
      data[o + 1] = (ry + noise * 2 * rnd()) / height
      data[o + 2] = 0
      data[o + 3] = visibility
      data[o + 4] = visibility
    }
    frames.push({ frameIndex: i, timestamp: t, kind: 'pose', landmarks: data, level: visibility >= 0.85 ? 'high' : visibility >= 0.7 ? 'medium' : 'low' })
  }
  return frames
}
