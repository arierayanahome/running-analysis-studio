import { useEffect, useRef } from 'react'

/**
 * Paket D: baris yang bisa digeser ke samping — set `data-fade-end="true"` selama masih ada isi di kanan,
 * supaya tepi kanannya memudar sebagai tanda bisa digeser (scrollbar disembunyikan).
 */
export function useScrollFade<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      el.dataset.fadeEnd = el.scrollWidth - el.clientWidth - el.scrollLeft > 4 ? 'true' : 'false'
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    const mo = new MutationObserver(update)
    mo.observe(el, { childList: true, subtree: true })
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
      mo.disconnect()
    }
  }, [])
  return ref
}
