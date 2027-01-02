import { useSyncExternalStore } from 'react'
import type { ViewMode } from '../../modules/ringkas'

/**
 * 15I: tampilan Beranda (Ringkas | Lengkap) hanya untuk sesi ini. Aplikasi selalu dibuka di Ringkas; pilihan Lengkap
 * bertahan saat kembali dari halaman lain (tombol kembali, selesai mengatur) dan muat ulang, lalu hilang saat aplikasi
 * ditutup (sessionStorage). 0.11.56: lewat menu Beranda atau geser antar-tab selalu mulai dari Ringkas (`openHomeTab`).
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

function save(v: ViewMode) {
  try {
    sessionStorage.setItem(HOME_VIEW_SESSION_KEY, v)
  } catch {
    /* mode privat: tetap jalan di memori lewat listener */
  }
  listeners.forEach((l) => l())
}

export function setHomeView(v: ViewMode) {
  save(v)
  window.scrollTo({ top: 0 })
}

/** 0.11.56: pindah ke Beranda lewat tab. Sudah di Beranda → sekalian ke atas; dari halaman lain router yang menggulir. */
export function openHomeTab(onHome: boolean) {
  save('compact')
  if (onHome) window.scrollTo({ top: 0 })
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useHomeView = (): ViewMode => useSyncExternalStore(subscribe, read, () => 'compact')
