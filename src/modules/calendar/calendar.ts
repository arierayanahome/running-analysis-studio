/**
 * Kalender titik bulanan & total lari (Phase 9A).
 * Lari = hijau, badminton = biru, strength = merah; dua jenis sehari = titik terbelah.
 * Rencana (outline) hanya untuk hari ini & yang akan datang dari program aktif.
 */
import { isRestLike } from '../plan/effective'
import type { Activity, CrossSession, PlanWorkout, StrengthSession } from '../storage/types'
import type { DayIntensity, DayMark } from './intensity'
import { weekdayOf, isoOfMs } from '../../lib/dates'

export type DotKind = 'run' | 'badminton' | 'strength'
export interface CalendarDay {
  date: string
  kinds: DotKind[]
  /** ada latihan terjadwal (program aktif) dan belum ada aktivitas */
  planned: boolean
  future: boolean
  today: boolean
  /** Phase 9D: tanda keras / beban besar (hanya hari dengan lari) */
  mark: DayMark | null
}
export interface MonthCalendar {
  ym: string
  /** kotak kosong sebelum tanggal 1 (minggu mulai Senin) */
  lead: number
  days: CalendarDay[]
  counts: Record<DotKind, number>
  marks: Record<DayMark, number>
}
export interface CalendarInput {
  activities: readonly Pick<Activity, 'date'>[]
  strength: readonly Pick<StrengthSession, 'date' | 'finishedAt'>[]
  cross: readonly Pick<CrossSession, 'date'>[]
  workouts: readonly Pick<PlanWorkout, 'date' | 'status' | 'adjustment' | 'edit'>[]
  /** Phase 9D (opsional) */
  intensity?: ReadonlyMap<string, DayIntensity>
}

const ORDER: DotKind[] = ['run', 'badminton', 'strength']

export const shiftMonth = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

export function monthCalendar(ym: string, input: CalendarInput, today: string): MonthCalendar {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const lead = weekdayOf(isoOfMs(Date.UTC(y, m - 1, 1)))
  const kinds = new Map<string, Set<DotKind>>()
  const add = (date: string, k: DotKind) => {
    if (!date.startsWith(ym)) return
    const s = kinds.get(date) ?? new Set<DotKind>()
    s.add(k)
    kinds.set(date, s)
  }
  input.activities.forEach((a) => add(a.date, 'run'))
  input.cross.forEach((c) => add(c.date, 'badminton'))
  input.strength.forEach((s) => s.finishedAt !== null && add(s.date, 'strength'))
  const plannedDates = new Set(input.workouts.filter((w) => w.date >= today && w.status !== 'skipped' && !isRestLike(w)).map((w) => w.date))
  const counts: Record<DotKind, number> = { run: 0, badminton: 0, strength: 0 }
  const marks: Record<DayMark, number> = { hard: 0, big: 0 }
  const days: CalendarDay[] = Array.from({ length: n }, (_, i) => {
    const date = `${ym}-${String(i + 1).padStart(2, '0')}`
    const k = ORDER.filter((x) => kinds.get(date)?.has(x))
    k.forEach((x) => counts[x]++)
    const mark = k.includes('run') ? (input.intensity?.get(date)?.mark ?? null) : null
    if (mark) marks[mark]++
    return { date, kinds: k, planned: k.length === 0 && plannedDates.has(date), future: date > today, today: date === today, mark }
  })
  return { ym, lead, days, counts, marks }
}

/** Total semua lari yang tersimpan: hari unik, km, tahun data pertama. */
export function runTotals(activities: readonly Pick<Activity, 'date' | 'distanceKm'>[]): { days: number; km: number; since: string | null } {
  if (!activities.length) return { days: 0, km: 0, since: null }
  // audit 15L: hari lari = hari dengan lari berjarak (sama dengan Rekap & Widget)
  const days = new Set(activities.filter((a) => (a.distanceKm ?? 0) > 0).map((a) => a.date)).size
  const km = Math.round(activities.reduce((s, a) => s + (a.distanceKm ?? 0), 0) * 10) / 10
  const since = activities.reduce((m, a) => (a.date < m ? a.date : m), activities[0]!.date).slice(0, 4)
  return { days, km, since }
}
