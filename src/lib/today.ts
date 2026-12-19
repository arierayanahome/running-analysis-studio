/**
 * 10P: satu sumber "hari ini" untuk seluruh app.
 *
 * PWA di Android sering tidak benar-benar ditutup — hanya tidur di background. Dulu tiap komponen
 * menyimpan tanggal sekali saat dipasang, sehingga setelah lewat tengah malam lari baru dianggap
 * "masa depan". Di sini tanggal dicek ulang saat app kembali terlihat/fokus, saat `pageshow`,
 * dan tepat setelah tengah malam bila app sedang terbuka.
 *
 * `refreshAll()` (tombol ↻) juga menaikkan `epoch`, yang ikut jadi dependensi `useLiveQuery`
 * sehingga semua query dimuat ulang walau datanya tidak berubah.
 */
import { useSyncExternalStore } from 'react'

/** Tanggal lokal perangkat (yyyy-mm-dd). */
export function localDay(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** ms sampai lewat tengah malam lokal berikutnya (+1 dtk). */
export function msToNextMidnight(ms: number): number {
  const d = new Date(ms)
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 1)
  return Math.max(1000, next.getTime() - ms)
}

let today = localDay(Date.now())
let epoch = 0
let refreshedAt: number | null = null
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

/** Cek ulang tanggal; true bila berganti. */
export function checkToday(): boolean {
  const t = localDay(Date.now())
  if (t === today) return false
  today = t
  emit()
  return true
}

/** Tombol refresh: cek tanggal + muat ulang semua query. */
export function refreshAll(): void {
  today = localDay(Date.now())
  epoch++
  refreshedAt = Date.now()
  emit()
}

let timer: ReturnType<typeof setTimeout> | null = null
function armMidnight() {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    checkToday()
    armMidnight()
  }, msToNextMidnight(Date.now()))
}

let started = false
function start() {
  if (started || typeof window === 'undefined') return
  started = true
  const onWake = () => {
    if (document.visibilityState === 'hidden') return
    checkToday()
    armMidnight() // timer bisa tertunda/ditahan saat app tidur
  }
  document.addEventListener('visibilitychange', onWake)
  window.addEventListener('focus', onWake)
  window.addEventListener('pageshow', onWake)
  armMidnight()
}

function subscribe(f: () => void) {
  start()
  subs.add(f)
  return () => subs.delete(f)
}

export const useToday = (): string => useSyncExternalStore(subscribe, () => today)
export const useRefreshEpoch = (): number => useSyncExternalStore(subscribe, () => epoch)
export const useRefreshedAt = (): number | null => useSyncExternalStore(subscribe, () => refreshedAt)
