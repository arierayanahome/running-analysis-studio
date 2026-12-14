/**
 * Confidence deteksi per frame (spesifikasi §6).
 *
 * Berasal dari skor MediaPipe (visibility/presence) pada titik kunci lari, bukan skor acak.
 * Rekaman lari umumnya dari samping, sehingga sisi tubuh yang jauh wajar tertutup:
 * penilaian memakai SISI YANG PALING TERLIHAT.
 *
 * Ambang awal di bawah ini perlu divalidasi dengan rekaman nyata (lihat docs/ARCHITECTURE.md).
 */
import type { ConfidenceLevel } from '../storage/types'
import { L, LANDMARK_COUNT, point, SIDE_KEYPOINTS } from './landmarks'

export const CONFIDENCE_THRESHOLDS = {
  high: { mean: 0.85, min: 0.65 },
  medium: { mean: 0.7, min: 0.5 },
  low: { mean: 0.5, min: 0 },
  /** Titik dianggap di dalam frame bila koordinatnya dalam batas ini. */
  frameMargin: 0.02,
  /** Ambang presence/visibility agar titik dihitung "terlihat". */
  pointVisible: 0.5,
} as const

export interface FrameConfidence {
  level: ConfidenceLevel
  /** Rata-rata visibility titik kunci sisi terbaik (0–1). */
  score: number
  side: 'left' | 'right' | null
  /** Kepala sampai kaki (sisi terbaik) berada di dalam frame dan terlihat. */
  bodyComplete: boolean
  /** Alasan singkat bila tidak High. */
  reason: string | null
}

const vis = (v: number) => (Number.isFinite(v) ? v : 0)

function inFrame(x: number, y: number): boolean {
  const m = CONFIDENCE_THRESHOLDS.frameMargin
  return x >= -m && x <= 1 + m && y >= -m && y <= 1 + m
}

export function assessFrame(data: Float32Array | null): FrameConfidence {
  if (!data || data.length < LANDMARK_COUNT * 5) {
    return { level: 'insufficient', score: 0, side: null, bodyComplete: false, reason: 'Pose tidak terdeteksi.' }
  }
  const sideStats = (['left', 'right'] as const).map((side) => {
    const vs = SIDE_KEYPOINTS[side].map((i) => vis(point(data, i).visibility))
    return { side, mean: vs.reduce((a, b) => a + b, 0) / vs.length, min: Math.min(...vs) }
  })
  const best = sideStats[0]!.mean >= sideStats[1]!.mean ? sideStats[0]! : sideStats[1]!

  const t = CONFIDENCE_THRESHOLDS
  const head = point(data, L.nose)
  const keyIn = SIDE_KEYPOINTS[best.side].every((i) => {
    const p = point(data, i)
    return inFrame(p.x, p.y) && vis(p.presence) >= t.pointVisible
  })
  const headIn = inFrame(head.x, head.y) && vis(head.presence) >= t.pointVisible
  const bodyComplete = keyIn && headIn

  let level: ConfidenceLevel
  if (best.mean >= t.high.mean && best.min >= t.high.min) level = 'high'
  else if (best.mean >= t.medium.mean && best.min >= t.medium.min) level = 'medium'
  else if (best.mean >= t.low.mean) level = 'low'
  else level = 'insufficient'

  // Tubuh terpotong frame: pengukuran tidak lengkap, turunkan paling tinggi ke Low.
  if (!bodyComplete && (level === 'high' || level === 'medium')) level = 'low'

  const reason =
    level === 'high'
      ? null
      : !bodyComplete
        ? 'Sebagian tubuh di luar frame atau tidak terlihat.'
        : best.min < t.medium.min
          ? 'Sebagian titik kunci samar (blur, tertutup, atau cahaya kurang).'
          : 'Keyakinan titik kunci sedang.'

  return { level, score: best.mean, side: best.side, bodyComplete, reason }
}
