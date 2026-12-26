import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'

/** Kartu terlipat (14V/14W) — judul + ringkasan 1 baris di kanan; isi dibuka bila perlu. */
export function FoldCard({ title, icon, hint, children, open, ...rest }: { title: ReactNode; icon?: ReactNode; hint?: ReactNode; children: ReactNode; open?: boolean; [k: `data-${string}`]: string | boolean | undefined }) {
  return (
    <details className="group snap-start rounded-2xl border border-line bg-surface px-3 py-2.5" open={open} {...rest}>
      <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <span className="flex shrink-0 items-center gap-2 text-[12px] font-medium uppercase tracking-wide text-ink-2">
          {icon}
          {title}
        </span>
        <span className="ml-auto min-w-0 truncate text-xs text-ink-3">{hint}</span>
        <ChevronRight size={15} className="shrink-0 text-ink-3 transition-transform group-open:rotate-90" aria-hidden />
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  )
}
