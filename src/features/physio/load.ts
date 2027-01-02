import { readPhysio } from './readPhysio'
import { rhrCheckins } from '../../modules/checkin'
import { getActivePlan } from '../../modules/plan'
import { EMPTY_PHYSIO, resolveZones } from '../../modules/physio'
import { getDb } from '../../modules/storage'
import { plainRunTypes } from '../home/runTypes'
import { allStreams } from '../../modules/streams/repo'

/** Data dasar profil fisiologis: setelan, lari + rekaman + jenis, HR maks, LTHR, zona. */
export async function loadPhysioBase(today: string) {
  const db = getDb()
  const [activities, streams, active, settings] = await Promise.all([db.activities.toArray(), allStreams(db), getActivePlan(db), readPhysio(db)])
  const streamById = new Map(streams.map((s) => [s.activityId, s]))
  const types = plainRunTypes(activities, streams, active, Date.now())
  const withStreams = activities.flatMap((a) => {
    const stream = streamById.get(a.id)
    return stream ? [{ activity: a, type: types.get(a.id) ?? null, stream }] : []
  })
  const s = { ...EMPTY_PHYSIO, ...settings }
  return { settings: s, activities, streams, streamById, types, withStreams, ...resolveZones(s, activities, withStreams, today, await rhrCheckins(db, today)) }
}
