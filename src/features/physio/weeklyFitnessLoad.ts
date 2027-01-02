import { readPhysio } from './readPhysio'
import { DAY_MS, addDays, dayMs } from '../../lib/dates'
import { appHour } from '../../lib/tz'
import { rhrCheckins } from '../../modules/checkin'
import { bestSegments } from '../../modules/insights'
import { EMPTY_PHYSIO, estimateHrVo2, estimateVdot, recapSunday, recapSundays, weeklyFitness, zoneContext, type WeeklyFitness } from '../../modules/physio'
import { getActivePlan } from '../../modules/plan'
import { getDb } from '../../modules/storage'
import { analyzeStream, RUN_TYPE_LABEL } from '../../modules/streams'
import { channelsOf } from '../../modules/streams/channels'
import { allStreams } from '../../modules/streams/repo'
import { runTypes } from '../home/runTypes'

export type WeeklyFitnessData = WeeklyFitness & { sundayRun: { km: number; label: string } | null }

/** 0.11.46: memakai fungsi yang sama dengan Ringkasan progres, tetapi datanya berhenti di hari Minggu rekap. */
export async function loadWeeklyFitness(today: string): Promise<WeeklyFitnessData | null> {
  const db = getDb()
  const [all, streams, active, physioRaw] = await Promise.all([db.activities.toArray(), allStreams(db), getActivePlan(db), readPhysio(db)])
  const isRun = (a: { distanceKm: number | null }) => (a.distanceKm ?? 0) > 0
  const sunday = recapSunday(today, appHour(Date.now()), all.some((a) => a.date === today && isRun(a)))
  const sundays = recapSundays(sunday)
  const activities = all.filter((a) => a.date <= sunday)
  const physio = { ...EMPTY_PHYSIO, ...physioRaw }
  const { types } = runTypes(activities, streams, active, Date.now())
  const plain = new Map([...types].map(([k, v]) => [k, v.type]))
  const zctx = zoneContext(physio, activities, streams, (id) => plain.get(id) ?? null, sunday, await rhrCheckins(db, sunday))
  const from = addDays(sundays[0]!, -42)
  const pin = { activities, types: plain, segments: bestSegments(streams, dayMs(from) - DAY_MS), maxHr: physio.maxHr, ageMax: physio.ageMax }
  const byId = new Map(activities.map((a) => [a.id, a]))
  const an = streams.flatMap((s) => {
    const a = byId.get(s.activityId)
    return a && channelsOf(s).hr && a.date >= from ? [{ activity: a, type: plain.get(a.id) ?? null, an: analyzeStream(s) }] : []
  })
  const r = weeklyFitness(
    sunday,
    today,
    sundays.map((d) => estimateVdot({ ...pin, asOf: d })),
    sundays.map((d) => estimateHrVo2(an, zctx.maxHr, zctx.restHr.value, d)),
  )
  if (!r) return null
  const run = activities.filter((a) => a.date === sunday && isRun(a)).sort((a, b) => b.distanceKm! - a.distanceKm!)[0]
  const type = run && plain.get(run.id)
  return { ...r, sundayRun: run ? { km: run.distanceKm!, label: type ? RUN_TYPE_LABEL[type].toLowerCase() : 'lari' } : null }
}
