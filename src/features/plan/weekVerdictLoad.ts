/** 15P tahap 2: konteks penilaian mingguan — dimuat hanya bila minggu ini belum dinilai (sekali per minggu). */
import { listCheckins, rhrCheckins } from '../../modules/checkin'
import { computeLoads, rpeByDate } from '../../modules/load'
import { EMPTY_PHYSIO, PHYSIO_KEY, zoneContext, type PhysioSettings } from '../../modules/physio'
import type { PlanWorkout, StrengthSession, TrainingPlan } from '../../modules/storage/types'
import { evaluateWeek, type HoldResult } from '../../modules/plan'
import { getDb, getSetting } from '../../modules/storage'
import { addDays } from '../../lib/dates'
import { runTypes } from '../home/runTypes'
import { allStreams } from '../../modules/streams/repo'

export async function loadWeekVerdict(plan: TrainingPlan, workouts: readonly PlanWorkout[], strength: readonly StrengthSession[], today: string): Promise<HoldResult | null> {
  const db = getDb()
  const [checkins, all, streams, physioRaw, journal] = await Promise.all([
    listCheckins(db, addDays(today, -90)),
    db.activities.toArray(),
    allStreams(db),
    getSetting<PhysioSettings>(db, PHYSIO_KEY, EMPTY_PHYSIO),
    db.performanceJournal.toArray(),
  ])
  const activities = all.filter((a) => a.date <= today)
  const { types } = runTypes(activities, streams, { plan }, Date.now())
  const plainTypes = new Map([...types].map(([k, v]) => [k, v.type]))
  const zctx = zoneContext({ ...EMPTY_PHYSIO, ...physioRaw }, activities, streams, (id) => plainTypes.get(id) ?? null, today, await rhrCheckins(db, today))
  const rpe = rpeByDate(journal, activities)
  const loads = computeLoads(activities, { zones: zctx.zones, maxHr: zctx.maxHr.value, streams: zctx.streamMap, types: plainTypes, rpeByDate: rpe })
  const firstRun = activities.reduce<string | null>((m, a) => (m === null || a.date < m ? a.date : m), null)
  return evaluateWeek({ plan, workouts, activities, strength, checkins, rpe, loads, firstRun, today })
}
