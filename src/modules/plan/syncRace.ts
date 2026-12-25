/**
 * Paket I (audit): Jadwal lomba ↔ program. Lomba yang sama (tanggal & jarak, lihat `sameRace`) ada di dua tempat;
 * dulu mengubah target/nama di Jadwal lomba tidak sampai ke program, padahal kartu "Lomba berikutnya" & halaman lomba
 * memakai data program. Di sini nama & target ikut ke lomba program, dan pace lomba di sesi mendatang dihitung ulang.
 * Tanggal & jarak lomba program TIDAK diubah dari sini (siklus latihan dibangun di sekitarnya) — form mengunci keduanya.
 */
import { sameRace } from '../race/calendar'
import type { CalendarRace } from '../race/calendar'
import type { PlanRace, PlanWorkout, TrainingPlan } from '../storage/types'
import { racePace } from './generate'

/** Lomba program yang sama dengan lomba Jadwal lomba ini (null bila tidak ada / program tidak aktif). */
export const linkedPlanRace = (plan: TrainingPlan | null | undefined, c: Pick<CalendarRace, 'date' | 'distanceKm'>): PlanRace | null =>
  plan?.races.find((r) => sameRace(r, c)) ?? null

/** Sesi yang pacenya mengikuti lomba ini: lomba itu sendiri & "Pace lomba" sebelum lomba itu (setelah lomba program sebelumnya). */
function raceSessions(plan: TrainingPlan, ws: readonly PlanWorkout[], race: PlanRace): PlanWorkout[] {
  const prev = plan.races.filter((r) => r.date < race.date).map((r) => r.date).sort().at(-1) ?? ''
  return ws.filter((w) => w.planId === plan.id && ((w.kind === 'race' && w.date === race.date) || (w.kind === 'quality' && w.title === 'Pace lomba' && w.date < race.date && w.date > prev)))
}

export interface RaceSync {
  plan: TrainingPlan
  changed: PlanWorkout[]
}

/** Terapkan nama & target lomba Jadwal lomba ke lomba program yang sama. null bila tidak ada yang berubah. */
export function syncPlanRace(plan: TrainingPlan, workouts: readonly PlanWorkout[], before: Pick<CalendarRace, 'date' | 'distanceKm'>, after: CalendarRace, today: string, now = Date.now()): RaceSync | null {
  const old = linkedPlanRace(plan, before)
  if (!old) return null
  const targetSec = after.targetSec ?? null
  if (old.name === after.name && (old.targetSec ?? null) === targetSec) return null
  const race: PlanRace = { ...old, name: after.name, targetSec, goal: old.goal === 'fun' && !targetSec ? 'fun' : targetSec ? 'pb' : old.goal }
  const changed: PlanWorkout[] = []
  if ((old.targetSec ?? null) !== targetSec) {
    const rp = racePace(race, plan.start.ref)
    for (const w of raceSessions(plan, workouts, race)) {
      if (w.date < today || w.status !== 'planned' || w.edit) continue
      const half = w.kind === 'race' ? (targetSec ? 10 : 2) : 3
      const paceSec: [number, number] | null = rp ? [rp - half, rp + half] : null
      if (JSON.stringify(paceSec) !== JSON.stringify(w.paceSec)) changed.push({ ...w, paceSec })
    }
  }
  return { plan: { ...plan, updatedAt: now, races: plan.races.map((r) => (r.id === old.id ? race : r)) }, changed }
}
