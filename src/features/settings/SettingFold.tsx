import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { CardBare } from '../../components/ui/Card'

/** 14Y: satu baris Setelan — ikon, nama, nilai sekarang di kanan; ketuk → isian terbuka di tempat. */
export function SettingFold({ id, icon, title, sub, value, warn, open, children }: { id: string; icon: ReactNode; title: string; sub?: string; value?: ReactNode; warn?: boolean; open?: boolean; children: ReactNode }) {
  return (
    <details className="group border-t border-line first:border-t-0" data-setting-fold={id} open={open}>
      <summary className="flex cursor-pointer list-none items-center gap-2.5 py-2.5 [&::-webkit-details-marker]:hidden">
        <RowIcon>{icon}</RowIcon>
        <span className="min-w-0 flex-1 text-sm text-ink">
          {title}
          {sub && <span className="block truncate text-[11px] text-ink-3">{sub}</span>}
        </span>
        <span className={`max-w-[50%] truncate text-right text-xs ${warn ? 'text-warn' : 'text-ink-2'}`} data-setting-value={id}>
          {value}
        </span>
        <ChevronRight size={15} className="shrink-0 text-ink-3 transition-transform group-open:rotate-90" aria-hidden />
      </summary>
      <div className="mb-3 rounded-xl bg-surface-2/60 p-3">
        <CardBare.Provider value>{children}</CardBare.Provider>
      </div>
    </details>
  )
}

/** Baris yang membuka halaman lain (mis. Kesehatan). */
export function SettingLink({ href, icon, title, sub, onClick, ...rest }: { href: string; icon: ReactNode; title: string; sub?: string; onClick?: () => void; [k: `data-${string}`]: string | boolean | undefined }) {
  return (
    <a href={href} onClick={onClick} className="flex items-center gap-2.5 border-t border-line py-2.5 first:border-t-0" {...rest}>
      <RowIcon>{icon}</RowIcon>
      <span className="min-w-0 flex-1 text-sm text-ink">
        {title}
        {sub && <span className="block truncate text-[11px] text-ink-3">{sub}</span>}
      </span>
      <ChevronRight size={15} className="shrink-0 text-ink-3" aria-hidden />
    </a>
  )
}

function RowIcon({ children }: { children: ReactNode }) {
  return <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-2">{children}</span>
}

/** Judul kelompok kecil. */
export function SettingGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="px-1 pb-1.5 pt-2 text-[11px] font-semibold uppercase tracking-wider text-ink-3">{title}</h2>
      <div className="rounded-2xl border border-line bg-surface px-3">{children}</div>
    </section>
  )
}
