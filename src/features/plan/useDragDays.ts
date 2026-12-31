import { useEffect, useRef, useState } from 'react'

export interface DayDrag {
  id: string
  /** posisi jari/kursor (px dari atas layar) */
  y: number
  /** tanggal tujuan yang sah di bawah jari */
  over: string | null
  days: string[]
}

const HOLD_MS = 400
/** jari bergerak sejauh ini sebelum HOLD_MS = scroll biasa, bukan geser sesi */
const SLOP = 8

/**
 * 0.11.24: tahan lalu geser baris Jadwal ke hari lain (mouse: langsung geser).
 * `daysFor` = tanggal tujuan yang sah (kosong = baris tidak bisa digeser).
 * Tanpa keyboard: jalur aksesibelnya tombol "Pindah hari" di detail sesi.
 */
export function useDragDays(daysFor: (id: string) => string[], onDrop: (id: string, date: string) => void) {
  const [list, setList] = useState<HTMLUListElement | null>(null)
  const [drag, setDrag] = useState<DayDrag | null>(null)
  const live = useRef({ daysFor, onDrop })
  useEffect(() => {
    live.current = { daysFor, onDrop }
  })

  useEffect(() => {
    if (!list) return
    let pend: { id: string; days: string[]; x: number; y: number; timer?: ReturnType<typeof setTimeout> } | null = null
    let act: (DayDrag & { startY: number; moved: boolean }) | null = null
    let raf = 0
    // sesudah geser: telan klik & touchend agar popup tidak terbuka dan menu tidak berpindah
    let swallow = false

    const show = () => setDrag(act && { id: act.id, y: act.y, over: act.over, days: act.days })
    const track = () => {
      if (!act?.moved) return
      const r = list.getBoundingClientRect()
      const day = document.elementFromPoint(r.left + r.width / 2, act.y)?.closest<HTMLElement>('[data-drop-day]')?.dataset.dropDay
      act.over = day && act.days.includes(day) ? day : null
      show()
    }
    // dekat header / menu bawah → halaman ikut bergulir
    const tick = () => {
      if (!act) return
      const v = !act.moved ? 0 : act.y < 110 ? -7 : act.y > window.innerHeight - 120 ? 7 : 0
      if (v) {
        window.scrollBy(0, v)
        track()
      }
      raf = requestAnimationFrame(tick)
    }
    const drop = () => {
      clearTimeout(pend?.timer)
      cancelAnimationFrame(raf)
      pend = null
      act = null
      setDrag(null)
    }
    const lift = () => {
      if (!pend) return
      act = { id: pend.id, days: pend.days, y: pend.y, startY: pend.y, over: null, moved: false }
      pend = null
      navigator.vibrate?.(15)
      show()
      raf = requestAnimationFrame(tick)
    }

    const onDown = (e: PointerEvent) => {
      if (!e.isPrimary) return drop()
      if (e.button !== 0) return
      swallow = false
      const id = (e.target as Element).closest<HTMLElement>('[data-compact-row]')?.dataset.compactRow
      const days = id ? live.current.daysFor(id) : []
      if (!id || !days.length) return
      pend = { id, days, x: e.clientX, y: e.clientY, timer: e.pointerType === 'mouse' ? undefined : setTimeout(lift, HOLD_MS) }
    }
    const onMove = (e: PointerEvent) => {
      if (!e.isPrimary) return
      if (pend && Math.hypot(e.clientX - pend.x, e.clientY - pend.y) > SLOP) {
        if (e.pointerType === 'mouse') lift()
        else drop()
      }
      if (!act) return
      act.y = e.clientY
      act.moved ||= Math.abs(act.y - act.startY) > SLOP
      track()
    }
    const onUp = (e: PointerEvent) => {
      if (!e.isPrimary) return
      const done = act
      drop()
      if (!done) return
      swallow = true
      setTimeout(() => (swallow = false), 300)
      if (done.over) live.current.onDrop(done.id, done.over)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') drop()
    }
    const onTouchMove = (e: TouchEvent) => {
      if (act) e.preventDefault()
    }
    const onEnd = (e: Event) => {
      if (!swallow) return
      e.preventDefault()
      e.stopPropagation()
    }
    const onMenu = (e: Event) => {
      if (pend || act) e.preventDefault()
    }

    list.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', drop)
    window.addEventListener('keydown', onKey)
    // tidak pasif: selama sesi terangkat, jari menggeser sesi, bukan halaman
    list.addEventListener('touchmove', onTouchMove, { passive: false })
    list.addEventListener('touchend', onEnd, { passive: false })
    list.addEventListener('click', onEnd, true)
    list.addEventListener('contextmenu', onMenu)
    return () => {
      drop()
      list.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', drop)
      window.removeEventListener('keydown', onKey)
      list.removeEventListener('touchmove', onTouchMove)
      list.removeEventListener('touchend', onEnd)
      list.removeEventListener('click', onEnd, true)
      list.removeEventListener('contextmenu', onMenu)
    }
  }, [list])

  return { listRef: setList, drag }
}
