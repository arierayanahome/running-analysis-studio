/** 12C: status program aktif (skor disiplin + progres) dari data lokal. Dipakai Jadwal, Beranda & Tanya AI. */
import { listActivities } from '../../modules/activities'
import { listCheckins } from '../../modules/checkin'
import { bestSegments } from '../../modules/insights'
import { estimateVdot } from '../../modules/physio'
import { disciplineSummary, getActivePlan, matchWorkouts, programProgress, type DisciplineSummary, type ProgramProgress } from '../../modules/plan'
import { getDb } from '../../modules/storage'
import type { PlanWorkout, TrainingPlan } from '../../modules/storage/types'
import { listStrength } from '../../modules/strength'
import { loadPhysioBase } from '../physio/load'

export interface ProgramStatus {
  plan: TrainingPlan
  workouts: PlanWorkout[]
  discipline: DisciplineSummary
  progress: ProgramProgress
}

/** withVdot: baca VDOT saat ini (lebih berat — hanya untuk halaman Program & Tanya AI). */
export async function loadProgramStatus(today: string, withVdot = false): Promise<ProgramStatus | null> {
  const db = getDb()
  const active = await getActivePlan(db)
  if (!active) return null
  const [activities, strength, checkins] = await Promise.all([listActivities(db), listStrength(db), listCheckins(db, active.plan.startDate)])
  const matches = matchWorkouts(active.workouts, activities, strength)
  const discipline = disciplineSummary({ workouts: active.workouts, activities, matches, checkins, today })
  let vdotNow: number | null = null
  if (withVdot) {
    try {
      const base = await loadPhysioBase(today)
      const runs = base.activities.filter((a) => a.date <= today)
      const v = estimateVdot({ activities: runs, types: base.types, segments: bestSegments(base.streams, Date.parse(`${today}T00:00:00Z`) - 42 * 86_400_000), asOf: today, maxHr: base.settings.maxHr, ageMax: base.settings.ageMax })
      vdotNow = v && v.confidence !== 'low' ? Math.round(v.value * 10) / 10 : null
    } catch {
      vdotNow = null
    }
  }
  const progress = programProgress({ plan: active.plan, workouts: active.workouts, discipline, today, vdotNow, checkins })
  return { plan: active.plan, workouts: active.workouts, discipline, progress }
}
