import { useSyncExternalStore } from 'react'

/**
 * Router hash minimal (tanpa dependency).
 * Hash routing dipilih karena aman untuk hosting statis & mode offline:
 * setiap rute tetap memuat index.html yang sama dari cache.
 */

export const ROUTES = ['dashboard', 'runs', 'training', 'history', 'analysis', 'settings', 'coach', 'health'] as const
export type RouteName = (typeof ROUTES)[number]

export interface Route {
  name: RouteName
  /** Segmen tambahan, mis. #/history/<id> -> ['<id>'] (dipakai Phase 5). */
  params: string[]
}

export function parseHash(hash: string): Route {
  let parts: string[]
  try {
    parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  } catch {
    // 0.11.27: tautan rusak (mis. "#runs/100%") dulu melempar URIError saat render → aplikasi gagal tampil
    return { name: 'dashboard', params: [] }
  }
  const [head, ...params] = parts
  // Tautan lama (sebelum Phase 7): #journal → tab Jurnal di halaman Latihan.
  if (head === 'journal') return { name: 'training', params: ['journal', ...params] }
  // Tautan lama (sebelum Phase 8): #training/runs/... → tab Lari sendiri.
  if (head === 'training' && params[0] === 'runs') return { name: 'runs', params: params.slice(1) }
  if (head && (ROUTES as readonly string[]).includes(head)) {
    return { name: head as RouteName, params }
  }
  return { name: 'dashboard', params: [] }
}

export function hrefFor(name: RouteName, ...params: string[]): string {
  // Format '#nama' (tanpa '/'): kompatibel dengan viewer pratinjau. parseHash tetap menerima '#/nama'.
  return `#${[name, ...params].map(encodeURIComponent).join('/')}`
}

export function navigate(name: RouteName, ...params: string[]): void {
  window.location.hash = hrefFor(name, ...params)
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

/** Urutan tab di navigasi bawah — dipakai geser antar-tab. Analisa & Setelan tidak ikut digeser. */
export const NAV_ORDER: readonly RouteName[] = ['dashboard', 'runs', 'training', 'history']

const getHash = () => window.location.hash

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getHash, () => '')
  return parseHash(hash)
}
