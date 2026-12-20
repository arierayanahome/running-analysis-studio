/**
 * 11N: baris "latihan berikutnya" di header Beranda — sesi hari ini yang belum selesai, atau sesi terdekat berikutnya.
 * Sesi yang disesuaikan jadi istirahat dilewati; penyesuaian lain memakai label hasil penyesuaian.
 */
import type { PlanWorkout } from '../storage/types'
import { adjustedLabel } from './adjust'
import { DAY_LONG } from './defaults'
import { dayOfWeek, daysBetween } from './generate'
import { effectiveStatus, type WorkoutMatch } from './track'

export interface NextUp {
  /** keadaan hari ini: ada sesi belum selesai / semua selesai / tidak ada sesi (istirahat) */
  today: 'pending' | 'done' | 'rest'
  /** label hari sesi berikutnya: Hari ini / Besok / Kamis / 3 Jan */
  day: string | null
  date: string | null
  /** sesi pada hari itu, mis. ["Easy run 6 km", "Strength"] */
  items: string[]
}

const fmt = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

export function workoutLabel(w: PlanWorkout): string {
  if (w.adjustment?.decision === 'applied') return adjustedLabel(w.adjustment)
  return w.distanceKm && !/\bkm\b/.test(w.title) ? `${w.title} ${fmt(w.distanceKm)} km` : w.title
}

function dayLabel(date: string, today: string): string {
  const n = daysBetween(today, date)
  if (n === 0) return 'Hari ini'
  if (n === 1) return 'Besok'
  if (n < 7) return DAY_LONG[dayOfWeek(date)]!
  return `${Number(date.slice(8, 10))} ${MON[Number(date.slice(5, 7)) - 1]}`
}

/** Null bila tidak ada program atau tidak ada sesi lagi. */
export function nextUp(workouts: readonly PlanWorkout[], matches: ReadonlyMap<string, WorkoutMatch>, today: string): NextUp | null {
  const open = (w: PlanWorkout) => effectiveStatus(w, matches.get(w.id), today) === 'planned'
  const todays = workouts.filter((w) => w.date === today && !(w.adjustment?.decision === 'applied' && w.adjustment.to === 'rest') && !w.edit?.rest)
  const pendingToday = todays.filter(open)
  const state: NextUp['today'] = pendingToday.length ? 'pending' : todays.length ? 'done' : 'rest'
  const first = pendingToday[0] ?? [...workouts].filter((w) => w.date > today && open(w) && !(w.adjustment?.decision === 'applied' && w.adjustment.to === 'rest') && !w.edit?.rest).sort((a, b) => a.date.localeCompare(b.date))[0]
  if (!first) return workouts.some((w) => w.date >= today) || todays.length ? { today: state, day: null, date: null, items: [] } : null
  const same = (first.date === today ? pendingToday : workouts.filter((w) => w.date === first.date && open(w))).slice().sort((a, b) => Number(a.kind === 'strength') - Number(b.kind === 'strength'))
  return { today: state, day: dayLabel(first.date, today), date: first.date, items: same.map(workoutLabel) }
}
