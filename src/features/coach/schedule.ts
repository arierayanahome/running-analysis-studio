import type { ScheduleState } from '../../modules/coach'
import { listActivities } from '../../modules/activities'
import { effectiveStatus, getActivePlan, matchWorkouts } from '../../modules/plan'
import { getDb } from '../../modules/storage'
import { listStrength } from '../../modules/strength'

/** Jadwal aktif + sesi yang sudah selesai, untuk usulan Tanya AI. null = belum ada program. */
export async function loadSchedule(today: string): Promise<ScheduleState | null> {
  const db = getDb()
  const active = await getActivePlan(db)
  if (!active) return null
  const [activities, strength] = await Promise.all([listActivities(db), listStrength(db)])
  const matches = matchWorkouts(active.workouts, activities, strength)
  return { today, plan: active.plan, workouts: active.workouts, doneIds: new Set(active.workouts.filter((w) => effectiveStatus(w, matches.get(w.id), today) === 'done').map((w) => w.id)) }
}
