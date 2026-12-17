import type { StudioDB } from '../storage/db'
import type { PlanWorkout, TrainingPlan } from '../storage/types'
import { generatePlan, type PlanInput } from './generate'

type Draft = ReturnType<typeof generatePlan>['workouts'][number]
const withIds = (planId: string, ws: Draft[], newId: () => string): PlanWorkout[] => ws.map((w) => ({ ...w, id: newId(), planId, status: 'planned' }))

/** Buat program baru (hanya satu program aktif: yang lama dihapus). */
export async function createPlan(db: StudioDB, input: PlanInput, ids: { newId: () => string; now: number }): Promise<TrainingPlan> {
  const plan: TrainingPlan = {
    id: ids.newId(),
    status: 'active',
    createdAt: ids.now,
    updatedAt: ids.now,
    startDate: input.today,
    races: input.races,
    settings: input.settings,
    start: input.start,
    evaluatedWeeks: [],
    holds: [],
  }
  const { workouts } = generatePlan(input)
  await db.transaction('rw', [db.trainingPlans, db.planWorkouts], async () => {
    await db.planWorkouts.clear()
    await db.trainingPlans.clear()
    await db.trainingPlans.add(plan)
    await db.planWorkouts.bulkAdd(withIds(plan.id, workouts, ids.newId))
  })
  return plan
}

/** Susun ulang mulai hari ini: workout sebelum hari ini (beserta statusnya) dipertahankan. */
export async function rebuildPlan(db: StudioDB, plan: TrainingPlan, input: PlanInput, ids: { newId: () => string; now: number; week: string }): Promise<void> {
  const { workouts } = generatePlan(input)
  await db.transaction('rw', [db.trainingPlans, db.planWorkouts], async () => {
    const future = await db.planWorkouts.where('planId').equals(plan.id).filter((w) => w.date >= input.today).primaryKeys()
    await db.planWorkouts.bulkDelete(future)
    await db.planWorkouts.bulkAdd(withIds(plan.id, workouts, ids.newId))
    await db.trainingPlans.put({
      ...plan,
      races: input.races,
      settings: input.settings,
      start: input.start,
      updatedAt: ids.now,
      evaluatedWeeks: plan.evaluatedWeeks.includes(ids.week) ? plan.evaluatedWeeks : [...plan.evaluatedWeeks, ids.week],
    })
  })
}

export async function getActivePlan(db: StudioDB): Promise<{ plan: TrainingPlan; workouts: PlanWorkout[] } | null> {
  const plan = (await db.trainingPlans.where('status').equals('active').sortBy('createdAt')).at(-1)
  if (!plan) return null
  const workouts = await db.planWorkouts.where('planId').equals(plan.id).sortBy('date')
  return { plan, workouts }
}

/** Simpan keputusan atas saran penyesuaian; null = batalkan (kembali ke rencana awal & saran muncul lagi). */
export async function setAdjustment(db: StudioDB, id: string, adjustment: PlanWorkout['adjustment'] | null): Promise<void> {
  const w = await db.planWorkouts.get(id)
  if (!w) return
  const { adjustment: _old, ...rest } = w
  void _old
  await db.planWorkouts.put(adjustment ? { ...rest, adjustment } : rest)
}

export async function setWorkoutStatus(db: StudioDB, id: string, status: PlanWorkout['status']): Promise<void> {
  await db.planWorkouts.update(id, { status })
}

export async function saveHold(db: StudioDB, plan: TrainingPlan, changed: PlanWorkout[]): Promise<void> {
  await db.transaction('rw', [db.trainingPlans, db.planWorkouts], async () => {
    await db.trainingPlans.put(plan)
    if (changed.length) await db.planWorkouts.bulkPut(changed)
  })
}

export async function deletePlan(db: StudioDB, id: string): Promise<void> {
  await db.transaction('rw', [db.trainingPlans, db.planWorkouts], async () => {
    await db.planWorkouts.where('planId').equals(id).delete()
    await db.trainingPlans.delete(id)
  })
}
