/**
 * Tema tampilan (9B): Gelap (bawaan) · Terang · Ikuti sistem.
 * Setelan per perangkat di localStorage (dibaca skrip kecil di index.html sebelum React agar tidak berkedip);
 * tidak ikut cadangan JSON.
 */
import { useSyncExternalStore } from 'react'

export type ThemePref = 'dark' | 'light' | 'system'
export type Theme = 'dark' | 'light'
export const THEME_KEY = 'rt40-theme'
export const THEME_LABEL: Record<ThemePref, string> = { dark: 'Gelap', light: 'Terang', system: 'Ikuti sistem' }
/** Warna bar status Android (= --color-bg). */
export const THEME_BG: Record<Theme, string> = { dark: '#0a0d12', light: '#f2f4f7' }

const isPref = (v: unknown): v is ThemePref => v === 'dark' || v === 'light' || v === 'system'

export function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY)
    return isPref(v) ? v : 'dark'
  } catch {
    return 'dark'
  }
}

const systemLight = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches
export const resolveTheme = (pref: ThemePref, sysLight = systemLight()): Theme => (pref === 'system' ? (sysLight ? 'light' : 'dark') : pref)

export function applyTheme(pref: ThemePref = readPref()): Theme {
  const t = resolveTheme(pref)
  const el = document.documentElement
  if (t === 'light') el.dataset.theme = 'light'
  else delete el.dataset.theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_BG[t])
  return t
}

const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function setPref(pref: ThemePref) {
  try {
    localStorage.setItem(THEME_KEY, pref)
  } catch {
    /* mode privat: tetap diterapkan untuk sesi ini */
  }
  applyTheme(pref)
  emit()
}

/** Pasang sekali di main.tsx: ikuti perubahan mode sistem saat pilihan "Ikuti sistem". */
export function initTheme() {
  applyTheme()
  if (typeof matchMedia !== 'function') return
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    if (readPref() === 'system') {
      applyTheme('system')
      emit()
    }
  })
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export function useThemePref(): { pref: ThemePref; theme: Theme } {
  const pref = useSyncExternalStore(subscribe, readPref, () => 'dark' as ThemePref)
  const theme = useSyncExternalStore(subscribe, () => resolveTheme(readPref()), () => 'dark' as Theme)
  return { pref, theme }
}
