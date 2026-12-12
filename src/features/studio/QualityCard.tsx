import { AlertTriangle, CheckCircle2, CircleDashed, ClipboardCheck, Loader2, RefreshCw, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card } from '../../components/ui/Card'
import { QualityBadge } from '../../components/ui/QualityBadge'
import type { CheckStatus, QualityReport } from '../../modules/video/quality/evaluate'
import { studio, type StudioState } from './studioStore'

const ICON: Record<CheckStatus, ReactNode> = {
  ok: <CheckCircle2 size={18} className="text-ok" aria-label="Baik" />,
  warn: <AlertTriangle size={18} className="text-warn" aria-label="Peringatan" />,
  bad: <XCircle size={18} className="text-bad" aria-label="Tidak memadai" />,
  pending: <CircleDashed size={18} className="text-none" aria-label="Belum diperiksa" />,
}

export function QualityCard({ s, report }: { s: StudioState; report: QualityReport | null }) {
  const q = s.quality
  const stale =
    q.status === 'done' &&
    s.segment &&
    q.sampledSegment &&
    (Math.abs(q.sampledSegment.start - s.segment.start) > 0.01 || Math.abs(q.sampledSegment.end - s.segment.end) > 0.01)

  return (
    <Card
      title="Video Quality Check"
      icon={<ClipboardCheck size={14} aria-hidden />}
      action={report && q.status !== 'running' ? <QualityBadge status={report.overall} /> : undefined}
    >
      {q.status === 'running' && (
        <div className="space-y-2" aria-live="polite">
          <p className="flex items-center gap-2 text-sm text-ink-2">
            <Loader2 size={16} className="animate-spin" aria-hidden /> Memeriksa frame sampel… {Math.round(q.progress * 100)}%
          </p>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full bg-volt transition-[width]" style={{ width: `${q.progress * 100}%` }} />
          </div>
          <button type="button" onClick={() => studio.cancelQuality()} className="text-xs font-medium text-ink-2 underline">
            Batalkan
          </button>
        </div>
      )}
      {q.status === 'error' && <p className="text-sm text-bad">Pemeriksaan gagal: {q.error}</p>}

      {report && q.status !== 'running' && (
        <>
          <ul className="space-y-3">
            {report.items.map((i) => (
              <li key={i.key} className="flex gap-2.5">
                <span className="mt-0.5 shrink-0">{ICON[i.status]}</span>
                <div className="min-w-0 flex-1 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                    <span className="text-ink">
                      {i.label}
                      {i.indicative && <span className="ml-1.5 text-[10px] uppercase tracking-wide text-ink-3">indikatif</span>}
                    </span>
                    <span className="tabular-nums text-ink-2">{i.value}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-ink-2">{i.detail}</p>
                </div>
              </li>
            ))}
          </ul>
          {report.advice.length > 0 && (
            <div className="mt-4 rounded-xl bg-surface-2 p-3">
              <p className="mb-1.5 text-xs font-medium text-ink">Saran perekaman berikutnya</p>
              <ul className="list-disc space-y-1 pl-4 text-xs text-ink-2">
                {report.advice.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {(stale || q.status === 'error' || q.status === 'idle') && s.segment && (
        <button
          type="button"
          onClick={() => void studio.runQuality()}
          className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface-2 text-sm font-medium text-ink"
        >
          <RefreshCw size={16} aria-hidden /> {stale ? 'Periksa ulang untuk segmen ini' : 'Periksa kualitas'}
        </button>
      )}
    </Card>
  )
}
