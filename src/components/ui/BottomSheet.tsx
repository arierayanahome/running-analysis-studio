import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { lockScroll } from './scrollLock'

interface BottomSheetProps {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  /** 10M: elemen di samping judul (mis. tombol hari sebelum/sesudah) */
  titleAddon?: ReactNode
}

/**
 * Panel dari bawah layar (pola mobile) untuk detail. Tutup: tombol ×, ketuk latar, atau Escape.
 * Dirender di document.body agar menutupi navigasi bawah dan tidak memicu geser tab.
 */
/** Paket H: lembar bisa bertumpuk (Progres lari → grafik tren); Escape hanya menutup yang paling atas. */
const stack: object[] = []

export function BottomSheet({ open, title, onClose, children, titleAddon }: BottomSheetProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const prevFocus = document.activeElement as HTMLElement | null
    panelRef.current?.focus()
    const me = {}
    stack.push(me)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && stack[stack.length - 1] === me && onClose()
    window.addEventListener('keydown', onKey)
    // 0.11.17: penghitung, bukan simpan-kembalikan per lembar (lihat scrollLock.ts)
    const unlock = lockScroll()
    return () => {
      window.removeEventListener('keydown', onKey)
      stack.splice(stack.indexOf(me), 1)
      unlock()
      prevFocus?.focus?.()
    }
  }, [open, onClose])

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <button type="button" aria-label="Tutup" onClick={onClose} className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="pb-safe relative max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-line bg-surface p-4 outline-none"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong" aria-hidden />
        <div className="mb-3 flex items-start justify-between gap-3">
          {titleAddon ? (
            <div className="flex min-w-0 items-center gap-1">
              <h2 className="truncate text-base font-semibold text-ink">{title}</h2>
              {titleAddon}
            </div>
          ) : (
            <h2 className="text-base font-semibold text-ink">{title}</h2>
          )}
          <button type="button" onClick={onClose} aria-label="Tutup detail" className="-mr-1 -mt-1 grid size-10 shrink-0 place-items-center rounded-full text-ink-2">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
