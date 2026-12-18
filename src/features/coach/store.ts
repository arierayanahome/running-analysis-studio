/** Store kecil (localStorage) untuk setelan, kunci, dan riwayat chat Tanya AI. */
import { useSyncExternalStore } from 'react'
import { CHAT_MAX, COACH_API_KEY, COACH_CHAT_KEY, COACH_KEY, coachReady, parseChat, parseCoach, type ChatMsg, type CoachSettings } from '../../modules/coach'

interface Snapshot {
  settings: CoachSettings
  hasKey: boolean
  ready: boolean
  chat: ChatMsg[]
}

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const write = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k)
    else localStorage.setItem(k, v)
  } catch {
    /* penyimpanan penuh/diblokir — abaikan */
  }
}

function snapshot(): Snapshot {
  const settings = parseCoach(read(COACH_KEY))
  const hasKey = !!read(COACH_API_KEY)
  return { settings, hasKey, ready: coachReady(settings, hasKey), chat: parseChat(read(COACH_CHAT_KEY)) }
}

let snap: Snapshot | null = null
const listeners = new Set<() => void>()
const emit = () => {
  snap = snapshot()
  listeners.forEach((l) => l())
}
const get = () => (snap ??= snapshot())
const subscribe = (l: () => void) => {
  listeners.add(l)
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key.startsWith('rt40-coach')) emit()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(l)
    window.removeEventListener('storage', onStorage)
  }
}

export const coachStore = {
  get,
  apiKey: (): string | null => read(COACH_API_KEY),
  setSettings(patch: Partial<CoachSettings>) {
    write(COACH_KEY, JSON.stringify({ ...get().settings, ...patch }))
    emit()
  },
  setKey(key: string | null) {
    write(COACH_API_KEY, key ? key.trim() : null)
    emit()
  },
  setChat(chat: ChatMsg[]) {
    write(COACH_CHAT_KEY, chat.length ? JSON.stringify(chat.slice(-CHAT_MAX)) : null)
    emit()
  },
  /** Matikan & hapus semuanya (kunci, setelan, riwayat) — dipakai "Hapus semua data". */
  clearAll() {
    ;[COACH_KEY, COACH_API_KEY, COACH_CHAT_KEY].forEach((k) => write(k, null))
    emit()
  },
}

export function useCoach(): Snapshot {
  return useSyncExternalStore(subscribe, get, get)
}
