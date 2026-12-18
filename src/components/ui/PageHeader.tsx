import type { ReactNode } from 'react'

/** Judul halaman ringkas (10D): header global sudah menampilkan sapaan, jadi judul kecil + label opsional kecil. */
export function PageHeader({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: ReactNode }) {
  return (
    <header className="flex items-center justify-between gap-3 pb-0.5 pt-2.5">
      <div className="flex min-w-0 items-baseline gap-2">
        <h1 className="truncate text-lg font-semibold tracking-tight text-ink">{title}</h1>
        {eyebrow && <p className="truncate text-[11px] text-ink-3" data-page-eyebrow>{eyebrow}</p>}
      </div>
      {action}
    </header>
  )
}
