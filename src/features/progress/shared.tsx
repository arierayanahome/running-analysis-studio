import { cn } from '../../lib/cn'
import { hrefFor } from '../../app/router'
import type { Metric } from '../../modules/biomechanics/types'
import type { Comparability } from '../../modules/progress'
import type { ConfidenceLevel } from '../../modules/storage/types'

export const DOT: Record<ConfidenceLevel, string> = { high: 'bg-ok', medium: 'bg-warn', low: 'bg-low', insufficient: 'bg-none' }

export const COMPARABILITY: Record<Comparability, { label: string; tone: 'ok' | 'warn' | 'bad' }> = {
  comparable: { label: 'Sebanding', tone: 'ok' },
  partial: { label: 'Sebagian sebanding', tone: 'warn' },
  'not-comparable': { label: 'Tidak sebanding', tone: 'bad' },
}

/** Metrik kunci per sudut pandang (kartu riwayat, dashboard). */
export const KEY_METRICS = {
  side: [
    { key: 'cadence', short: 'Cadence' },
    { key: 'trunk-lean', short: 'Condong' },
    { key: 'step-time-symmetry', short: 'Simetri' },
  ],
  frontal: [
    { key: 'cadence', short: 'Cadence' },
    { key: 'lateral-lean', short: 'Condong samping' },
    { key: 'step-time-symmetry', short: 'Simetri' },
  ],
} as const

export const viewOfAngle = (a: string): 'side' | 'frontal' | null =>
  a === 'side-left' || a === 'side-right' ? 'side' : a === 'front' || a === 'rear' ? 'frontal' : null

export function fmtNum(v: number, unit: string): string {
  const d = unit === '%' ? 1 : 0
  return v.toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d })
}
export const fmtWithUnit = (v: number, unit: string) => `${fmtNum(v, unit)}${unit === '°' ? '' : ' '}${unit}`

export function MetricChip({ m, short }: { m: Metric | undefined; short: string }) {
  if (!m) return null
  return (
    <span data-chip={m.key} className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-ink-2">
      <span className={cn('size-1.5 rounded-full', DOT[m.confidence])} aria-hidden />
      {short}{' '}
      <span className="font-medium tabular-nums text-ink">{m.value === null ? '—' : fmtWithUnit(m.value, m.unit)}</span>
    </span>
  )
}

/** Tab tautan Riwayat: Sesi / Progres. */
export function HistoryNav({ active }: { active: 'sessions' | 'progress' }) {
  const item = (key: typeof active, label: string, href: string) => (
    <a
      href={href}
      aria-current={active === key ? 'page' : undefined}
      className={cn('flex h-10 flex-1 items-center justify-center rounded-xl text-sm font-medium', active === key ? 'bg-volt text-volt-ink' : 'text-ink-2')}
    >
      {label}
    </a>
  )
  return (
    <nav data-no-swipe aria-label="Bagian riwayat" className="flex rounded-2xl border border-line bg-surface p-1">
      {item('sessions', 'Sesi', hrefFor('history'))}
      {item('progress', 'Progres', hrefFor('history', 'progress'))}
    </nav>
  )
}
