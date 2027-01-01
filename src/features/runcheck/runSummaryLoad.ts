import { HEAT_PERSONAL_KEY, validHeatPersonal } from '../../modules/heat'
import { getActivePlan, runSummary, type RunSummary } from '../../modules/plan'
import { parseCondition } from '../../modules/runcheck'
import { getDb, getSetting } from '../../modules/storage'
import { listStrength } from '../../modules/strength'
import { loadPhysioBase } from '../physio/load'

/** 0.11.42: data ringkasan satu lari (selalu dihitung ulang, tidak disimpan). */
export async function loadRunSummary(id: string, today: string): Promise<RunSummary | null> {
  const db = getDb()
  const [base, active, strength, journal, personal] = await Promise.all([
    loadPhysioBase(today),
    getActivePlan(db),
    listStrength(db),
    db.performanceJournal.filter((e) => e.activityId === id).first(),
    getSetting<unknown>(db, HEAT_PERSONAL_KEY, {}),
  ])
  const activity = base.activities.find((a) => a.id === id)
  if (!activity) return null
  const z = base.zones
  return runSummary({
    activity,
    activities: base.activities,
    workouts: active?.workouts ?? [],
    strength,
    zones: z ? { bounds: z.bounds, reliable: z.method === 'lthr' || z.method === 'manual' || base.maxHr.source === 'manual' } : null,
    rpe: journal?.rpe ?? null,
    pain: parseCondition(journal?.bodyCondition ?? '').feel === 'pain',
    heatPersonal: validHeatPersonal(personal) ? personal : null,
    today,
  })
}
