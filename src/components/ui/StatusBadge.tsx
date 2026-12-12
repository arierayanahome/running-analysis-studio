import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

export type Tone = 'ok' | 'warn' | 'low' | 'bad' | 'none' | 'volt'

const TONE: Record<Tone, string> = {
  ok: 'text-ok bg-ok/10 ring-ok/30',
  warn: 'text-warn bg-warn/10 ring-warn/30',
  low: 'text-low bg-low/10 ring-low/30',
  bad: 'text-bad bg-bad/10 ring-bad/30',
  none: 'text-none bg-none/10 ring-none/30',
  volt: 'text-volt bg-volt/10 ring-volt/30',
}

const DOT: Record<Tone, string> = {
  ok: 'bg-ok',
  warn: 'bg-warn',
  low: 'bg-low',
  bad: 'bg-bad',
  none: 'bg-none',
  volt: 'bg-volt',
}

export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
        TONE[tone],
      )}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', DOT[tone])} />
      {children}
    </span>
  )
}
