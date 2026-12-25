import { cn } from '../../lib/cn'
import { listShoes, shoeFor, shoeTotals } from '../../modules/shoes'
import { getDb, useLiveQuery } from '../../modules/storage'

async function load() {
  const db = getDb()
  const [shoes, activities] = await Promise.all([listShoes(db), db.activities.toArray()])
  return { shoes, totals: new Map(shoeTotals(shoes, activities).map((t) => [t.shoe.id, t.totalKm])) }
}

/**
 * Pilihan sepatu berbentuk daftar (popup Cek lari baru & evaluasi lomba).
 * value: undefined = otomatis (sepatu default) · null = tanpa sepatu · id = dipilih. Tidak tampil bila belum ada sepatu.
 */
export function ShoeChoice({ date, value, onChange }: { date: string; value: string | null | undefined; onChange: (v: string | null | undefined) => void }) {
  const q = useLiveQuery(load, [])
  if (q.status !== 'ready' || q.data.shoes.length === 0) return null
  const { shoes, totals } = q.data
  const auto = shoeFor({ date }, shoes)
  const picked = value === undefined ? (auto?.id ?? null) : value
  const pick = (id: string | null) => onChange(id !== null && id === auto?.id ? undefined : id)
  const row = (id: string | null, label: string, extra?: string) => (
    <button
      key={id ?? 'none'}
      type="button"
      role="radio"
      aria-checked={picked === id}
      onClick={() => pick(id)}
      className={cn('flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px]', picked === id ? 'bg-surface-2 text-ink ring-1 ring-volt' : 'bg-surface-2 text-ink-2')}
      data-shoe-choice={id ?? 'none'}
    >
      <span className={cn('size-3 shrink-0 rounded-full border-2', picked === id ? 'border-volt bg-volt' : 'border-line-strong')} aria-hidden />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {extra && <span className="shrink-0 text-[10px] text-ink-3">{extra}</span>}
    </button>
  )
  return (
    <div>
      <p className="mb-1.5 text-xs text-ink-2">Sepatu</p>
      <div className="space-y-1.5" role="radiogroup" aria-label="Sepatu" data-shoe-choices>
        {shoes
          .filter((s) => !s.retired || s.id === value)
          .map((s) => row(s.id, `${s.name} · ${Math.round(totals.get(s.id) ?? 0).toLocaleString('id-ID')} km`, s.id === auto?.id ? 'default' : s.retired ? 'pensiun' : undefined))}
        {row(null, 'Tanpa sepatu tercatat')}
      </div>
    </div>
  )
}
