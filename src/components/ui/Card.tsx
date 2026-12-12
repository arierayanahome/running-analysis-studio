import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

interface CardProps {
  title?: string
  icon?: ReactNode
  action?: ReactNode
  className?: string
  children: ReactNode
}

export function Card({ title, icon, action, className, children }: CardProps) {
  return (
    <section className={cn('rounded-2xl border border-line bg-surface p-4', className)}>
      {(title || action) && (
        <header className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[13px] font-medium uppercase tracking-wide text-ink-2">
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
