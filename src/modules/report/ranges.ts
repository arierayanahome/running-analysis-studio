/**
 * 0.11.15: bar "kisaran umum" di kartu metrik. Ambang = RANGES aturan laporan (rules.ts), jadi kartu & temuan laporan
 * selalu sejalan. Bukan target atau nilai ideal; hanya metrik dengan kisaran di aturan laporan yang punya bar.
 */
import type { Metric } from '../biomechanics/types'
import { RANGES } from './rules'

export interface MetricRange {
  /** rentang bar (satuan metrik) */
  domain: [number, number]
  /** bagian bar yang diwarnai sebagai kisaran umum */
  zone: [number, number]
  /** keterangan di bawah bar */
  text: string
  /** kalimat bila di luar kisaran (di bawah / di atas) */
  below?: string
  above?: string
}

const baseKey = (k: string) => k.replace(/-(left|right)$/, '')

export const METRIC_RANGES: Record<string, MetricRange> = {
  'trunk-lean': {
    domain: [-5, 20],
    zone: [RANGES.trunkLean.min, RANGES.trunkLean.max],
    text: `kisaran umum ${RANGES.trunkLean.min}–${RANGES.trunkLean.max}° ke depan`,
    below: 'Di bawah kisaran umum: batang tubuh cenderung tegak/ke belakang.',
    above: 'Di atas kisaran umum: condong ke depan cukup besar.',
  },
  'foot-position-ic': {
    domain: [-20, 60],
    zone: [-20, RANGES.footPositionIc],
    text: `kisaran umum ≤ ${RANGES.footPositionIc}% tungkai`,
    above: 'Di luar kisaran umum: tumit mendarat jauh di depan pinggul.',
  },
  'tibia-angle-ic': {
    domain: [-15, 25],
    zone: [-15, RANGES.tibiaAngleIc],
    text: `kisaran umum ≤ ${RANGES.tibiaAngleIc}°`,
    above: 'Di luar kisaran umum: pergelangan kaki jauh di depan lutut saat mendarat.',
  },
  'arm-crossover': {
    domain: [-10, 40],
    zone: [-10, RANGES.armCrossover],
    text: `kisaran umum ≤ ${RANGES.armCrossover}% lebar bahu`,
    above: 'Di luar kisaran umum: tangan melewati garis tengah tubuh.',
  },
  'pelvic-drop': {
    domain: [0, 15],
    zone: [0, RANGES.pelvicDrop],
    text: `kisaran umum ≤ ${RANGES.pelvicDrop}°`,
    above: 'Di luar kisaran umum: panggul turun cukup besar.',
  },
  cadence: {
    domain: [130, 220],
    zone: [RANGES.cadenceCommon.min, RANGES.cadenceCommon.max],
    text: `kisaran umum ${RANGES.cadenceCommon.min}–${RANGES.cadenceCommon.max} spm`,
  },
}

export const rangeFor = (key: string): MetricRange | null => METRIC_RANGES[baseKey(key)] ?? null

export type RangeState = 'in' | 'out' | 'neutral' | 'low'

export interface RangeVerdict {
  state: RangeState
  text: string
}

/** Posisi satu nilai terhadap kisaran umum. Keyakinan Rendah/Tidak cukup → tidak dinilai. */
export function rangeVerdict(m: Metric): RangeVerdict | null {
  const r = rangeFor(m.key)
  if (!r || m.value === null) return null
  if (m.confidence !== 'high' && m.confidence !== 'medium') return { state: 'low', text: 'Keyakinan rendah — tidak dinilai.' }
  const v = m.value
  if (baseKey(m.key) === 'cadence') {
    // aturan laporan: hanya jauh di bawah (< 150) yang dicatat; cadence tinggi tidak pernah dinilai buruk
    if (v < RANGES.cadenceFarBelow) return { state: 'out', text: 'Jauh di bawah kisaran umum. Sangat bergantung pada kecepatan & tinggi badan.' }
    if (v < r.zone[0]) return { state: 'neutral', text: 'Sedikit di bawah kisaran umum. Bandingkan dengan sesimu sendiri.' }
    if (v > r.zone[1]) return { state: 'neutral', text: 'Di atas kisaran umum — tidak dinilai. Sangat bergantung pada kecepatan.' }
    return { state: 'in', text: 'Dalam kisaran umum. Sangat bergantung pada kecepatan & tinggi badan.' }
  }
  if (v < r.zone[0]) return { state: 'out', text: r.below ?? 'Di luar kisaran umum.' }
  if (v > r.zone[1]) return { state: 'out', text: r.above ?? 'Di luar kisaran umum.' }
  return { state: 'in', text: 'Dalam kisaran umum.' }
}

/** Posisi nilai di bar, 0–100 (dibatasi ke ujung bar). */
export const barPct = (r: MetricRange, v: number) => Math.min(100, Math.max(0, ((v - r.domain[0]) / (r.domain[1] - r.domain[0])) * 100))
