import type { CameraAngle, ConfidenceLevel, MetricCategory } from '../storage/types'

export type Side = 'left' | 'right'
export type ViewKind = 'side' | 'frontal' | 'unknown'

/** Frame masukan (subset PoseFrame) — landmark 33×5 ternormalisasi. */
export interface BioFrame {
  frameIndex: number
  timestamp: number
  kind: 'pose' | 'no-pose' | 'duplicate' | 'unread'
  landmarks: Float32Array | null
  level: ConfidenceLevel
}

export interface BioInput {
  frames: readonly BioFrame[]
  cameraAngle: CameraAngle
  /** ukuran frame (piksel) untuk konversi koordinat ternormalisasi */
  frameWidth: number
  frameHeight: number
  /** kamera bergerak (dari Quality Check) → postur dibatasi Medium */
  cameraMoving: boolean
}

export type GaitEventType = 'IC' | 'MS' | 'TO'

/** IC = initial contact, MS = midstance (kaki tepat di bawah panggul), TO = toe-off. */
export interface GaitEvent {
  type: GaitEventType
  side: Side
  timestamp: number
  frameIndex: number
}

export interface Metric {
  key: string
  category: MetricCategory
  label: string
  unit: string
  /** null = tidak ditampilkan sebagai angka (data tidak memadai). */
  value: number | null
  /** variasi antar-sampel (SD) dalam satuan yang sama; null bila tidak relevan. */
  variation: number | null
  side: Side | null
  confidence: ConfidenceLevel
  samples: number
  /** alasan bila nilai ditahan atau confidence diturunkan */
  reason: string | null
  explanation: string
  /** detik pada video untuk sampel yang paling mewakili (untuk lompat ke frame) */
  timestamp: number | null
}

export interface BiomechanicsResult {
  view: ViewKind
  /** arah lari di gambar: +1 ke kanan, −1 ke kiri; null = tidak diketahui (frontal/tak terbaca) */
  direction: 1 | -1 | null
  effectiveFps: number | null
  uniqueFrames: number
  reliableFrames: number
  legSwapsFixed: number
  /** median lebar bahu horizontal ÷ panjang batang tubuh (cek sudut kamera) */
  shoulderRatio: number | null
  /** false = landmark tidak cocok dengan sudut kamera yang dipilih */
  viewConsistent: boolean | null
  events: GaitEvent[]
  strides: number
  steps: number
  metrics: Metric[]
  notes: string[]
}
