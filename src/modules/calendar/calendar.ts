/**
 * Kalender titik bulanan & total lari (Phase 9A).
 * Lari = hijau, badminton = biru, strength = merah; dua jenis sehari = titik terbelah.
 * Rencana (outline) hanya untuk hari ini & yang akan datang.
 * 0.11.54: rencana per jenis — lari & strength dari program aktif, badminton dari rencana badminton, istirahat = hari program tanpa sesi.
 */
import { isRestLike } from '../plan/effective'
import type { Activity, CrossSession, PlanWorkout, StrengthSession } from '../storage/types'
import { badmintonOn, type BadmintonPlan } from '../cross/badmintonPlan'
import type { DayIntensity, DayMark } from './intensity'
import { addDays, weekdayOf, isoOfMs } from '../../lib/dates'

export type DotKind = 'run' | 'badminton' | 'strength'
export type PlanKind = DotKind | 'rest'
export interface CalendarDay {
  date: string
  kinds: DotKind[]
  /** rencana yang belum dijalani (hari ini & ke depan); 'rest' hanya bila tidak ada rencana lain */
  plans: PlanKind[]
  /** ada latihan terjadwal yang belum dijalani */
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
  workouts: readonly (Pick<PlanWorkout, 'date' | 'status' | 'adjustment' | 'edit'> & Partial<Pick<PlanWorkout, 'id' | 'kind' | 'week'>>)[]
  /** sesi program yang sudah ada larinya, termasuk lari di hari sebelah (aturan Jadwal) */
  matches?: ReadonlyMap<string, unknown>
  badmintonPlan?: BadmintonPlan
  /** hari pertama program: hari sebelumnya bukan hari istirahat program */
  planStart?: string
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
  const weeks = new Set(input.workouts.map((w) => w.week).filter((w) => w !== undefined))
  const plansOf = (date: string, k: readonly DotKind[]): PlanKind[] => {
    if (date < today) return []
    const ws = input.workouts.filter((w) => w.date === date && !isRestLike(w))
    const kindOf = (w: (typeof ws)[number]): DotKind => (w.kind === 'strength' ? 'strength' : 'run')
    const open = new Set(ws.filter((w) => w.status !== 'skipped' && w.status !== 'done' && !(w.id && input.matches?.has(w.id))).map(kindOf))
    if (input.badmintonPlan && badmintonOn(input.badmintonPlan, date)) open.add('badminton')
    const plans = ORDER.filter((x) => open.has(x) && !k.includes(x))
    // istirahat: sama dengan Jadwal — hari di minggu program tanpa sesi sama sekali (atau sesinya dijadikan istirahat)
    return !plans.length && !k.length && !ws.length && weeks.has(addDays(date, -weekdayOf(date))) && date >= (input.planStart ?? '') ? ['rest'] : plans
  }
  const counts: Record<DotKind, number> = { run: 0, badminton: 0, strength: 0 }
  const marks: Record<DayMark, number> = { hard: 0, big: 0 }
  const days: CalendarDay[] = Array.from({ length: n }, (_, i) => {
    const date = `${ym}-${String(i + 1).padStart(2, '0')}`
    const k = ORDER.filter((x) => kinds.get(date)?.has(x))
    k.forEach((x) => counts[x]++)
    const mark = k.includes('run') ? (input.intensity?.get(date)?.mark ?? null) : null
    if (mark) marks[mark]++
    const plans = plansOf(date, k)
    return { date, kinds: k, plans, planned: plans.some((x) => x !== 'rest'), future: date > today, today: date === today, mark }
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
