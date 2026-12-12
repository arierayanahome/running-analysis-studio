import type { ConfidenceLevel } from '../../modules/storage/types'
import { StatusBadge, type Tone } from './StatusBadge'

/** Label & warna confidence yang konsisten di seluruh aplikasi (spesifikasi §6). */
export const CONFIDENCE: Record<ConfidenceLevel, { label: string; tone: Tone; meaning: string }> = {
  high: { label: 'High', tone: 'ok', meaning: 'Landmark jelas dan pengukuran cukup stabil' },
  medium: { label: 'Medium', tone: 'warn', meaning: 'Dapat digunakan dengan keterbatasan' },
  low: { label: 'Low', tone: 'low', meaning: 'Landmark atau perspektif kurang mendukung' },
  insufficient: { label: 'Insufficient', tone: 'none', meaning: 'Tidak cukup data untuk menghitung' },
}

export function ConfidenceBadge({ level }: { level: ConfidenceLevel }) {
  const c = CONFIDENCE[level]
  return <StatusBadge tone={c.tone}>{c.label}</StatusBadge>
}
