/**
 * 0.11.5 — satu dasar pace: pace Jadwal memakai prediksi 10K yang sama dengan Beranda/Prediksi.
 * Rumus & input sama dengan kotak prediksi Beranda (homeData → buildHome → raceTiles): jenis lari `runTypes`,
 * segmen 5/10 km 42 hari, HR maks setelan. Perubahan pertama menunggu "Pakai prediksi"; sesudahnya useAutoRepace
 * memperbarui otomatis bila prediksi bergeser ≥ REPACE_MIN_SEC. Keyakinan Rendah → dasar tidak diubah.
 */
import { bestSegments, paceBasisFrom, PACE_BASIS_KM, predict, type Prediction } from '../../modules/insights'
import { EMPTY_PHYSIO, PHYSIO_KEY, type PhysioSettings } from '../../modules/physio'
import { getActivePlan, pacesFrom, REPACE_MIN_SEC, repacePlan, saveHold, startFromFitness, type Repace } from '../../modules/plan'
import { getDb, getSetting } from '../../modules/storage'
import type { PlanStart, PlanWorkout, TrainingPlan } from '../../modules/storage/types'
import { summarizeFitness } from '../../modules/training/fitness'
import { runTypes } from '../home/runTypes'
import { allStreams } from '../../modules/streams/repo'

export interface PaceBasis {
  pred: Prediction
  /** acuan dari prediksi; null = keyakinan Rendah / belum bisa diprediksi */
  ref: PlanStart['ref']
}

export async function loadPaceBasis(today: string): Promise<PaceBasis> {
  const db = getDb()
  const [activities, streams, active, physio] = await Promise.all([db.activities.toArray(), allStreams(db), getActivePlan(db), getSetting<PhysioSettings>(db, PHYSIO_KEY, EMPTY_PHYSIO)])
  const { types } = runTypes(activities, streams, active, Date.now())
  const plain = new Map([...types].map(([k, v]) => [k, v.type]))
  const segments = bestSegments(streams, Date.parse(`${today}T00:00:00Z`) - 42 * 86_400_000)
  const pred = predict({ activities: activities.filter((a) => a.date <= today), types: plain, segments, asOf: today, maxHr: { ...EMPTY_PHYSIO, ...physio }.maxHr ?? null, distanceKm: PACE_BASIS_KM })
  return { pred, ref: paceBasisFrom(pred) }
}

/** Ada usulan "Samakan dengan prediksi 10K" yang belum dipilih (kartu usulan & tanda di baris Kelola program). */
export function hasPaceProposal(plan: TrainingPlan, ref: PlanStart['ref']): boolean {
  if (plan.paceMode) return false
  const a = pacesFrom(plan.start.ref)
  const b = pacesFrom(ref)
  return !!a && !!b && Math.abs(b.p10 - a.p10) >= REPACE_MIN_SEC
}

/** Pratinjau / hasil pergantian dasar pace (tanpa menyimpan). */
export function switchPace(plan: TrainingPlan, workouts: readonly PlanWorkout[], ref: PlanStart['ref'], mode: 'prediction' | 'ref', today: string, now = Date.now()): { plan: TrainingPlan; rp: Repace | null } {
  const rp = ref ? repacePlan(plan, workouts, ref, today, now, { force: true, source: mode }) : null
  const base = rp?.plan ?? (ref ? { ...plan, start: { ...plan.start, ref }, updatedAt: now } : plan)
  return { plan: { ...base, paceMode: mode }, rp }
}

/** Aksi di Jadwal — selalu membaca rencana & prediksi terbaru dari database. */
export async function paceAction(kind: 'apply' | 'keep' | 'back', today: string): Promise<void> {
  const db = getDb()
  const active = await getActivePlan(db)
  if (!active) return
  if (kind === 'keep') return saveHold(db, { ...active.plan, paceMode: 'ref', updatedAt: Date.now() }, [])
  const ref =
    kind === 'apply'
      ? (await loadPaceBasis(today)).ref
      : startFromFitness((await db.activities.count()) ? summarizeFitness(await db.activities.toArray(), today) : null).ref
  if (kind === 'apply' && !ref) return
  const { plan, rp } = switchPace(active.plan, active.workouts, ref, kind === 'apply' ? 'prediction' : 'ref', today)
  await saveHold(db, plan, rp?.changed ?? [])
}
