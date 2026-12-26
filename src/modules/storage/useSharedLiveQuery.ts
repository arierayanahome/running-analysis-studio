import { useEffect, useSyncExternalStore } from 'react'
import { liveQuery } from 'dexie'
import { useRefreshEpoch } from '../../lib/today'

/**
 * Live query yang DIBAGI semua komponen dengan `name` sama, dan hasilnya disimpan.
 * Untuk perhitungan berat yang dipakai di banyak tempat atau di komponen yang sering dipasang ulang
 * (header dipasang ulang tiap pindah menu): komponen baru langsung memakai hasil terakhir, tanpa menghitung ulang.
 * Dihitung ulang hanya saat data terkait di IndexedDB berubah, `key` berubah (mis. tanggal), atau "Muat ulang".
 * Langganan dilepas 60 dtk setelah komponen terakhir yang memakainya hilang.
 */
interface Entry {
  key: string
  value: unknown
  ready: boolean
  sub: { unsubscribe(): void } | null
  users: number
  timer: ReturnType<typeof setTimeout> | undefined
  listeners: Set<() => void>
}
const entries = new Map<string, Entry>()
const RELEASE_MS = 60_000

function entryOf(name: string): Entry {
  let e = entries.get(name)
  if (!e) {
    e = { key: '', value: undefined, ready: false, sub: null, users: 0, timer: undefined, listeners: new Set() }
    entries.set(name, e)
  }
  return e
}

export function useSharedLiveQuery<T>(name: string, key: string, query: () => Promise<T>): T | null {
  const epoch = useRefreshEpoch()
  const full = `${key}|${epoch}`
  useEffect(() => {
    const e = entryOf(name)
    e.users++
    clearTimeout(e.timer)
    if (e.key !== full || !e.sub) {
      e.sub?.unsubscribe()
      e.key = full
      e.ready = false
      const emit = () => e.listeners.forEach((l) => l())
      e.sub = liveQuery(query).subscribe({
        next: (v) => {
          e.value = v
          e.ready = true
          emit()
        },
        error: () => {
          e.ready = false
          emit()
        },
      })
      emit()
    }
    return () => {
      e.users--
      if (e.users === 0)
        e.timer = setTimeout(() => {
          if (e.users > 0) return
          e.sub?.unsubscribe()
          e.sub = null
        }, RELEASE_MS)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, full])
  return useSyncExternalStore(
    (l) => {
      const e = entryOf(name)
      e.listeners.add(l)
      return () => e.listeners.delete(l)
    },
    () => {
      const e = entryOf(name)
      return e.ready && e.key === full ? (e.value as T) : null
    },
  )
}
