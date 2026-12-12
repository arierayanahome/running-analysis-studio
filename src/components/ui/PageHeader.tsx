import type { ReactNode } from 'react'

export function PageHeader({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 pb-4 pt-2">
      <div className="min-w-0">
        {eyebrow && <p className="text-xs font-medium uppercase tracking-[0.14em] text-volt">{eyebrow}</p>}
        <h1 className="mt-0.5 truncate text-2xl font-semibold tracking-tight text-ink">{title}</h1>
      </div>
      {action}
    </header>
  )
}
