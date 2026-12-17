/**
 * Navigasi geser antar-tab (logika murni, mudah diuji).
 *
 * Aturan agar tidak mengganggu scroll & gesture sistem Android:
 * - Geser harus dominan horizontal (|dx| ≥ 1.8 × |dy|) dan ≥ 64 px.
 * - Selesai dalam ≤ 700 ms (gesture, bukan seret pelan).
 * - Abaikan sentuhan yang dimulai ≤ 24 px dari tepi layar (gesture "kembali" Android).
 * - Elemen bertanda `data-no-swipe` (mis. timeline video di Phase 2) tidak memicu pindah tab.
 */
import { NAV_ORDER, type RouteName } from './router'

export interface SwipeSample {
  x: number
  y: number
  t: number
}

export const SWIPE = {
  minDistance: 64,
  dominance: 1.8,
  maxDuration: 700,
  edgeGuard: 24,
} as const

/** -1 = ke tab sebelumnya (geser ke kanan), 1 = ke tab berikutnya (geser ke kiri), 0 = bukan swipe. */
export function swipeDirection(start: SwipeSample, end: SwipeSample, viewportWidth: number): -1 | 0 | 1 {
  if (start.x <= SWIPE.edgeGuard || start.x >= viewportWidth - SWIPE.edgeGuard) return 0
  const dx = end.x - start.x
  const dy = end.y - start.y
  if (end.t - start.t > SWIPE.maxDuration) return 0
  if (Math.abs(dx) < SWIPE.minDistance) return 0
  if (Math.abs(dx) < SWIPE.dominance * Math.abs(dy)) return 0
  return dx < 0 ? 1 : -1
}

/** Tab tetangga sesuai urutan navigasi bawah; null di ujung (tidak berputar). */
export function neighborRoute(current: RouteName, dir: -1 | 1): RouteName | null {
  const i = NAV_ORDER.indexOf(current)
  if (i < 0) return null
  return NAV_ORDER[i + dir] ?? null
}
