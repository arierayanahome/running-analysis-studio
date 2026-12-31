import { useEffect } from 'react'

/** Jarak maksimal (px) atas kartu dari posisi idealnya agar ditarik pas; di luar itu scroll dibiarkan bebas. */
export const SNAP_RANGE = 96
/** Jarak atas kartu ke garis bawah header global setelah dipaskan. */
export const SNAP_GAP = 8

/**
 * 10E: setelah scroll oleh jari/roda berhenti, atas kartu terdekat (.snap-start) dipaskan tepat di bawah header,
 * jadi tidak ada kartu terpotong setengah. Hanya bereaksi pada scroll pengguna (bukan scroll program, fokus input,
 * atau isi halaman yang bertambah), tidak di ujung atas/bawah, dan tidak bila tidak ada kartu dalam jangkauan.
 */
export function useCardSnap(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    let user = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const mark = () => {
      user = true
    }
    const settle = () => {
      // sesi Jadwal sedang digeser: jangan tarik halaman dari bawah jari
      if (!user || document.querySelector('[data-dragging]')) return
      user = false
      const header = document.querySelector<HTMLElement>('[data-app-header]')
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      // 10J: jangan berhenti dengan header setengah mengecil — paskan ke besar penuh (atas) atau ringkas penuh
      const collapse = Number(header?.dataset.collapse ?? 0)
      if (collapse > 0 && window.scrollY > 0 && window.scrollY < collapse - 1) {
        window.scrollTo({ top: window.scrollY < collapse / 2 ? 0 : collapse, behavior: reduce ? 'auto' : 'smooth' })
        return
      }
      const target = (header?.getBoundingClientRect().bottom ?? 0) + SNAP_GAP
      const maxY = document.documentElement.scrollHeight - window.innerHeight
      if (window.scrollY < 4 || window.scrollY >= maxY - 2) return
      let best: number | null = null
      for (const el of document.querySelectorAll('main .snap-start')) {
        const d = el.getBoundingClientRect().top - target
        if (Math.abs(d) <= SNAP_RANGE && (best === null || Math.abs(d) < Math.abs(best))) best = d
      }
      if (best === null || Math.abs(best) < 1) return
      window.scrollBy({ top: best, behavior: reduce ? 'auto' : 'smooth' })
    }
    const hasEnd = 'onscrollend' in window
    const onScroll = () => {
      clearTimeout(timer)
      timer = setTimeout(settle, 140)
    }
    window.addEventListener('touchstart', mark, { passive: true })
    window.addEventListener('wheel', mark, { passive: true })
    if (hasEnd) window.addEventListener('scrollend', settle)
    else window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      clearTimeout(timer)
      window.removeEventListener('touchstart', mark)
      window.removeEventListener('wheel', mark)
      window.removeEventListener('scrollend', settle)
      window.removeEventListener('scroll', onScroll)
    }
  }, [enabled])
}
