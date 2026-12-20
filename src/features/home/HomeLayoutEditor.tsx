import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, RotateCcw } from 'lucide-react'
import { useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { navigate } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { cn } from '../../lib/cn'
import { DEFAULT_LAYOUT, HOME_CARD_LABEL, HOME_LAYOUT_KEY, moveCard, sameLayout, shownNumbers, toggleHidden, type HomeCardAvailability, type HomeCardId, type HomeLayout } from '../../modules/layout'
import { getDb, setSetting } from '../../modules/storage'

interface Drag {
  id: HomeCardId
  pointer: number
  startY: number
  startIndex: number
  rowH: number
  dy: number
}

/**
 * Mode "Atur Beranda" (10F): geser kartu lewat pegangan ⠿ (sentuh/mouse), atau tombol ▲▼; mata = tampil/sembunyi.
 * Perubahan baru tersimpan saat "Simpan". Kartu peringatan (pemulihan, cedera, ajakan mulai) tidak diatur di sini.
 */
export function HomeLayoutEditor({ layout, avail }: { layout: HomeLayout; avail: HomeCardAvailability }) {
  const [draft, setDraft] = useState<HomeLayout>(layout)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [busy, setBusy] = useState(false)
  const dirty = !sameLayout(draft, layout)
  const isDefault = sameLayout(draft, DEFAULT_LAYOUT)
  const nums = shownNumbers(draft, avail)

  const move = (from: number, to: number) => setDraft((d) => ({ ...d, order: moveCard(d.order, from, to) }))

  const onDown = (e: ReactPointerEvent<HTMLButtonElement>, id: HomeCardId) => {
    e.preventDefault()
    const row = e.currentTarget.closest('li')
    const next = row?.nextElementSibling ?? row?.previousElementSibling
    // tinggi satu langkah = jarak antar baris (termasuk celah)
    const rowH = row && next ? Math.abs(next.getBoundingClientRect().top - row.getBoundingClientRect().top) : (row?.getBoundingClientRect().height ?? 56)
    setDrag({ id, pointer: e.pointerId, startY: e.clientY, startIndex: draft.order.indexOf(id), rowH, dy: 0 })
  }

  // Gerakan dipantau di window: baris yang dipindah di DOM kehilangan pointer capture, jadi jangan bergantung pada elemen.
  const dragKey = drag ? `${drag.id}:${drag.pointer}` : null
  useEffect(() => {
    if (!drag) return
    const { id, pointer, startY, startIndex, rowH } = drag
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return
      e.preventDefault()
      const dy = e.clientY - startY
      setDraft((d) => {
        const target = Math.max(0, Math.min(d.order.length - 1, startIndex + Math.round(dy / rowH)))
        const cur = d.order.indexOf(id)
        return target === cur ? d : { ...d, order: moveCard(d.order, cur, target) }
      })
      setDrag((g) => (g ? { ...g, dy } : g))
    }
    const onUp = (e: PointerEvent) => {
      if (e.pointerId === pointer) setDrag(null)
    }
    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
    // hanya saat seret dimulai/berakhir, bukan tiap gerak
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragKey])

  const save = async () => {
    setBusy(true)
    await setSetting(getDb(), HOME_LAYOUT_KEY, draft)
    navigate('dashboard')
  }

  return (
    <div className="space-y-2.5" data-home-layout-editor>
      <PageHeader
        title="Atur Beranda"
        action={
          <button type="button" onClick={() => navigate('dashboard')} className="text-sm text-ink-2">
            ← Beranda
          </button>
        }
      />
      <Card>
        <p className="text-sm text-ink-2">
          Geser <GripVertical size={14} className="inline align-[-2px]" aria-label="pegangan" /> untuk mengubah urutan, atau pakai ▲▼. Ketuk <Eye size={14} className="inline align-[-2px]" aria-label="mata" /> untuk menyembunyikan kartu. Kartu tanpa nomor sedang tidak tampil (disembunyikan atau belum ada isinya). Kartu peringatan (pemulihan, cedera) selalu tampil paling atas.
        </p>
      </Card>

      <ol className="space-y-1.5" aria-label="Urutan kartu Beranda" data-layout-list>
        {draft.order.map((id, i) => {
          const hidden = draft.hidden.includes(id)
          const dragging = drag?.id === id
          const offset = dragging ? drag.dy - (i - drag.startIndex) * drag.rowH : 0
          return (
            <li
              key={id}
              data-layout-row={id}
              data-hidden={hidden ? '1' : undefined}
              data-dragging={dragging ? '1' : undefined}
              style={dragging ? { transform: `translateY(${offset}px)` } : undefined}
              className={cn('flex items-center gap-1 rounded-xl border bg-surface py-1 pl-1 pr-1.5', dragging ? 'relative z-10 border-volt shadow-lg' : 'border-line', !dragging && drag && 'transition-transform')}
            >
              <button
                type="button"
                aria-label={`Geser ${HOME_CARD_LABEL[id]}`}
                onPointerDown={(e) => onDown(e, id)}
                className="grid size-11 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-ink-3 active:cursor-grabbing"
                data-layout-handle={id}
              >
                <GripVertical size={20} aria-hidden />
              </button>
              <span className="min-w-0 flex-1">
                <span className={cn('block truncate text-sm', hidden ? 'text-ink-3 line-through' : 'font-medium text-ink')}>
                  <span className="mr-1.5 inline-block min-w-4 text-xs tabular-nums text-ink-3" data-layout-num>{nums.get(id) ? `${nums.get(id)}.` : '–'}</span>
                  {HOME_CARD_LABEL[id]}
                </span>
                {!hidden && !avail[id] && (
                  <span className="block truncate pl-[1.375rem] text-[11px] text-ink-3" data-layout-unavailable>
                    Belum tampil — belum ada isinya
                  </span>
                )}
              </span>
              <button type="button" aria-label={`Naikkan ${HOME_CARD_LABEL[id]}`} disabled={i === 0} onClick={() => move(i, i - 1)} className="grid size-9 place-items-center rounded-lg text-ink-2 disabled:opacity-30" data-layout-up={id}>
                <ArrowUp size={16} aria-hidden />
              </button>
              <button type="button" aria-label={`Turunkan ${HOME_CARD_LABEL[id]}`} disabled={i === draft.order.length - 1} onClick={() => move(i, i + 1)} className="grid size-9 place-items-center rounded-lg text-ink-2 disabled:opacity-30" data-layout-down={id}>
                <ArrowDown size={16} aria-hidden />
              </button>
              <button
                type="button"
                aria-label={hidden ? `Tampilkan ${HOME_CARD_LABEL[id]}` : `Sembunyikan ${HOME_CARD_LABEL[id]}`}
                aria-pressed={hidden}
                onClick={() => setDraft((d) => toggleHidden(d, id))}
                className={cn('grid size-9 place-items-center rounded-lg', hidden ? 'text-ink-3' : 'text-volt')}
                data-layout-eye={id}
              >
                {hidden ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
              </button>
            </li>
          )
        })}
      </ol>

      <button type="button" disabled={isDefault} onClick={() => setDraft({ order: [...DEFAULT_LAYOUT.order], hidden: [...DEFAULT_LAYOUT.hidden] })} className="inline-flex items-center gap-1.5 px-1 text-sm text-ink-2 disabled:opacity-40" data-layout-reset>
        <RotateCcw size={14} aria-hidden /> Kembalikan ke bawaan
      </button>

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] flex items-center gap-3 bg-bg/95 py-2 backdrop-blur">
        <button type="button" disabled={!dirty || busy} onClick={() => void save()} className="h-11 flex-1 rounded-xl bg-volt text-sm font-medium text-volt-ink disabled:opacity-50" data-layout-save>
          {busy ? 'Menyimpan…' : dirty ? 'Simpan tata letak' : 'Belum ada perubahan'}
        </button>
        <button type="button" onClick={() => navigate('dashboard')} className="px-2 text-sm font-medium text-ink-2" data-layout-cancel>
          Batal
        </button>
      </div>
    </div>
  )
}
