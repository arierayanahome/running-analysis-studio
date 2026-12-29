import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

/**
 * Paket G: menu bagian halaman (Lari: Ringkas·Riwayat·Progres·Battle, Latihan: Jadwal·Strength·…) — pil tipis yang sama
 * di semua halaman, menempel tepat di bawah header saat discroll (`--app-header-h` diisi AppHeader).
 */
export function StickySubNav({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('sticky z-20 -mx-3 bg-bg/95 px-3 py-2 backdrop-blur-md', className)} style={{ top: 'var(--app-header-h, 0px)' }} data-subnav>
      {children}
    </div>
  )
}

export const subNavCls = 'flex min-w-0 flex-1 rounded-full border border-line bg-bg p-0.5 text-sm'
export const subNavItemCls = (on: boolean) => cn('min-w-0 flex-auto truncate whitespace-nowrap rounded-full px-1.5 py-1.5 text-center', on ? 'bg-surface-2 font-medium text-ink' : 'text-ink-3')

/** Versi tab (role="tab") untuk bagian yang berganti di halaman yang sama (Latihan). */
export function PillTabs<K extends string>({ items, value, onChange, label }: { items: { key: K; label: string }[]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    <div data-no-swipe role="tablist" aria-label={label} className={subNavCls}>
      {items.map((t) => (
        <button key={t.key} type="button" role="tab" id={`tab-${t.key}`} aria-selected={t.key === value} aria-controls={`panel-${t.key}`} onClick={() => onChange(t.key)} className={subNavItemCls(t.key === value)}>
          {t.label}
        </button>
      ))}
    </div>
  )
}
