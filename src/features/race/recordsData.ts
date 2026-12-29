import { getActivePlan } from '../../modules/plan'
import { pastRaceRuns, RACE_CALENDAR_KEY, RACE_PLANS_KEY, validCalendar, validRacePlans } from '../../modules/race'
import { personalRecords, type RecordsInput } from '../../modules/records'
import { getDb, getSetting } from '../../modules/storage'
import type { BestEffort } from '../../modules/streams/analyze'
import { analyzeStream } from '../../modules/streams'
import { allStreams } from '../../modules/streams/repo'

/** Paket L: bahan rekor pribadi — semua lari, segmen tercepat GPX, waktu resmi & lari lomba dari evaluasi lomba. */
export async function loadRecords(today: string) {
  const db = getDb()
  const [activities, streams, active, cal, plansRaw] = await Promise.all([db.activities.toArray(), allStreams(db), getActivePlan(db), getSetting<unknown>(db, RACE_CALENDAR_KEY, []), getSetting<unknown>(db, RACE_PLANS_KEY, {})])
  const bests = new Map<string, BestEffort[]>()
  for (const s of streams) bests.set(s.activityId, analyzeStream(s).best)
  const runs = pastRaceRuns(active?.plan.races ?? [], validCalendar(cal) ? cal : [], validRacePlans(plansRaw) ? plansRaw : {}, activities, today).filter((r) => r.activity && !r.state.dismissed)
  const official = new Map<string, { sec: number; km: number }>()
  const raceIds = new Set<string>()
  for (const r of runs) {
    raceIds.add(r.activity!.id)
    if (r.state.review?.officialSec) official.set(r.activity!.id, { sec: r.state.review.officialSec, km: r.race.distanceKm })
  }
  const input: RecordsInput = { activities, bests, official, raceIds, today }
  return { records: personalRecords(input), hasStreams: streams.length > 0 }
}
