import { StatusBadge, type Tone } from './StatusBadge'

/** Status Video Quality Check (spesifikasi §5 Module 2). Dipakai mulai Phase 2. */
export type QualityStatus = 'ready' | 'warning' | 'insufficient'

export const QUALITY: Record<QualityStatus, { label: string; tone: Tone }> = {
  ready: { label: 'Ready', tone: 'ok' },
  warning: { label: 'Warning', tone: 'warn' },
  insufficient: { label: 'Insufficient Quality', tone: 'bad' },
}

export function QualityBadge({ status }: { status: QualityStatus }) {
  const q = QUALITY[status]
  return <StatusBadge tone={q.tone}>{q.label}</StatusBadge>
}
