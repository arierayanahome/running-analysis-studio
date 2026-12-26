import type { ConfidenceLevel } from '../../modules/storage/types'
import { StatusBadge, type Tone } from './StatusBadge'

/** Label & warna confidence yang konsisten di seluruh aplikasi (spesifikasi §6). */
export const CONFIDENCE: Record<ConfidenceLevel, { label: string; tone: Tone; meaning: string }> = {
  high: { label: 'High', tone: 'ok', meaning: 'Landmark jelas dan pengukuran cukup stabil' },
  medium: { label: 'Medium', tone: 'warn', meaning: 'Dapat digunakan dengan keterbatasan' },
  low: { label: 'Low', tone: 'low', meaning: 'Landmark atau perspektif kurang mendukung' },
  insufficient: { label: 'Insufficient', tone: 'none', meaning: 'Tidak cukup data untuk menghitung' },
}

/** Label Indonesia untuk data lari (14U). Analisa video tetap memakai label spesifikasi (High/Medium/Low). */
export const CONFIDENCE_ID: Record<ConfidenceLevel, string> = { high: 'Tinggi', medium: 'Sedang', low: 'Rendah', insufficient: 'Kurang data' }

export function ConfidenceBadge({ level, lang }: { level: ConfidenceLevel; lang?: 'id' }) {
  const c = CONFIDENCE[level]
  return (
    <StatusBadge tone={c.tone}>
      <span title={lang === 'id' ? `Keyakinan ${CONFIDENCE_ID[level].toLowerCase()}` : undefined} data-confidence={level}>
        {lang === 'id' ? CONFIDENCE_ID[level] : c.label}
      </span>
    </StatusBadge>
  )
}
