/**
 * Paket L: peringatan masa taper menjelang lomba (Beranda). Hanya lomba bukan santai.
 * Lama taper: ≤ 6 km → 7 hari, ≤ 12 km → 10 hari, lebih jauh → 14 hari. Bila ada lomba lain yang baru lewat,
 * taper dimulai setelah masa pemulihannya ("pulih → taper mini"). Volume dibandingkan dengan rata-rata 4 minggu
 * sebelum taper; bukan resep, hanya pengingat dari data.
 */
import { addDays, daysBetween } from '../../lib/dates'
import { recoveryDays } from '../recovery/recovery'
import type { Activity, PlanRace, PlanWorkout } from '../storage/types'

export const taperDays = (km: number) => (km <= 6 ? 7 : km <= 12 ? 10 : 14)
/** Volume 7 hari terakhir di atas ini (× rata-rata) dianggap belum turun. */
export const TAPER_HIGH = 0.85
const HARD_RUN = new Set(['tempo', 'interval', 'fartlek', 'race', 'progression'])

export interface TaperDay {
  date: string
  label: string
  kind: 'rest' | 'easy' | 'hard' | 'race' | 'done'
}
export interface TaperStatus {
  raceId: string | null
  raceName: string
  daysLeft: number
  /** hari pertama taper */
  from: string
  weekKm: number
  /** rata-rata km/minggu 4 minggu sebelum taper; null = data kurang */
  baseKm: number | null
  /** penurunan (0–1) dibanding rata-rata; null = tidak bisa dihitung */
  drop: number | null
  warnings: string[]
  /** lomba lain yang baru lewat (taper mini) */
  after: { name: string; recoverUntil: string } | null
  days: TaperDay[]
}

export interface TaperInput {
  race: Pick<PlanRace, 'name' | 'date' | 'distanceKm' | 'goal'> & { id?: string }
  today: string
  activities: readonly Activity[]
  workouts: readonly PlanWorkout[]
  /** lomba yang sudah lewat (untuk pulih → taper mini) */
  pastRaces: readonly Pick<PlanRace, 'name' | 'date' | 'distanceKm' | 'goal'>[]
}

const sumKm = (acts: readonly Activity[], from: string, to: string) =>
  acts.filter((a) => a.date >= from && a.date <= to && a.sport !== 'trail-run' && a.distanceKm).reduce((s, a) => s + a.distanceKm!, 0)
const r1 = (v: number) => Math.round(v * 10) / 10

export function taperStatus(x: TaperInput): TaperStatus | null {
  const { race, today } = x
  if (race.goal === 'fun') return null
  const daysLeft = daysBetween(today, race.date)
  let from = addDays(race.date, -taperDays(race.distanceKm))
  let after: TaperStatus['after'] = null
  // lomba lain ≤ 21 hari sebelumnya → status tampil sejak sehari setelahnya: pulih dulu, lalu taper mini
  const prev = x.pastRaces.filter((p) => p.date < race.date && p.date >= addDays(race.date, -21)).sort((a, b) => b.date.localeCompare(a.date))[0]
  if (prev) {
    const until = addDays(prev.date, recoveryDays(prev.distanceKm, prev.goal === 'fun'))
    after = { name: prev.name, recoverUntil: until }
    if (addDays(until, 1) > from) from = addDays(until, 1) < race.date ? addDays(until, 1) : race.date
  }
  if (daysLeft < 0 || today < (after ? addDays(prev!.date, 1) : from)) return null
  const runs = x.activities.filter((a) => a.date <= today)
  const weekKm = r1(sumKm(runs, addDays(today, -6), today))
  const baseFrom = addDays(after ? prev!.date : from, -28)
  const baseTo = addDays(after ? prev!.date : from, -1)
  const baseRuns = runs.filter((a) => a.date >= baseFrom && a.date <= baseTo && a.distanceKm)
  const baseKm = baseRuns.length >= 3 ? r1(sumKm(runs, baseFrom, baseTo) / 4) : null
  const drop = baseKm ? Math.round((1 - weekKm / baseKm) * 100) / 100 : null
  const warnings: string[] = []
  const inTaper = today >= from
  if (inTaper && baseKm && daysLeft <= 7 && weekKm > baseKm * TAPER_HIGH)
    warnings.push(`7 hari terakhir ${weekKm.toLocaleString('id-ID')} km — ${drop! <= 0 ? 'belum turun' : `baru turun ${Math.round(drop! * 100)}%`} dari rata-rata ${baseKm.toLocaleString('id-ID')} km/minggu. Sisa hari cukup lari santai pendek.`)
  const hardPlan = x.workouts.filter((w) => w.date >= addDays(race.date, -2) && w.date < race.date && w.date >= today && w.kind === 'quality')
  if (hardPlan.length) warnings.push(`Ada sesi keras di H-${daysBetween(hardPlan[0]!.date, race.date)} (${hardPlan[0]!.title}) — 2 hari terakhir sebaiknya ringan.`)
  const hardDone = runs.filter((a) => a.date >= addDays(race.date, -2) && a.date < race.date && a.runType && HARD_RUN.has(a.runType.type))
  if (hardDone.length) warnings.push(`Lari keras ${daysBetween(hardDone[0]!.date, race.date) === 1 ? 'kemarin' : 'H-2'} — istirahatkan kaki sampai hari lomba.`)
  if (after && today <= after.recoverUntil) warnings.unshift(`Pulih dulu dari ${after.name} sampai ${after.recoverUntil.slice(8, 10)}/${after.recoverUntil.slice(5, 7)} — lalu taper mini sampai hari lomba.`)
  const days: TaperDay[] = []
  // maksimal 7 kotak, selalu berakhir di hari lomba
  const first = daysLeft > 6 ? addDays(race.date, -6) : today
  for (let i = 0; i <= Math.min(daysLeft, 6); i++) {
    const date = addDays(first, i)
    if (date === race.date) {
      days.push({ date, label: 'LOMBA', kind: 'race' })
      continue
    }
    const w = x.workouts.filter((w) => w.date === date && w.kind !== 'strength' && w.status !== 'skipped')[0]
    const done = runs.some((a) => a.date === date)
    if (date === today && done) days.push({ date, label: 'selesai', kind: 'done' })
    else if (!w) days.push({ date, label: x.workouts.length ? 'libur' : '', kind: 'rest' })
    else days.push({ date, label: w.distanceKm ? `${w.distanceKm.toLocaleString('id-ID')} km` : w.title.split(' ')[0]!.toLowerCase(), kind: w.kind === 'quality' ? 'hard' : 'easy' })
  }
  return { raceId: race.id ?? null, raceName: race.name, daysLeft, from, weekKm, baseKm, drop, warnings, after, days }
}
