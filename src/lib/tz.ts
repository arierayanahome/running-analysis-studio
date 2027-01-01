/**
 * 11J: zona waktu aplikasi — satu sumber untuk "tanggal lokal" lari dan "hari ini".
 *
 * Dulu tanggal dihitung dari zona waktu yang dilaporkan browser. Di sebagian iPhone browser melaporkan
 * zona lain (mis. UTC), sehingga lari pagi sebelum 07:00 WIB tersimpan di tanggal kemarin dan kartu
 * "Latihan hari ini" kosong. Sekarang tanggal dihitung dengan zona Indonesia yang tetap (tanpa DST):
 * - `auto` (bawaan): zona HP bila HP melaporkan WIB/WITA/WIT, selain itu WIB
 * - `wib` / `wita` / `wit`: dipaksa
 * - `device`: ikuti zona HP apa adanya (mis. saat lari di luar negeri)
 * Setelan per HP (localStorage), tidak ikut file cadangan.
 */
import { useSyncExternalStore } from 'react'

export type TzPref = 'auto' | 'wib' | 'wita' | 'wit' | 'device'
export const TZ_KEY = 'rt40-tz'
export const TZ_ZONES = {
  wib: { label: 'WIB', offsetMin: 420 },
  wita: { label: 'WITA', offsetMin: 480 },
  wit: { label: 'WIT', offsetMin: 540 },
} as const
export type IdZone = keyof typeof TZ_ZONES
const PREFS: readonly TzPref[] = ['auto', 'wib', 'wita', 'wit', 'device']
const DAY = 86_400_000

const ID_IANA: Record<string, IdZone> = {
  'Asia/Jakarta': 'wib',
  'Asia/Pontianak': 'wib',
  'Asia/Makassar': 'wita',
  'Asia/Ujung_Pandang': 'wita',
  'Asia/Jayapura': 'wit',
}

/** Zona IANA yang dilaporkan browser (null bila tidak tersedia). */
export function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null
  } catch {
    return null
  }
}
export const idZoneOf = (iana: string | null): IdZone | null => (iana ? (ID_IANA[iana] ?? null) : null)

/** Zona yang dipakai: WIB/WITA/WIT, atau null = ikuti HP. */
export function resolveZone(pref: TzPref, deviceIana: string | null): IdZone | null {
  if (pref === 'device') return null
  if (pref === 'auto') return idZoneOf(deviceIana) ?? 'wib'
  return pref
}

const parsePref = (v: string | null): TzPref => (PREFS.includes(v as TzPref) ? (v as TzPref) : 'auto')
const readPref = (): TzPref => {
  try {
    return parsePref(typeof localStorage === 'undefined' ? null : localStorage.getItem(TZ_KEY))
  } catch {
    return 'auto'
  }
}

let pref: TzPref = readPref()
let offset: number | null = null
const recompute = () => {
  const z = resolveZone(pref, deviceTimeZone())
  offset = z ? TZ_ZONES[z].offsetMin : null
}
recompute()
const subs = new Set<() => void>()

export function getTzPref(): TzPref {
  return pref
}
export function setTzPref(p: TzPref): void {
  pref = parsePref(p)
  try {
    localStorage.setItem(TZ_KEY, pref)
  } catch {
    /* mode privat: tetap berlaku sampai app ditutup */
  }
  recompute()
  subs.forEach((f) => f())
}
/** Hanya untuk tes. */
export function _setOffsetForTest(min: number | null): void {
  offset = min
}

const p2 = (n: number) => String(n).padStart(2, '0')

/** Komponen jam "dinding" di zona aplikasi. */
export function wallParts(ms: number): { y: number; m: number; d: number; h: number; min: number } {
  if (offset === null) {
    const d = new Date(ms)
    return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), min: d.getMinutes() }
  }
  const d = new Date(ms + offset * 60_000)
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes() }
}

/** 0.11.41: kebalikan wallParts — tanggal + "HH:mm" di zona aplikasi → ms. */
export function wallToMs(date: string, time: string): number {
  return offset === null ? new Date(`${date}T${time}:00`).getTime() : Date.parse(`${date}T${time}:00Z`) - offset * 60_000
}

/** Tanggal (yyyy-mm-dd) di zona aplikasi. */
export function appDate(ms: number): string {
  const w = wallParts(ms)
  return `${w.y}-${p2(w.m)}-${p2(w.d)}`
}
export const appHour = (ms: number): number => wallParts(ms).h
/** Jam:menit di zona aplikasi, format Indonesia ("06.03"). */
export function appTime(ms: number): string {
  const w = wallParts(ms)
  return `${p2(w.h)}.${p2(w.min)}`
}

/** ms sampai lewat tengah malam berikutnya di zona aplikasi (+1 dtk). */
export function msToNextAppMidnight(ms: number): number {
  if (offset === null) {
    const d = new Date(ms)
    const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 1)
    return Math.max(1000, next.getTime() - ms)
  }
  const off = offset * 60_000
  const next = (Math.floor((ms + off) / DAY) + 1) * DAY - off + 1000
  return Math.max(1000, next - ms)
}

const subscribe = (f: () => void) => {
  subs.add(f)
  return () => subs.delete(f)
}
export const onTzChange = subscribe
export const useTzPref = (): TzPref => useSyncExternalStore(subscribe, () => pref)
