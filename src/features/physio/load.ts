import { rhrCheckins } from '../../modules/checkin'
import { getActivePlan, pacesFrom } from '../../modules/plan'
import { EMPTY_PHYSIO, PHYSIO_KEY, resolveZones, type PhysioSettings } from '../../modules/physio'
import { getDb, getSetting } from '../../modules/storage'
import type { RunType } from '../../modules/storage/types'
import { classifyRun, paceReference } from '../../modules/streams'

/** Data dasar profil fisiologis: setelan, lari + rekaman + jenis, HR maks, LTHR, zona. */
export async function loadPhysioBase(today: string) {
  const db = getDb()
  const [activities, streams, active, settings] = await Promise.all([db.activities.toArray(), db.activityStreams.toArray(), getActivePlan(db), getSetting<PhysioSettings>(db, PHYSIO_KEY, EMPTY_PHYSIO)])
  const ref = paceReference(active ? pacesFrom(active.plan.start.ref) : null, activities, Date.now())
  const streamById = new Map(streams.map((s) => [s.activityId, s]))
  const types = new Map<string, RunType>()
  for (const a of activities) {
    const s = streamById.get(a.id)
    const t = a.runType?.type ?? (s ? classifyRun(s, ref).type : null)
    if (t) types.set(a.id, t)
  }
  const withStreams = activities.flatMap((a) => {
    const stream = streamById.get(a.id)
    return stream ? [{ activity: a, type: types.get(a.id) ?? null, stream }] : []
  })
  const s = { ...EMPTY_PHYSIO, ...settings }
  return { settings: s, activities, streams, streamById, types, withStreams, ...resolveZones(s, activities, withStreams, today, await rhrCheckins(db, today)) }
}
