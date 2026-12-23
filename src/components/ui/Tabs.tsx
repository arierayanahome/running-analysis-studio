import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

export interface TabItem<K extends string> {
  key: K
  label: string
  icon?: ReactNode
  /** penanda kecil (mis. jumlah peringatan) */
  badge?: ReactNode
}

/** Tab tersegmentasi (ketuk, bukan geser — geser dipakai navigasi utama). */
/** `dense`: banyak tab (≥ 5) — ikon disembunyikan di layar HP agar label tidak berdempetan. */
export function Tabs<K extends string>({ items, value, onChange, label, dense = false }: { items: TabItem<K>[]; value: K; onChange: (k: K) => void; label: string; dense?: boolean }) {
  return (
    <div data-no-swipe role="tablist" aria-label={label} className="flex rounded-2xl border border-line bg-surface p-1">
      {items.map((t) => {
        const on = t.key === value
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`tab-${t.key}`}
            aria-selected={on}
            aria-controls={`panel-${t.key}`}
            onClick={() => onChange(t.key)}
            className={cn(
              'relative flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-medium transition-colors',
              on ? 'bg-volt text-volt-ink' : 'text-ink-2',
            )}
          >
            {t.icon && <span className={dense ? 'contents max-[520px]:hidden' : 'contents max-[380px]:hidden'}>{t.icon}</span>}
            {t.label}
            {t.badge}
          </button>
        )
      })}
    </div>
  )
}

/** Isi tab: tetap ter-mount (state terjaga), disembunyikan bila tidak aktif. */
export function TabPanel({ id, active, children }: { id: string; active: boolean; children: ReactNode }) {
  return (
    <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} hidden={!active} className="space-y-4">
      {children}
    </div>
  )
}
