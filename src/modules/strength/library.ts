/**
 * Paket M: Library latihan berbentuk kartu — filter alat & level, favorit, "terakhir dikerjakan",
 * dan tanda "di template" hanya untuk template yang pernah dipakai.
 */
import type { StrengthSession } from '../storage/types'
import type { PoseKey } from './poses'
import { PREVENTION_TEMPLATES, TEMPLATES } from './templates'
import type { Equipment, Exercise, ExerciseGroup } from './types'

/** Setelan: favorit & filter alat Library (ikut backup). */
export const STRENGTH_LIBRARY_KEY = 'strengthLibrary'
export type LibEquip = 'all' | 'none' | 'band' | 'dumbbell' | 'barbell' | 'bench'
export const LIB_EQUIPS: readonly LibEquip[] = ['all', 'none', 'band', 'dumbbell', 'barbell', 'bench']
export const LIB_EQUIP_LABEL: Record<LibEquip, string> = { all: 'Semua', none: 'Tanpa alat', band: 'Band', dumbbell: 'Dumbel', barbell: 'Barbel', bench: 'Bangku' }
export const EQUIP_SHORT: Record<Equipment, string> = { none: 'Tanpa alat', dumbbell: 'Dumbel', barbell: 'Barbel', band: 'Band', plate: 'Plate', bench: 'Bangku' }
export const FAVORITES_MAX = 30

export interface LibraryPrefs {
  favorites: string[]
  equip: LibEquip
}
export const EMPTY_LIBRARY: LibraryPrefs = { favorites: [], equip: 'all' }

export function validLibraryPrefs(v: unknown): v is LibraryPrefs {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return Array.isArray(o.favorites) && o.favorites.length <= FAVORITES_MAX && o.favorites.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 60) && LIB_EQUIPS.includes(o.equip as LibEquip)
}

export function toggleFavorite(p: LibraryPrefs, id: string): LibraryPrefs {
  const has = p.favorites.includes(id)
  return { ...p, favorites: has ? p.favorites.filter((x) => x !== id) : [id, ...p.favorites].slice(0, FAVORITES_MAX) }
}

/** Gabung favorit dari backup (favorit perangkat duluan, tanpa dobel); filter perangkat dipertahankan. */
export function mergeLibraryPrefs(cur: LibraryPrefs, file: LibraryPrefs): LibraryPrefs {
  return { equip: cur.equip, favorites: [...new Set([...cur.favorites, ...file.favorites])].slice(0, FAVORITES_MAX) }
}

/** Gambar mewakili tiap kategori di kotak kategori. */
export const GROUP_POSE: Record<ExerciseGroup, PoseKey> = { 'hip-leg': 'squat', 'calf-foot': 'calf', core: 'plank', 'upper-push': 'pushup', 'upper-pull': 'row', mobility: 'rocker' }

export const matchesEquip = (e: Exercise, eq: LibEquip) => (eq === 'all' ? true : eq === 'none' ? e.needs.length === 0 : e.needs.includes(eq))

export interface LibraryFilter {
  term: string
  equip: LibEquip
  level: 0 | 1 | 2 | 3
}
export const isFiltered = (f: LibraryFilter) => f.term.trim() !== '' || f.equip !== 'all' || f.level !== 0

export function filterExercises(list: readonly Exercise[], f: LibraryFilter): Exercise[] {
  const t = f.term.trim().toLowerCase()
  return list.filter((e) => (!t || `${e.name} ${e.muscles}`.toLowerCase().includes(t)) && matchesEquip(e, f.equip) && (!f.level || e.level === f.level))
}

export interface ExerciseUse {
  /** tanggal terakhir dikerjakan (sesi selesai, minimal 1 set selesai) */
  last: string | null
  /** ada di template yang pernah dipakai */
  inUsedTemplate: boolean
}

export function exerciseUse(history: readonly StrengthSession[]): Map<string, ExerciseUse> {
  const used = new Set(history.map((s) => s.templateId).filter((x): x is string => !!x))
  const inTpl = new Set([...TEMPLATES, ...PREVENTION_TEMPLATES].filter((t) => used.has(t.id)).flatMap((t) => t.items.map((i) => i.exerciseId)))
  const m = new Map<string, ExerciseUse>()
  for (const id of inTpl) m.set(id, { last: null, inUsedTemplate: true })
  for (const s of history) {
    if (s.finishedAt === null) continue
    for (const en of s.entries) {
      if (!en.sets.some((x) => x.done)) continue
      const cur = m.get(en.exerciseId) ?? { last: null, inUsedTemplate: false }
      if (!cur.last || s.date > cur.last) m.set(en.exerciseId, { ...cur, last: s.date })
    }
  }
  return m
}

/** "hari ini" · "kemarin" · "3 hari lalu" · "2 minggu lalu" · "3 bulan lalu". */
export function lastDoneText(date: string, today: string): string {
  const d = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000)
  if (d <= 0) return 'hari ini'
  if (d === 1) return 'kemarin'
  if (d < 7) return `${d} hari lalu`
  if (d < 14) return 'minggu lalu'
  if (d < 60) return `${Math.floor(d / 7)} minggu lalu`
  return `${Math.floor(d / 30)} bulan lalu`
}
