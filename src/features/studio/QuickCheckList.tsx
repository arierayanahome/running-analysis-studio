import { AlertTriangle, Check, X } from 'lucide-react'
import { cn } from '../../lib/cn'
import type { QuickResult, QuickStatus } from '../../modules/pose/quickCheck'

const ICON: Record<QuickStatus, { bg: string; el: React.ReactNode; label: string }> = {
  ok: { bg: 'bg-ok', el: <Check size={12} strokeWidth={3} aria-hidden />, label: 'Baik' },
  warn: { bg: 'bg-warn', el: <AlertTriangle size={11} strokeWidth={3} aria-hidden />, label: 'Catatan' },
  bad: { bg: 'bg-bad', el: <X size={12} strokeWidth={3} aria-hidden />, label: 'Masalah' },
}
const HEAD = {
  ready: 'Siap dianalisa',
  warn: 'Bisa dianalisa, dengan catatan',
  bad: 'Kemungkinan hasilnya berkeyakinan rendah',
} as const

/** Hasil cek cepat. `full` = semua butir; selain itu hanya butir bermasalah (ringkas). */
export function QuickCheckList({ r, full = false }: { r: QuickResult; full?: boolean }) {
  const items = full ? r.items : r.items.filter((i) => i.status !== 'ok')
  return (
    <div className="rounded-xl border border-line bg-surface-2/60 p-3" data-quick-check={r.overall}>
      <p className="text-[11px] uppercase tracking-wider text-ink-3">
        Cek cepat · {r.frames} frame <span className="normal-case tracking-normal text-ink-2">— {HEAD[r.overall]}</span>
      </p>
      {items.length > 0 && (
        <ul className="mt-2 space-y-2">
          {items.map((i) => (
            <li key={i.key} className="flex items-start gap-2" data-quick-item={i.key} data-status={i.status}>
              <span className={cn('mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full text-bg', ICON[i.status].bg)} role="img" aria-label={ICON[i.status].label}>
                {ICON[i.status].el}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink">{i.title}</span>
                <span className="block text-xs text-ink-2">{i.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
