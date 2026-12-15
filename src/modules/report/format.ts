import type { Metric } from '../biomechanics/types'
import type { AnalysisResult, ConfidenceLevel, Session } from '../storage/types'
import type { ReportFindings } from './types'

/** AnalysisResult tersimpan → Metric (bentuk yang dipakai UI & mesin laporan). */
export function resultToMetric(r: AnalysisResult): Metric {
  return {
    key: r.key ?? r.metricName,
    category: r.category,
    label: r.metricName,
    unit: r.unit,
    value: r.value,
    variation: r.variation ?? null,
    side: r.side ?? null,
    confidence: r.confidence,
    samples: r.samples ?? 0,
    reason: r.reason ?? null,
    explanation: r.notes,
    timestamp: r.timestamp,
  }
}

const LEVEL: Record<ConfidenceLevel, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  insufficient: 'Insufficient',
}
const CAT_ORDER = ['posture', 'lower-body', 'upper-body', 'running-metrics', 'symmetry'] as const
const CAT_TITLE = {
  posture: 'Postur',
  'lower-body': 'Tubuh bawah',
  'upper-body': 'Tubuh atas',
  'running-metrics': 'Gait',
  gait: 'Gait',
  symmetry: 'Simetri',
} as const

export function formatMetricValue(m: Pick<Metric, 'value' | 'unit'>): string {
  if (m.value === null) return 'Tidak diketahui'
  const d = m.unit === '%' ? 1 : 0
  const v = m.value.toLocaleString('id-ID', {
    maximumFractionDigits: d,
    minimumFractionDigits: d,
  })
  return `${v}${m.unit === '°' ? '' : ' '}${m.unit}`
}

/** Ringkasan teks untuk dibagikan (tanpa video, tanpa data pribadi selain yang tampil di laporan). */
export function reportText(session: Session, metrics: readonly Metric[], f: ReportFindings): string {
  const lines: string[] = []
  lines.push(`Laporan Analisis Lari — ${session.date}`)
  lines.push(`Video: ${session.videoName}`)
  lines.push('')
  for (const c of CAT_ORDER) {
    const ms = metrics.filter((m) => m.category === c)
    if (!ms.length) continue
    lines.push(`${CAT_TITLE[c]}:`)
    for (const m of ms) lines.push(`- ${m.label}: ${formatMetricValue(m)} (${LEVEL[m.confidence]})`)
    lines.push('')
  }
  if (!f.sufficient) {
    lines.push('Data tidak memadai untuk temuan dan rekomendasi latihan.')
  } else {
    if (f.strengths.length) {
      lines.push('Kekuatan:')
      f.strengths.forEach((x) => lines.push(`- ${x.title}: ${x.detail}`))
      lines.push('')
    }
    if (f.improvements.length) {
      lines.push('Area perbaikan:')
      f.improvements.forEach((x) => lines.push(`- ${x.title}: ${x.detail}`))
      lines.push('')
    }
    if (f.drills.length) lines.push(`Drill${f.drills[0]!.maintenance ? ' (opsional)' : ''}: ${f.drills.map((d) => d.drill.name).join(', ')}`)
  }
  lines.push('')
  lines.push('Estimasi 2D dari satu kamera, bukan pengukuran laboratorium. Tanpa skor keseluruhan; bukan diagnosis cedera.')
  lines.push('Dibuat dengan Running Analysis Studio – Road To 40 Edition.')
  return lines.join('\n')
}
