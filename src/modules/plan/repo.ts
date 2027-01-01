import type { StudioDB } from '../storage/db'
import type { PlanWorkout, TrainingPlan, WorkoutSkip } from '../storage/types'
import { generatePlan, type PlanInput } from './generate'
import { planRemoveRace, stripAdded, type AddRacePlan } from './addRace'

type Draft = ReturnType<typeof generatePlan>['workouts'][number]
const withIds = (planId: string, ws: Draft[], newId: () => string): PlanWorkout[] => ws.map((w) => ({ ...w, id: newId(), planId, status: 'planned' }))

/**
 * Buat program baru (hanya satu program aktif).
 * 12B: program aktif lama diarsipkan (riwayat & status tetap tersimpan) atau dihapus; arsip lain tidak tersentuh.
 */
export async function createPlan(db: StudioDB, input: PlanInput, ids: { newId: () => string; now: number }, old: 'archive' | 'delete' = 'delete'): Promise<TrainingPlan> {
  const plan: TrainingPlan = {
    id: ids.newId(),
    status: 'active',
    createdAt: ids.now,
    updatedAt: ids.now,
    startDate: input.today,
    races: stripAdded(input.races),
    settings: input.settings,
    start: input.start,
    evaluatedWeeks: [],
    holds: [],
    ...(input.goal ? { goal: input.goal } : {}),
  }
  const { workouts } = generatePlan(input)
  await db.transaction('rw', [db.trainingPlans, db.planWorkouts], async () => {
    const active = await db.trainingPlans.where('status').equals('active').toArray()
    for (const p of active) {
      if (old === 'archive') await db.trainingPlans.put({ ...p, status: 'archived', archivedAt: ids.now, updatedAt: ids.now })
      else {
        await db.planWorkouts.where('planId').equals(p.id).delete()
        await db.trainingPlans.delete(p.id)
      }
    }
    await db.trainingPlans.add(plan)
    await db.planWorkouts.bulkAdd(withIds(plan.id, workouts, ids.newId))
  })
  return plan
}

/**
 * 0.11.37: sesi mulai hari ini yang tetap ada setelah susun ulang: yang sudah ditandai Selesai/Lewati, dan sesi tambahan pelari.
 * Selesai selalu menang atas sesi baru di hari & jenis yang sama (lari/strength). Lewati kalah dari lomba; tambahan hanya
 * mengisi hari yang tidak dipakai program baru. Keduanya hanya di minggu yang masih ada di program baru.
 */
function mergeKept(old: readonly PlanWorkout[], drafts: readonly Draft[]): { kept: PlanWorkout[]; fresh: Draft[] } {
  const slot = (w: Pick<PlanWorkout, 'date' | 'kind'>) => `${w.date}:${w.kind === 'strength' ? 's' : 'r'}`
  const weeks = new Set(drafts.map((w) => w.week))
  const races = new Set(drafts.filter((w) => w.kind === 'race').map(slot))
  const marked = old.filter((w) => w.status === 'done' || (w.status === 'skipped' && w.kind !== 'race' && weeks.has(w.week) && !races.has(slot(w))))
  const taken = new Set(marked.map(slot))
  const fresh = drafts.filter((w) => !taken.has(slot(w)))
  const busy = new Set([...taken, ...fresh.map(slot)])
  const extra = old.filter((w) => w.added && w.status === 'planned' && !w.edit?.rest && weeks.has(w.week) && !busy.has(slot(w)))
  const phase = new Map(drafts.map((w) => [w.week, w.phase]))
  return { kept: [...marked, ...extra].map((w) => ({ ...w, phase: phase.get(w.week) ?? w.phase })), fresh }
}

/** Susun ulang mulai hari ini: workout sebelum hari ini (beserta statusnya) dipertahankan, begitu juga catatan pelari (`mergeKept`). */
export async function rebuildPlan(db: StudioDB, plan: TrainingPlan, input: PlanInput, ids: { newId: () => string; now: number; week: string }): Promise<void> {
  const { workouts } = generatePlan(input)
  await db.transaction('rw', [db.trainingPlans, db.planWorkouts], async () => {
    const future = await db.planWorkouts.where('planId').equals(plan.id).filter((w) => w.date >= input.today).toArray()
    const { kept, fresh } = mergeKept(future, workouts)
    await db.planWorkouts.bulkDelete(future.map((w) => w.id))
    await db.planWorkouts.bulkAdd([...kept, ...withIds(plan.id, fresh, ids.newId)])
    await db.trainingPlans.put({
      ...plan,
      races: stripAdded(input.races),
      settings: input.settings,
      start: input.start,
      ...(input.goal ? { goal: input.goal } : {}),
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
  const w = await db.planWorkouts.get(id)
  if (!w) return
  const { skip: _skip, ...rest } = w
  void _skip
  await db.planWorkouts.put({ ...rest, status })
}

/** 15G: batalkan / izinkan lagi pencocokan otomatis sesi ini dengan lari di hari lain. */
export async function setNoAutoMatch(db: StudioDB, id: string, off: boolean): Promise<void> {
  const w = await db.planWorkouts.get(id)
  if (!w) return
  const { noAutoMatch: _old, ...rest } = w
  void _old
  await db.planWorkouts.put(off ? { ...rest, noAutoMatch: true } : rest)
}

/** Tandai sesi dilewati beserta alasannya. */
export async function skipWorkout(db: StudioDB, id: string, skip: WorkoutSkip): Promise<void> {
  const w = await db.planWorkouts.get(id)
  if (!w) return
  await db.planWorkouts.put({ ...w, status: 'skipped', skip })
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

/** 12B: program yang diarsipkan (terbaru dulu) beserta jumlah sesi selesai. */
export async function listArchivedPlans(db: StudioDB): Promise<{ plan: TrainingPlan; total: number; done: number; firstDate: string | null; lastDate: string | null }[]> {
  const plans = (await db.trainingPlans.where('status').equals('archived').toArray()).sort((a, b) => (b.archivedAt ?? b.updatedAt) - (a.archivedAt ?? a.updatedAt))
  return Promise.all(
    plans.map(async (plan) => {
      const ws = await db.planWorkouts.where('planId').equals(plan.id).sortBy('date')
      return { plan, total: ws.length, done: ws.filter((w) => w.status === 'done').length, firstDate: ws[0]?.date ?? null, lastDate: ws.at(-1)?.date ?? null }
    }),
  )
}

/** 12B: tukar tempat sesi strength (Rumah/Gym) beserta template setaranya. */
export async function setStrengthPlace(db: StudioDB, id: string, place: 'home' | 'gym', templateId: string): Promise<void> {
  await db.planWorkouts.update(id, { strengthPlace: place, strengthTemplateId: templateId })
}

/** 12A: simpan sesi yang diubah (satu atau beberapa sekaligus). */
export async function saveWorkouts(db: StudioDB, ws: readonly PlanWorkout[]): Promise<void> {
  if (ws.length) await db.planWorkouts.bulkPut([...ws])
}

/** 0.11.36: hapus sesi yang ditambahkan pelari. Sesi dari program tidak bisa dihapus lewat sini. */
export async function deleteAddedWorkout(db: StudioDB, id: string): Promise<void> {
  await db.planWorkouts.where('id').equals(id).and((w) => !!w.added).delete()
}

/** v0.10.56: simpan lomba tambahan — hanya minggu lomba yang berubah. */
export async function addRaceToPlan(db: StudioDB, plan: TrainingPlan, r: Extract<AddRacePlan, { ok: true }>, ids: { newId: () => string; now: number }): Promise<void> {
  await db.transaction('rw', [db.trainingPlans, db.planWorkouts], async () => {
    await db.planWorkouts.bulkDelete(r.removed.map((w) => w.id))
    await db.planWorkouts.add({ ...r.draft, id: ids.newId(), planId: plan.id, status: 'planned' })
    await db.trainingPlans.put({ ...plan, races: [...plan.races, r.race], updatedAt: ids.now })
  })
}

export async function removeRaceFromPlan(db: StudioDB, plan: TrainingPlan, r: Extract<ReturnType<typeof planRemoveRace>, { ok: true }>, now: number): Promise<void> {
  await db.transaction('rw', [db.trainingPlans, db.planWorkouts], async () => {
    await db.planWorkouts.bulkDelete(r.deleteIds)
    await db.planWorkouts.bulkPut(r.restore)
    await db.trainingPlans.put({ ...plan, races: r.races, updatedAt: now })
  })
}
