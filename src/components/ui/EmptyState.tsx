import type { ReactNode } from 'react'

interface EmptyStateProps {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center px-4 py-6 text-center">
      <div className="mb-3 grid size-12 place-items-center rounded-2xl border border-line bg-surface-2 text-ink-2">
        {icon}
      </div>
      <p className="font-medium text-ink">{title}</p>
      <p className="mt-1 max-w-xs text-sm text-ink-2">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
