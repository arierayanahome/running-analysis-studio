import { CheckCircle2, CircleDashed, CircleSlash, Loader2, WifiOff, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ReadinessReport, ReadinessState } from '../modules/pwa/readiness'
import { Card } from './ui/Card'
import { StatusBadge } from './ui/StatusBadge'

const STATE_ICON: Record<ReadinessState, ReactNode> = {
  ready: <CheckCircle2 size={18} className="text-ok" aria-label="Siap" />,
  missing: <XCircle size={18} className="text-bad" aria-label="Belum tersedia" />,
  'not-installed': <CircleDashed size={18} className="text-none" aria-label="Belum terpasang" />,
  unsupported: <CircleSlash size={18} className="text-bad" aria-label="Tidak didukung" />,
  checking: <Loader2 size={18} className="animate-spin text-ink-3" aria-label="Memeriksa" />,
}

export function OfflineReadinessCard({
  report,
  compact = false,
  action,
}: {
  report: ReadinessReport | null
  compact?: boolean
  action?: ReactNode
}) {
  const badge = !report ? (
    <StatusBadge tone="none">Memeriksa…</StatusBadge>
  ) : report.offlineAnalysisReady ? (
    <StatusBadge tone="ok">Siap analisis offline</StatusBadge>
  ) : report.appShellOfflineReady ? (
    <StatusBadge tone="warn">Aplikasi offline · AI belum</StatusBadge>
  ) : (
    <StatusBadge tone="bad">Belum siap offline</StatusBadge>
  )

  return (
    <Card title="Kesiapan offline" icon={<WifiOff size={14} aria-hidden />} action={action}>
      <div className="mb-3">{badge}</div>
      <ul className="space-y-2.5">
        {(report?.items ?? []).map((item) => (
          <li key={item.key} className="flex gap-2.5">
            <span className="mt-0.5 shrink-0">{STATE_ICON[item.state]}</span>
            <div className="min-w-0 text-sm">
              <p className="text-ink">{item.label}</p>
              {!compact && <p className="text-xs text-ink-2">{item.detail}</p>}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}
