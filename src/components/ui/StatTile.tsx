import type { ReactNode } from 'react'

interface StatTileProps {
  label: string
  value: ReactNode
  hint?: ReactNode
}

/** Angka ringkas. Jika data belum ada, `value` harus berupa "—", bukan angka karangan. */
export function StatTile({ label, value, hint }: StatTileProps) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="text-xs text-ink-3">{label}</p>
      <p className="mt-1 truncate text-2xl font-semibold tabular-nums text-ink">{value}</p>
      {hint && <p className="mt-1 truncate text-xs text-ink-2">{hint}</p>}
    </div>
  )
}
