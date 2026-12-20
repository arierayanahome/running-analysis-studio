import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, List, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { hrefFor, navigate } from '../../app/router'
import { cn } from '../../lib/cn'
import { DEFAULT_LAYOUT, HOME_CARD_LABEL, HOME_LAYOUT_KEY, moveCard, sameLayout, shownNumbers, toggleHidden, type HomeCardAvailability, type HomeCardId, type HomeLayout } from '../../modules/layout'
import { getDb, setSetting } from '../../modules/storage'

/** Tinggi maksimal pratinjau kartu saat mode atur, supaya kartu panjang tetap mudah digeser. */
const PREVIEW_MAX = 200
/** Jarak (px) dari tepi atas/bawah area tampil yang memicu gulir otomatis saat menyeret. */
const EDGE = 72

interface DragInfo {
  id: HomeCardId
  pointer: number
}

/**
 * Mode atur langsung di Beranda (10G): tiap kartu punya bilah dengan pegangan ⠿, ▲▼, dan mata.
 * Kartu tampil sebagai pratinjau (tidak bisa diketuk) setinggi maks. 200 px. Tinggi kartu berbeda-beda, jadi posisi
 * tujuan dihitung dari titik tengah kartu tetangga, bukan dari tinggi baris tetap. Simpan/Batal di bilah bawah.
 */
export function HomeInlineEditor({ layout, cards, avail }: { layout: HomeLayout; cards: Record<HomeCardId, ReactNode>; avail: HomeCardAvailability }) {
  const [draft, setDraft] = useState<HomeLayout>(layout)
  const [drag, setDrag] = useState<DragInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const dirty = !sameLayout(draft, layout)
  const isDefault = sameLayout(draft, DEFAULT_LAYOUT)
  const nums = shownNumbers(draft, avail)

  const els = useRef(new Map<HomeCardId, HTMLElement>())
  const order = useRef(draft.order)
  const pointerY = useRef(0)
  const grab = useRef(0)
  const shift = useRef(0)
  useLayoutEffect(() => {
    order.current = draft.order
  }, [draft.order])

  const move = (from: number, to: number) => setDraft((d) => ({ ...d, order: moveCard(d.order, from, to) }))

  /** Letakkan kartu yang diseret di bawah jari, lalu tukar dengan tetangga bila titik tengahnya sudah melewati. */
  const place = useCallback((id: HomeCardId) => {
    const el = els.current.get(id)
    if (!el) return
    const naturalTop = el.getBoundingClientRect().top - shift.current
    shift.current = pointerY.current - grab.current - naturalTop
    el.style.transform = `translateY(${shift.current}px)`
    const center = pointerY.current - grab.current + el.offsetHeight / 2
    const list = order.current
    const i = list.indexOf(id)
    const mid = (n: HomeCardId | undefined) => {
      const r = n ? els.current.get(n)?.getBoundingClientRect() : undefined
      return r ? r.top + r.height / 2 : null
    }
    const up = mid(list[i - 1])
    const down = mid(list[i + 1])
    if (up !== null && center < up) setDraft((d) => ({ ...d, order: moveCard(d.order, d.order.indexOf(id), d.order.indexOf(id) - 1) }))
    else if (down !== null && center > down) setDraft((d) => ({ ...d, order: moveCard(d.order, d.order.indexOf(id), d.order.indexOf(id) + 1) }))
  }, [])

  // Setelah urutan berubah di DOM, posisikan ulang kartu yang diseret agar tetap di bawah jari (dan cek tukar berikutnya).
  useLayoutEffect(() => {
    if (drag) place(drag.id)
  }, [draft.order, drag, place])

  const onDown = (e: ReactPointerEvent<HTMLButtonElement>, id: HomeCardId) => {
    e.preventDefault()
    const el = els.current.get(id)
    if (!el) return
    pointerY.current = e.clientY
    grab.current = e.clientY - el.getBoundingClientRect().top
    shift.current = 0
    setDrag({ id, pointer: e.pointerId })
  }

  // Gerak dipantau di window (kartu yang dipindah di DOM kehilangan pointer capture) + gulir otomatis di dekat tepi.
  const dragKey = drag ? `${drag.id}:${drag.pointer}` : null
  useEffect(() => {
    if (!drag) return
    const { id, pointer } = drag
    let raf = 0
    const tick = () => {
      // 10J: patokan tinggi header ringkas (--app-header-h), bukan tepi header saat ini — header membesar lagi di dekat
      // puncak halaman sehingga zona gulir otomatis ikut melebar dan kartu terseret sampai paling atas
      const top = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-header-h')) || 0) + EDGE
      const bottom = (document.querySelector('[data-inline-bar]')?.getBoundingClientRect().top ?? window.innerHeight) - EDGE
      const y = pointerY.current
      const speed = y < top ? -Math.min(18, (top - y) / 3 + 2) : y > bottom ? Math.min(18, (y - bottom) / 3 + 2) : 0
      if (speed) {
        window.scrollBy(0, speed)
        place(id)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return
      e.preventDefault()
      pointerY.current = e.clientY
      place(id)
    }
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return
      const el = els.current.get(id)
      if (el) el.style.transform = ''
      shift.current = 0
      setDrag(null)
    }
    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      cancelAnimationFrame(raf)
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

  // 10J: tanpa scroll anchoring — saat kartu yang diseret pindah di DOM, browser bisa menggeser scroll mengikutinya
  // sehingga kartu "meluncur" sampai paling atas
  return (
    <div className="space-y-2.5 [overflow-anchor:none]" data-home-inline-editor>
      <div className="rounded-2xl border border-volt/40 bg-volt/10 p-3 text-sm text-ink-2">
        <p className="font-medium text-ink">Mode atur Beranda</p>
        <p className="mt-0.5">
          Tahan <GripVertical size={14} className="inline align-[-2px]" aria-label="pegangan" /> lalu geser kartu ke atas/bawah, atau pakai ▲▼. Ketuk <Eye size={14} className="inline align-[-2px]" aria-label="mata" /> untuk menyembunyikan. Kartu peringatan (pemulihan, cedera) selalu paling atas.
        </p>
      </div>

      {draft.order.map((id, i) => {
        const hidden = draft.hidden.includes(id)
        const dragging = drag?.id === id
        const body = cards[id]
        return (
          <div
            key={id}
            ref={(el) => {
              if (el) els.current.set(id, el)
              else els.current.delete(id)
            }}
            data-edit-card={id}
            data-hidden={hidden ? '1' : undefined}
            data-dragging={dragging ? '1' : undefined}
            className={cn('rounded-2xl border bg-bg', dragging ? 'relative z-20 border-volt shadow-2xl' : 'border-line-strong', !dragging && drag && 'transition-transform')}
          >
            <div className="flex items-center gap-1 py-1 pl-1 pr-1.5">
              <button
                type="button"
                aria-label={`Geser ${HOME_CARD_LABEL[id]}`}
                onPointerDown={(e) => onDown(e, id)}
                className="grid size-11 shrink-0 cursor-grab touch-none place-items-center rounded-lg bg-surface-2 text-ink-2 active:cursor-grabbing"
                data-edit-handle={id}
              >
                <GripVertical size={20} aria-hidden />
              </button>
              <span className={cn('min-w-0 flex-1 truncate pl-1 text-sm', hidden ? 'text-ink-3 line-through' : 'font-medium text-ink')}>
                <span className="mr-1.5 inline-block min-w-4 text-xs tabular-nums text-ink-3" data-edit-num>{nums.get(id) ? `${nums.get(id)}.` : '–'}</span>
                {HOME_CARD_LABEL[id]}
              </span>
              <button type="button" aria-label={`Naikkan ${HOME_CARD_LABEL[id]}`} disabled={i === 0} onClick={() => move(i, i - 1)} className="grid size-9 place-items-center rounded-lg text-ink-2 disabled:opacity-30" data-edit-up={id}>
                <ArrowUp size={16} aria-hidden />
              </button>
              <button type="button" aria-label={`Turunkan ${HOME_CARD_LABEL[id]}`} disabled={i === draft.order.length - 1} onClick={() => move(i, i + 1)} className="grid size-9 place-items-center rounded-lg text-ink-2 disabled:opacity-30" data-edit-down={id}>
                <ArrowDown size={16} aria-hidden />
              </button>
              <button
                type="button"
                aria-label={hidden ? `Tampilkan ${HOME_CARD_LABEL[id]}` : `Sembunyikan ${HOME_CARD_LABEL[id]}`}
                aria-pressed={hidden}
                onClick={() => setDraft((d) => toggleHidden(d, id))}
                className={cn('grid size-9 place-items-center rounded-lg', hidden ? 'text-ink-3' : 'text-volt')}
                data-edit-eye={id}
              >
                {hidden ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
              </button>
            </div>
            {hidden ? (
              <p className="px-3 pb-2.5 text-xs text-ink-3">Disembunyikan dari Beranda</p>
            ) : avail[id] ? (
              <div
                inert
                className="pointer-events-none relative overflow-hidden px-1 pb-1 select-none [&_.snap-start]:snap-align-none"
                style={{ maxHeight: PREVIEW_MAX, maskImage: 'linear-gradient(to bottom, #000 75%, transparent)' }}
                data-edit-preview
              >
                {body}
              </div>
            ) : (
              <p className="px-3 pb-2.5 text-xs text-ink-3">Belum tampil — belum ada isinya</p>
            )}
          </div>
        )
      })}

      <div className="flex items-center justify-between gap-2 px-1">
        <button type="button" disabled={isDefault} onClick={() => setDraft({ order: [...DEFAULT_LAYOUT.order], hidden: [...DEFAULT_LAYOUT.hidden] })} className="inline-flex items-center gap-1.5 text-sm text-ink-2 disabled:opacity-40" data-edit-reset>
          <RotateCcw size={14} aria-hidden /> Kembalikan ke bawaan
        </button>
        <a href={hrefFor('dashboard', 'layout')} className="inline-flex items-center gap-1.5 text-sm text-ink-2" data-edit-list>
          <List size={14} aria-hidden /> Tampilan daftar
        </a>
      </div>

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-3 bg-bg/95 py-2 backdrop-blur" data-inline-bar>
        <button type="button" disabled={!dirty || busy} onClick={() => void save()} className="h-11 flex-1 rounded-xl bg-volt text-sm font-medium text-volt-ink disabled:opacity-50" data-edit-save>
          {busy ? 'Menyimpan…' : dirty ? 'Simpan tata letak' : 'Belum ada perubahan'}
        </button>
        <button type="button" onClick={() => navigate('dashboard')} className="px-2 text-sm font-medium text-ink-2" data-edit-cancel>
          Batal
        </button>
      </div>
    </div>
  )
}
