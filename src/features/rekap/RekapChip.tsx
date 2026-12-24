import { CalendarRange } from 'lucide-react'
import { hrefFor } from '../../app/router'

/** Paket B: ajakan membuka rekap tahunan (20 Des – 31 Jan, hilang setelah dibuka). */
export function RekapChip({ year }: { year: string }) {
  return (
    <a href={hrefFor('runs', 'progress', 'rekap')} className="flex items-center gap-2 rounded-2xl border border-volt/40 bg-volt/10 px-3 py-2.5 text-sm font-medium text-ink" data-home-rekap={year}>
      <CalendarRange size={16} className="shrink-0 text-volt" aria-hidden />
      <span className="flex-1">Rekap {year} siap</span>
      <span className="text-volt" aria-hidden>
        →
      </span>
    </a>
  )
}
