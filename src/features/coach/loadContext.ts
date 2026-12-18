/** Kumpulkan data lokal → ringkasan angka untuk Tanya AI (lihat modules/coach/context). */
import { localDate } from '../../modules/activities'
import { listCheckins } from '../../modules/checkin'
import { buildCoachContext, contextText, type TypeSource } from '../../modules/coach'
import { listCross } from '../../modules/cross'
import { bestSegments, predict } from '../../modules/insights'
import { acwr, computeLoads, rpeByDate } from '../../modules/load'
import { streamCadence } from '../../modules/metronome'
import { EMPTY_PHYSIO, PHYSIO_KEY, zoneContext, type PhysioSettings } from '../../modules/physio'
import { getActivePlan, pacesFrom } from '../../modules/plan'
import { readinessSummary } from '../../modules/readiness'
import { getDb, getSetting } from '../../modules/storage'
import type { RunType } from '../../modules/storage/types'
import { classifyRun, paceReference } from '../../modules/streams'
import { listStrength } from '../../modules/strength'
import { summarizeFitness } from '../../modules/training'

export async function loadCoachContext(now = Date.now()): Promise<string> {
  const db = getDb()
  const today = localDate(now)
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 20 * 86_400_000).toISOString().slice(0, 10)
  const [activities, streams, active, strength, checkins, physio, journal, cross] = await Promise.all([
    db.activities.toArray(),
    db.activityStreams.toArray(),
    getActivePlan(db),
    listStrength(db),
    listCheckins(db, since),
    getSetting<PhysioSettings>(db, PHYSIO_KEY, EMPTY_PHYSIO),
    db.performanceJournal.toArray(),
    listCross(db),
  ])
  const ref = paceReference(active ? pacesFrom(active.plan.start.ref) : null, activities, now)
  const byId = new Map(activities.map((a) => [a.id, a]))
  const types = new Map<string, { type: RunType; source: TypeSource }>()
  activities.forEach((a) => a.runType && types.set(a.id, { type: a.runType.type, source: 'confirmed' }))
  const cadence = new Map<string, number>()
  streams.forEach((s) => {
    const c = streamCadence(s)
    if (c !== null) cadence.set(s.activityId, c)
    const a = byId.get(s.activityId)
    if (a && !a.runType) types.set(a.id, { type: classifyRun(s, ref).type, source: 'suggested' })
  })
  const plainTypes = new Map([...types].map(([k, v]) => [k, v.type]))
  const zctx = zoneContext({ ...EMPTY_PHYSIO, ...physio }, activities, streams, (id) => plainTypes.get(id) ?? null, today)
  const loads = computeLoads(activities, { zones: zctx.zones, maxHr: zctx.maxHr.value, streams: zctx.streamMap, types: plainTypes, rpeByDate: rpeByDate(journal, activities) })
  const firstRun = activities.reduce<string | null>((m, a) => (m === null || a.date < m ? a.date : m), null)
  const runs = activities.filter((a) => a.date <= today)
  const segments = bestSegments(streams, Date.parse(`${today}T00:00:00Z`) - 42 * 86_400_000)
  const races = (active?.plan.races ?? []).filter((r) => r.date >= today)
  const predictions = races.filter((r) => r.goal !== 'fun').map((r) => ({ raceId: r.id, p: predict({ activities: runs, types: plainTypes, segments, asOf: today, distanceKm: r.distanceKm }) }))
  const ctx = buildCoachContext({
    today,
    activities,
    types,
    cadence,
    fitness: summarizeFitness(activities, today),
    load: activities.length ? acwr(loads, firstRun, today) : null,
    readiness: readinessSummary(checkins, today),
    checkins,
    races,
    predictions,
    workouts: active?.workouts ?? [],
    strength,
    cross,
  })
  return contextText(ctx)
}
