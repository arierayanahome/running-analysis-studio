import { computeLoads, rpeByDate } from '../../modules/load'
import { getActivePlan } from '../../modules/plan'
import { getDb } from '../../modules/storage'
import { listStrength } from '../../modules/strength'
import { loadPhysioBase } from '../physio/load'

/** Data beban latihan: beban per lari + strength + program (untuk minggu ringan & lomba). */
export async function loadTrainingLoad(today: string) {
  const db = getDb()
  const [base, journal, strength, active] = await Promise.all([loadPhysioBase(today), db.performanceJournal.toArray(), listStrength(db), getActivePlan(db)])
  const loads = computeLoads(base.activities, { zones: base.zones, maxHr: base.maxHr.value, streams: base.streamById, types: base.types, rpeByDate: rpeByDate(journal, base.activities) })
  const firstRun = base.activities.reduce<string | null>((m, a) => (m === null || a.date < m ? a.date : m), null)
  const nextRace = active?.plan.races.filter((r) => r.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
  return { loads, firstRun, strength, workouts: active?.workouts ?? null, nextRace, zones: base.zones }
}
