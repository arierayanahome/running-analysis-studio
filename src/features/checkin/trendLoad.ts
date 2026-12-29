/** 15O: data kartu tren check-in pagi — check-in 180+67 hari & hari lari keras (aturan sama dengan kalender Beranda). */
import { dayIntensities } from '../../modules/calendar'
import { listCheckins, rhrCheckins } from '../../modules/checkin'
import { computeLoads, rpeByDate } from '../../modules/load'
import { EMPTY_PHYSIO, PHYSIO_KEY, zoneContext, type PhysioSettings } from '../../modules/physio'
import { getActivePlan } from '../../modules/plan'
import { getDb, getSetting } from '../../modules/storage'
import { addDays } from '../../lib/dates'
import { runTypes } from '../home/runTypes'
import { allStreams } from '../../modules/streams/repo'

export async function loadCheckinTrend(today: string) {
  const db = getDb()
  const [checkins, all, streams, active, physioRaw, journal] = await Promise.all([
    listCheckins(db, addDays(today, -260)),
    db.activities.toArray(),
    allStreams(db),
    getActivePlan(db),
    getSetting<PhysioSettings>(db, PHYSIO_KEY, EMPTY_PHYSIO),
    db.performanceJournal.toArray(),
  ])
  const activities = all.filter((a) => a.date <= today)
  const { types } = runTypes(activities, streams, active, Date.now())
  const plainTypes = new Map([...types].map(([k, v]) => [k, v.type]))
  const zctx = zoneContext({ ...EMPTY_PHYSIO, ...physioRaw }, activities, streams, (id) => plainTypes.get(id) ?? null, today, await rhrCheckins(db, today))
  const loads = computeLoads(activities, { zones: zctx.zones, maxHr: zctx.maxHr.value, streams: zctx.streamMap, types: plainTypes, rpeByDate: rpeByDate(journal, activities) })
  const marks = dayIntensities({ activities, types, zones: zctx.zones, maxHr: zctx.maxHr.value, reliable: zctx.reliable, streams: zctx.streamMap, loads, today })
  const hard = new Set([...marks].filter(([, d]) => d.mark === 'hard').map(([k]) => k))
  return { checkins: checkins.filter((c) => c.date <= today), hard }
}
