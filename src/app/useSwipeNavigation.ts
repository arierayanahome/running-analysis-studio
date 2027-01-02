import { useEffect, useRef } from 'react'
import { navigate, type RouteName } from './router'
import { openHomeTab } from '../features/home/homeView'
import { neighborRoute, swipeDirection, type SwipeSample } from './swipe'

/** Pasang deteksi geser horizontal pada elemen (listener pasif: tidak menghambat scroll). */
export function useSwipeNavigation<T extends HTMLElement>(current: RouteName, onNavigate?: (dir: -1 | 1) => void) {
  const ref = useRef<T>(null)
  const state = useRef<{ current: RouteName; onNavigate?: (dir: -1 | 1) => void }>({ current, onNavigate })
  useEffect(() => {
    state.current = { current, onNavigate }
  }, [current, onNavigate])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let start: SwipeSample | null = null

    const onStart = (e: TouchEvent) => {
      const touch = e.touches[0]
      const blocked = e.target instanceof Element && e.target.closest('[data-no-swipe], input, textarea, select, video')
      start = e.touches.length === 1 && touch && !blocked ? { x: touch.clientX, y: touch.clientY, t: e.timeStamp } : null
    }
    const onEnd = (e: TouchEvent) => {
      const touch = e.changedTouches[0]
      if (!start || !touch) return
      const dir = swipeDirection(start, { x: touch.clientX, y: touch.clientY, t: e.timeStamp }, window.innerWidth)
      start = null
      if (dir === 0) return
      const target = neighborRoute(state.current.current, dir)
      if (!target) return
      state.current.onNavigate?.(dir)
      if (target === 'dashboard') openHomeTab(false)
      navigate(target)
    }
    const onCancel = () => {
      start = null
    }

    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchend', onEnd, { passive: true })
    el.addEventListener('touchcancel', onCancel, { passive: true })
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onCancel)
    }
  }, [])

  return ref
}
