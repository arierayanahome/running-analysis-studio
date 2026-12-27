import { useSyncExternalStore } from 'react'
import type { ViewMode } from '../../modules/ringkas'

/**
 * 15I: tampilan Beranda (Ringkas | Lengkap) hanya untuk sesi ini. Aplikasi selalu dibuka di Ringkas; pilihan Lengkap
 * bertahan selama tab/aplikasi terbuka (termasuk muat ulang), lalu hilang saat aplikasi ditutup (sessionStorage).
 */
export const HOME_VIEW_SESSION_KEY = 'rt40-home-view'
const listeners = new Set<() => void>()

function read(): ViewMode {
  try {
    return sessionStorage.getItem(HOME_VIEW_SESSION_KEY) === 'full' ? 'full' : 'compact'
  } catch {
    return 'compact'
  }
}

export function setHomeView(v: ViewMode) {
  try {
    sessionStorage.setItem(HOME_VIEW_SESSION_KEY, v)
  } catch {
    /* mode privat: tetap jalan di memori lewat listener */
  }
  listeners.forEach((l) => l())
  window.scrollTo({ top: 0 })
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useHomeView = (): ViewMode => useSyncExternalStore(subscribe, read, () => 'compact')
