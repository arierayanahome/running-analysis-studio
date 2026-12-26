import { createContext, useContext, type ReactNode } from 'react'
import { cn } from '../../lib/cn'

interface CardProps {
  title?: ReactNode
  icon?: ReactNode
  action?: ReactNode
  className?: string
  children: ReactNode
}

/** 14Y: di dalam baris lipat Setelan, kartu tampil tanpa bingkai & judul (judul sudah ada di baris). */
export const CardBare = createContext(false)

export function Card({ title, icon, action, className, children }: CardProps) {
  const bare = useContext(CardBare)
  if (bare) return <div className={className}>{children}</div>
  return (
    <section className={cn('snap-start rounded-2xl border border-line bg-surface p-3', className)}>
      {(title || action) && (
        <header className="mb-2 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[12px] font-medium uppercase tracking-wide text-ink-2">
            {icon}
            {title}
          </h2>
          {action}
        </header>
      )}
      {children}
    </section>
  )
}
