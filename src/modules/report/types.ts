import type { ConfidenceLevel, MetricCategory } from '../storage/types'

/** Bentuk minimal metrik yang dibutuhkan mesin laporan (Metric biomekanika atau AnalysisResult tersimpan). */
export interface ReportMetric {
  key: string
  category: MetricCategory
  label: string
  unit: string
  value: number | null
  variation: number | null
  side: 'left' | 'right' | null
  confidence: ConfidenceLevel
  samples: number
}

export type FindingKind = 'strength' | 'improvement'

/**
 * relative  = dibanding diri sendiri (kiri vs kanan, konsistensi antar-langkah);
 * reference = di luar / di dalam kisaran umum yang terdokumentasi (lihat docs/REPORT.md).
 */
export type FindingBasis = 'relative' | 'reference'

export type DrillId = 'a-skip' | 'b-skip' | 'high-knees' | 'butt-kicks' | 'wall-running' | 'ankling' | 'marching' | 'strides' | 'cadence-drill'

export interface Finding {
  id: string
  kind: FindingKind
  basis: FindingBasis
  category: MetricCategory
  title: string
  /** Kalimat temuan, dengan angka dan kisaran acuan. */
  detail: string
  metricKeys: string[]
  /** Terendah dari metrik yang dipakai (hanya high/medium). */
  confidence: Extract<ConfidenceLevel, 'high' | 'medium'>
  drills: DrillId[]
}

export interface Drill {
  id: DrillId
  name: string
  tujuan: string
  cara: string[]
  dosis: string
  cues: string[]
  hindari: string[]
}

export interface DrillRecommendation {
  drill: Drill
  /** Judul temuan yang membuat drill ini direkomendasikan. */
  reasons: string[]
  /** true = tidak ada area perbaikan; drill pemeliharaan opsional. */
  maintenance: boolean
}

export interface ReportFindings {
  strengths: Finding[]
  improvements: Finding[]
  drills: DrillRecommendation[]
  /** Jumlah metrik ber-confidence High/Medium yang boleh dipakai untuk temuan. */
  usableMetrics: number
  /** false = data tidak memadai: tanpa temuan & tanpa rekomendasi latihan. */
  sufficient: boolean
}
