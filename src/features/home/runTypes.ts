import { getActivePlan, pacesFrom } from '../../modules/plan'
import type { StudioDB } from '../../modules/storage/db'
import type { Activity, ActivityStream, RunType } from '../../modules/storage/types'
import { classifyRun, paceReference, type RunClassification, type TypeSource } from '../../modules/streams'

type Active = Awaited<ReturnType<typeof getActivePlan>>

/** Jenis lari per aktivitas: yang dikonfirmasi pengguna, atau saran dari GPX. Dipakai Beranda & prediksi di menu Lari. */
export function runTypes(activities: readonly Activity[], streams: readonly ActivityStream[], active: Active, now: number) {
  const ref = paceReference(active ? pacesFrom(active.plan.start.ref) : null, [...activities], now)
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
  const [activities, streams, active] = await Promise.all([db.activities.toArray(), db.activityStreams.toArray(), getActivePlan(db)])
  return { activities, streams, active }
}
