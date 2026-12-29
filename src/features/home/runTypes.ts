import { getActivePlan, pacesFrom } from '../../modules/plan'
import type { StudioDB } from '../../modules/storage/db'
import type { Activity, ActivityStream, PlanStart, RunType } from '../../modules/storage/types'
import { classifyRun, paceReference, type PaceRef, type RunClassification, type TypeSource } from '../../modules/streams'
import { allStreams } from '../../modules/streams/repo'

/** Cukup acuan pace program (getActivePlan, atau rencana yang sedang dihitung). */
type Active = { plan: { start: Pick<PlanStart, 'ref'> } } | null

/** Jenis lari per aktivitas: yang dikonfirmasi pengguna, atau saran dari GPX. Dipakai Beranda & prediksi di menu Lari. */
/**
 * Rapikan jenis lari (0.11.6): SATU acuan pace untuk menebak jenis lari di semua halaman — pace program
 * (`plan.start.ref`, ikut dasar pace) atau median pace 12 minggu bila tanpa program.
 */
export function runTypeRef(active: Active, activities: readonly Activity[], now: number): PaceRef | null {
  return paceReference(active ? pacesFrom(active.plan.start.ref) : null, [...activities], now)
}

/** Jenis lari satu aktivitas: konfirmasi pengguna, atau tebakan dari rekaman dengan acuan yang sama. */
export function runTypeOf(a: Pick<Activity, 'runType'>, stream: ActivityStream | null | undefined, ref: PaceRef | null): RunType | null {
  return a.runType?.type ?? (stream ? classifyRun(stream, ref).type : null)
}

/** Jenis lari saja (tanpa sumber) — untuk modul yang hanya butuh peta id → jenis. */
export function plainRunTypes(...args: Parameters<typeof runTypes>): Map<string, RunType> {
  return new Map([...runTypes(...args).types].map(([k, v]) => [k, v.type]))
}

/** `refActivities`: lari untuk acuan median pace bila daftar `activities` hanya sebagian (mis. satu rentang Rekap). */
export function runTypes(activities: readonly Activity[], streams: readonly ActivityStream[], active: Active, now: number, refActivities: readonly Activity[] = activities) {
  const ref = runTypeRef(active, refActivities, now)
  const byId = new Map(activities.map((a) => [a.id, a]))
  const types = new Map<string, { type: RunType; source: TypeSource }>()
  // 10L: saran app untuk tiap lari berekaman (juga yang sudah dikonfirmasi) — dipakai popup hari kalender
  const suggestions = new Map<string, { type: RunType; confidence: RunClassification['confidence'] }>()
  let pending = 0
  activities.forEach((a) => a.runType && types.set(a.id, { type: a.runType.type, source: 'confirmed' }))
  streams.forEach((s) => {
    const a = byId.get(s.activityId)
    if (!a) return
    const c = classifyRun(s, ref)
    suggestions.set(a.id, { type: c.type, confidence: c.confidence })
    if (a.runType) return
    pending++
    types.set(a.id, { type: c.type, source: 'suggested' })
  })
  return { types, pending, suggestions }
}

export async function loadRunBasics(db: StudioDB) {
  const [activities, streams, active] = await Promise.all([db.activities.toArray(), allStreams(db), getActivePlan(db)])
  return { activities, streams, active }
}
