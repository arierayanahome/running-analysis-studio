import { Footprints, Plus } from 'lucide-react'
import { useToday } from '../../lib/today'
import { useCallback, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import { deleteShoe, emptyShoe, listShoes, rotationLine, saveShoe, setRetired, SHOE_BUCKET_LABEL, SHOE_BUCKETS, shoeTotals, shoeUsage, toShoeForm, USAGE_DAYS, validateShoe, WARN_RATIO, type ShoeBucket, type ShoeForm, type ShoeTotal, type ShoeUsage } from '../../modules/shoes'
import { loadPhysioBase } from '../physio/load'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { Shoe } from '../../modules/storage/types'

const km = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 0 })

async function load(today: string) {
  const db = getDb()
  const [shoes, base] = await Promise.all([listShoes(db), loadPhysioBase(today)])
  const usage = shoeUsage(shoes, base.activities, base.types, today)
  return { totals: shoeTotals(shoes, base.activities), usage, rotation: rotationLine(usage, shoes) }
}

// warna netral (bukan baik/buruk) — beda dari bar batas km
const BUCKET_TONE: Record<ShoeBucket, string> = { easy: 'bg-volt/30', moderate: 'bg-volt/55', hard: 'bg-volt/80', race: 'bg-volt', unknown: 'bg-line-strong' }

/** Kartu sepatu (Lari › Ringkasan): km per sepatu dan batasnya. */
export function ShoesCard() {
  const today = useToday()
  const q = useLiveQuery(() => load(today), [today])
  const [edit, setEdit] = useState<{ shoe: Shoe | null } | null>(null)
  const close = useCallback(() => setEdit(null), [])
  if (q.status !== 'ready') return null
  const { totals, usage, rotation } = q.data
  const usageOf = (id: string) => usage.find((u) => u.shoeId === id) ?? null
  const active = totals.filter((t) => !t.shoe.retired)
  const retired = totals.filter((t) => t.shoe.retired)
  return (
    <Card
      title="Sepatu"
      icon={<Footprints size={14} aria-hidden />}
      action={
        <button type="button" onClick={() => setEdit({ shoe: null })} className="inline-flex items-center gap-1 text-xs font-medium text-volt" data-shoe-add>
          <Plus size={13} aria-hidden /> Tambah
        </button>
      }
    >
      <div data-shoes>
        {totals.length === 0 ? (
          <p className="text-sm text-ink-2">Catat sepatu lari untuk memantau km pemakaian. Lari baru otomatis dihitung ke sepatu default.</p>
        ) : (
          <ul className="space-y-3">
            {active.map((t) => (
              <ShoeRow key={t.shoe.id} t={t} u={usageOf(t.shoe.id)} onOpen={() => setEdit({ shoe: t.shoe })} />
            ))}
          </ul>
        )}
        {rotation && (
          <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-xs text-ink-2" data-shoe-rotation>
            Rotasi {USAGE_DAYS} hari: {rotation}
          </p>
        )}
        {retired.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-xs text-ink-3">Sudah pensiun ({retired.length})</summary>
            <ul className="mt-2 space-y-3">
              {retired.map((t) => (
                <ShoeRow key={t.shoe.id} t={t} onOpen={() => setEdit({ shoe: t.shoe })} />
              ))}
            </ul>
          </details>
        )}
      </div>
      <BottomSheet open={!!edit} title={edit?.shoe ? 'Ubah sepatu' : 'Tambah sepatu'} onClose={close}>
        {edit && <ShoeFormView key={edit.shoe?.id ?? 'new'} shoe={edit.shoe} first={totals.length === 0} onDone={close} />}
      </BottomSheet>
    </Card>
  )
}

function ShoeRow({ t, u, onOpen }: { t: ShoeTotal; u?: ShoeUsage | null; onOpen: () => void }) {
  const pct = Math.min(1, t.ratio)
  const tone = t.shoe.retired ? 'bg-line-strong' : t.ratio >= 1 ? 'bg-bad' : t.ratio >= WARN_RATIO ? 'bg-warn' : 'bg-ok'
  return (
    <li>
      <button type="button" onClick={onOpen} className="block w-full text-left" data-shoe={t.shoe.name}>
        <div className="flex items-baseline justify-between gap-2">
          <span className="min-w-0 truncate text-sm font-medium text-ink">
            {t.shoe.name}
            {t.shoe.isDefault && <span className="ml-1.5 rounded bg-volt/15 px-1 text-[10px] font-semibold uppercase text-volt">default</span>}
          </span>
          <span className="shrink-0 text-xs tabular-nums text-ink-2" data-shoe-km>
            {km(t.totalKm)} / {km(t.shoe.limitKm)} km
          </span>
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.round(pct * 100)}%` }} />
        </div>
        <p className="mt-1 text-[11px] text-ink-3">
          {t.runs} lari tercatat{t.shoe.startKm > 0 ? ` + ${km(t.shoe.startKm)} km awal` : ''} · sejak {formatDate(t.shoe.startDate)}
          {t.lastRun ? ` · terakhir ${formatDate(t.lastRun)}` : ''}
        </p>
        {u && u.totalKm > 0 && (
          <div className="mt-1.5" data-shoe-usage={t.shoe.name}>
            <div className="flex h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              {SHOE_BUCKETS.filter((b) => u.km[b] > 0).map((b) => (
                <div key={b} className={BUCKET_TONE[b]} style={{ width: `${(u.km[b] / u.totalKm) * 100}%` }} />
              ))}
            </div>
            <p className="mt-0.5 text-[11px] text-ink-3">
              {USAGE_DAYS} hari: {SHOE_BUCKETS.filter((b) => u.km[b] > 0).map((b) => `${km(u.km[b])} km ${SHOE_BUCKET_LABEL[b]}`).join(' · ')}
            </p>
          </div>
        )}
      </button>
    </li>
  )
}

function ShoeFormView({ shoe, first, onDone }: { shoe: Shoe | null; first: boolean; onDone: () => void }) {
  const today = useToday()
  const [f, setF] = useState<ShoeForm>(() => (shoe ? toShoeForm(shoe) : emptyShoe(today, first)))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirmDelete, setConfirmDelete] = useState(false)
  const set = <K extends keyof ShoeForm>(k: K, v: ShoeForm[K]) => setF((x) => ({ ...x, [k]: v }))
  const submit = async () => {
    const r = validateShoe(f)
    if ('errors' in r) return setErrors(r.errors as Record<string, string>)
    await saveShoe(getDb(), r.value, shoe?.id)
    onDone()
  }
  const field = (label: string, k: 'name' | 'startDate' | 'startKm' | 'limitKm', props: React.InputHTMLAttributes<HTMLInputElement>, hint?: string) => (
    <label className="block">
      <span className="text-sm font-medium text-ink">{label}</span>
      <input value={f[k]} onChange={(e) => set(k, e.target.value)} className="mt-1.5 h-10 w-full rounded-lg border border-line bg-surface-2 px-3 text-sm text-ink" aria-invalid={!!errors[k]} data-shoe-field={k} {...props} />
      {hint && !errors[k] && <span className="mt-1 block text-[11px] text-ink-3">{hint}</span>}
      {errors[k] && <span className="mt-1 block text-xs text-bad">{errors[k]}</span>}
    </label>
  )
  return (
    <form
      className="space-y-3 pb-2"
      data-shoe-form
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      {field('Nama', 'name', { placeholder: 'mis. Daily trainer hitam', maxLength: 40 })}
      {field('Mulai dipakai', 'startDate', { type: 'date' }, 'Lari sejak tanggal ini otomatis dihitung ke sepatu default.')}
      <div className="grid grid-cols-2 gap-3">
        {field('Km awal', 'startKm', { inputMode: 'decimal' }, 'Km sebelum dicatat')}
        {field('Batas km', 'limitKm', { inputMode: 'numeric' }, 'Umumnya 500–800')}
      </div>
      <label className="flex items-start gap-2 text-sm text-ink-2">
        <input type="checkbox" checked={f.isDefault} onChange={(e) => set('isDefault', e.target.checked)} className="mt-0.5 size-4 accent-[var(--color-volt)]" data-shoe-default />
        <span>Jadikan sepatu default (dipakai untuk lari yang tidak dipilih manual)</span>
      </label>
      <button type="submit" className="h-11 w-full rounded-xl bg-volt text-sm font-semibold text-volt-ink">
        Simpan sepatu
      </button>
      {shoe && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => void setRetired(getDb(), shoe.id, !shoe.retired).then(onDone)} className="h-10 rounded-lg border border-line text-xs text-ink-2" data-shoe-retire>
            {shoe.retired ? 'Aktifkan lagi' : 'Pensiunkan'}
          </button>
          {confirmDelete ? (
            <button type="button" onClick={() => void deleteShoe(getDb(), shoe.id).then(onDone)} className="h-10 rounded-lg bg-bad text-xs font-semibold text-white">
              Yakin hapus
            </button>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="h-10 rounded-lg border border-line text-xs text-bad">
              Hapus
            </button>
          )}
        </div>
      )}
      {shoe && <p className="text-[11px] text-ink-3">Pensiun: km tetap tersimpan, tidak lagi dihitung otomatis. Hapus: lari yang memilih sepatu ini kembali ke otomatis.</p>}
    </form>
  )
}
