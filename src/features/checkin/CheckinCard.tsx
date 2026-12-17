import { painLabel } from '../../modules/checkin'
import type { Checkin } from '../../modules/storage/types'

const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 2 })

/** Ringkasan satu check-in: tidur, lelah, pegal, nyeri. "—" untuk yang tidak diisi. */
export function CheckinSummary({ c }: { c: Checkin }) {
  const cell = (label: string, v: string) => (
    <div className="rounded-lg bg-surface-2 px-2 py-1.5 text-center">
      <p className="text-[10px] text-ink-3">{label}</p>
      <p className="text-sm font-medium tabular-nums text-ink">{v}</p>
    </div>
  )
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-1.5">
        {cell('Tidur', c.sleepHours === null ? '—' : `${fmt(c.sleepHours)} j`)}
        {cell('Kualitas', c.sleepQuality === null ? '—' : `${c.sleepQuality}/5`)}
        {cell('Lelah', c.fatigue === null ? '—' : `${c.fatigue}/5`)}
        {cell('Pegal', c.soreness === null ? '—' : `${c.soreness}/5`)}
      </div>
      {c.pain.length > 0 && (
        <p className="text-xs text-ink-2" data-checkin-pain-summary>
          Nyeri: {c.pain.map((p) => `${painLabel(p).toLowerCase()} ${p.score}/10`).join(' · ')}
        </p>
      )}
      {c.notes && <p className="text-xs text-ink-3">“{c.notes}”</p>}
    </div>
  )
}
