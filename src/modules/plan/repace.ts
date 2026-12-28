/**
 * Paket I (audit): pace di Jadwal mengikuti kebugaran terbaru.
 *
 * Dulu pace sesi dihitung SEKALI dari lari acuan saat program dibuat (`plan.start.ref`), jadi saat lari makin cepat
 * pace easy/tempo/interval tetap yang lama. Di sini lari acuan diganti bila ada bukti baru (lari acuan 12 minggu
 * yang lebih baru, atau acuan lama sudah lewat 12 minggu), lalu pace sesi MENDATANG digeser sebesar selisih pace
 * setara 10K. Yang tidak disentuh: sesi lampau / selesai / dilewati, sesi yang diubah manual (`edit`), sesi tanpa
 * pace (panduan effort/HR), dan pace yang berasal dari TARGET lomba (pace lomba & lomba ber-target).
 */
import type { PlanRace, PlanStart, PlanWorkout, TrainingPlan } from '../storage/types'
import { pacesFrom, planRaces, riegel } from './generate'
import { DAY_MS as DAY, dayMs as dms } from '../../lib/dates'

/** Selisih minimal (dtk/km pace setara 10K) supaya pace diperbarui — mencegah jadwal berubah-ubah kecil. */
export const REPACE_MIN_SEC = 3

export interface Repace {
  plan: TrainingPlan
  changed: PlanWorkout[]
  /** pace setara 10K lama → baru (dtk/km) */
  fromP10: number
  toP10: number
}

/** Lomba yang dituju sesi: lomba program terdekat pada/sesudah tanggal sesi. */
const raceFor = (races: readonly PlanRace[], date: string) => [...races].filter((r) => r.date >= date).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null

/** Apakah pace sesi ini berasal dari target lomba (bukan dari lari acuan)? */
function fromTarget(w: PlanWorkout, races: readonly PlanRace[]): boolean {
  if (w.kind !== 'race' && !(w.kind === 'quality' && w.title === 'Pace lomba')) return false
  return !!raceFor(races, w.date)?.targetSec
}

export function shouldRepace(oldRef: PlanStart['ref'], next: PlanStart['ref'], today: string): boolean {
  if (!oldRef || !next) return false
  if (next.date === oldRef.date && next.timeSec === oldRef.timeSec && next.distanceKm === oldRef.distanceKm) return false
  const stale = dms(today) - dms(oldRef.date) > 84 * DAY
  return next.date > oldRef.date || stale
}

/**
 * Hitung pembaruan pace. `next` = lari acuan terbaru (tercepat setara 10K dalam 12 minggu, lihat startFromFitness).
 * null bila tidak perlu (tanpa acuan lama, acuan sama, selisih < REPACE_MIN_SEC, atau tidak ada sesi yang berubah).
 */
export function repacePlan(
  plan: TrainingPlan,
  workouts: readonly PlanWorkout[],
  next: PlanStart['ref'],
  today: string,
  now = Date.now(),
  /** 0.11.5: force = lewati aturan "acuan lebih baru/basi" (dasar pace dari prediksi, atau kembali ke acuan lama); ambang 3 dtk/km tetap */
  opts: { force?: boolean; source?: 'prediction' | 'ref' } = {},
): Repace | null {
  const same = !!next && !!plan.start.ref && next.date === plan.start.ref.date && next.timeSec === plan.start.ref.timeSec && next.distanceKm === plan.start.ref.distanceKm
  if (opts.force ? same : !shouldRepace(plan.start.ref, next, today)) return null
  const a = pacesFrom(plan.start.ref)
  const b = pacesFrom(next)
  if (!a || !b) return null
  const delta = b.p10 - a.p10
  const ratio = riegel(next!.timeSec, next!.distanceKm, 10) / riegel(plan.start.ref!.timeSec, plan.start.ref!.distanceKm, 10)
  const races = planRaces({ races: plan.races, goal: plan.goal })
  const start: PlanStart = { ...plan.start, ref: next }
  if (Math.abs(delta) < REPACE_MIN_SEC) return null
  const changed: PlanWorkout[] = []
  for (const w of workouts) {
    if (w.planId !== plan.id || w.date < today || w.status !== 'planned' || w.edit || !w.paceSec || fromTarget(w, races)) continue
    // pace lomba tanpa target (Riegel dari acuan) diskalakan; pace dari tabel acuan (easy/tempo/interval/long) digeser
    const scaled = w.kind === 'race' || w.title === 'Pace lomba'
    const shift = (p: number) => Math.max(150, Math.min(900, scaled ? Math.round(p * ratio) : p + delta))
    const paceSec: [number, number] = [shift(w.paceSec[0]), shift(w.paceSec[1])]
    if (paceSec[0] !== w.paceSec[0] || paceSec[1] !== w.paceSec[1]) changed.push({ ...w, paceSec })
  }
  return { plan: { ...plan, start, updatedAt: now, repaced: { at: now, fromP10: a.p10, toP10: b.p10, refDate: next!.date, count: changed.length, ...(opts.source ? { source: opts.source } : {}) } }, changed, fromP10: a.p10, toP10: b.p10 }
}
