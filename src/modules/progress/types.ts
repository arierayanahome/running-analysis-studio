import type { Metric } from '../biomechanics/types'
import type { Session } from '../storage/types'

/** Satu sesi beserta metrik tersimpan (bentuk Metric). */
export interface SessionWithMetrics {
  session: Session
  metrics: Metric[]
}

export type Comparability = 'comparable' | 'partial' | 'not-comparable'

export interface ComparabilityResult {
  level: Comparability
  /** Alasan yang ditampilkan ke pengguna (kosong bila sebanding). */
  reasons: string[]
}

export type DeltaStatus = 'changed' | 'no-change' | 'not-compared'

export interface MetricComparison {
  key: string
  label: string
  unit: string
  category: Metric['category']
  a: Metric | null
  b: Metric | null
  /** b − a; null bila tidak dibandingkan. */
  delta: number | null
  /** Ambang perubahan: max(variasi gabungan, resolusi minimum satuan). */
  threshold: number | null
  status: DeltaStatus
  /** Alasan bila tidak dibandingkan. */
  reason: string | null
}

export interface SeriesPoint {
  sessionId: string
  date: string
  createdAt: number
  value: number | null
  confidence: Metric['confidence']
  /** true = High/Medium: boleh disambung garis. */
  usable: boolean
}
