/**
 * Aturan confidence metrik (§6). Level berasal dari kualitas deteksi & validitas
 * pengukuran — tidak pernah acak:
 * 1. Sampel < minimum → Insufficient.
 * 2. Dasar dari rata-rata visibility titik yang dipakai: ≥ 0,85 High, ≥ 0,7 Medium, selain itu Low.
 * 3. Metrik berbasis event: < 2 siklus → Insufficient; 2 siklus → maks. Medium.
 * 4. Variasi antar-sampel di atas batas → turun satu level (minimal Low).
 * 5. Batas tambahan (cap) dari konteks: kamera bergerak, proksi event, resolusi waktu, dst.
 */
import type { ConfidenceLevel } from '../storage/types'

const ORDER: ConfidenceLevel[] = ['insufficient', 'low', 'medium', 'high']
export const rank = (l: ConfidenceLevel) => ORDER.indexOf(l)
export const minLevel = (a: ConfidenceLevel, b: ConfidenceLevel) => (rank(a) <= rank(b) ? a : b)

export const VIS_LEVEL = { high: 0.85, medium: 0.7 } as const

export interface Cap {
  level: ConfidenceLevel
  reason: string
}

export interface RateInput {
  samples: number
  minSamples: number
  meanVis: number | null
  /** jumlah siklus/event yang mendasari metrik (null = bukan metrik event) */
  cycles?: number | null
  variation?: number | null
  variationLimit?: number
  caps?: Cap[]
}

export interface Rating {
  level: ConfidenceLevel
  reasons: string[]
}

export function rate(r: RateInput): Rating {
  const reasons: string[] = []
  if (r.samples < r.minSamples || r.meanVis === null) {
    return { level: 'insufficient', reasons: [`Sampel valid hanya ${r.samples} (butuh ≥ ${r.minSamples}).`] }
  }
  if (r.cycles != null && r.cycles < 2) {
    return { level: 'insufficient', reasons: [`Siklus langkah terbaca hanya ${r.cycles} (butuh ≥ 2).`] }
  }
  let level: ConfidenceLevel = r.meanVis >= VIS_LEVEL.high ? 'high' : r.meanVis >= VIS_LEVEL.medium ? 'medium' : 'low'
  if (level !== 'high') reasons.push(`Keterlihatan landmark rata-rata ${Math.round(r.meanVis * 100)}%.`)
  if (r.cycles === 2 && rank(level) > rank('medium')) {
    level = 'medium'
    reasons.push('Hanya 2 siklus langkah — tambah durasi rekaman untuk hasil lebih stabil.')
  }
  if (r.variation != null && r.variationLimit != null && r.variation > r.variationLimit && rank(level) > rank('low')) {
    level = ORDER[rank(level) - 1]!
    reasons.push('Variasi antar-sampel tinggi.')
  }
  for (const c of r.caps ?? []) {
    if (rank(c.level) < rank(level)) {
      level = c.level
      reasons.push(c.reason)
    }
  }
  return { level, reasons }
}
