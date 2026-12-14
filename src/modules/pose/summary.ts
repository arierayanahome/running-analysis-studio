/** Ringkasan hasil deteksi pose untuk satu segmen (Quality Check & kartu hasil). */
import type { ConfidenceLevel } from '../storage/types'
import type { PoseFrame } from './analyzer'

export interface PoseSummary {
  /** frame yang benar-benar diproses AI (tanpa duplikat & tak terbaca) */
  analyzed: number
  duplicates: number
  unread: number
  poseDetected: number
  bodyComplete: number
  levels: Record<ConfidenceLevel, number>
  /** persentase (0–100) terhadap `analyzed`; null bila analyzed = 0 */
  poseDetectedPct: number | null
  bodyCompletePct: number | null
  /** High + Medium */
  readablePct: number | null
}

export function summarizePose(frames: readonly PoseFrame[]): PoseSummary {
  const levels: Record<ConfidenceLevel, number> = { high: 0, medium: 0, low: 0, insufficient: 0 }
  let analyzed = 0
  let poseDetected = 0
  let bodyComplete = 0
  let duplicates = 0
  let unread = 0
  for (const f of frames) {
    if (f.kind === 'duplicate') duplicates++
    else if (f.kind === 'unread') unread++
    else {
      analyzed++
      levels[f.level]++
      if (f.kind === 'pose') poseDetected++
      if (f.bodyComplete) bodyComplete++
    }
  }
  const pct = (n: number) => (analyzed > 0 ? (n / analyzed) * 100 : null)
  return {
    analyzed,
    duplicates,
    unread,
    poseDetected,
    bodyComplete,
    levels,
    poseDetectedPct: pct(poseDetected),
    bodyCompletePct: pct(bodyComplete),
    readablePct: pct(levels.high + levels.medium),
  }
}
