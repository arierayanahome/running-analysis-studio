import type { StudioDB } from '../storage/db'
import type { Activity, ActivityStream } from '../storage/types'

export function getStream(db: StudioDB, activityId: string): Promise<ActivityStream | undefined> {
  return db.activityStreams.get(activityId)
}
/** id lari yang punya rekaman detail. */
export async function streamIds(db: StudioDB): Promise<Set<string>> {
  return new Set((await db.activityStreams.toCollection().primaryKeys()) as string[])
}
/** Pasangan lari + rekaman (untuk tren). */
export async function listStreamRuns(db: StudioDB): Promise<{ activity: Activity; stream: ActivityStream }[]> {
  const streams = await db.activityStreams.toArray()
  const acts = await db.activities.bulkGet(streams.map((s) => s.activityId))
  return streams.flatMap((stream, i) => (acts[i] ? [{ activity: acts[i]!, stream }] : []))
}
export async function deleteStream(db: StudioDB, activityId: string): Promise<void> {
  await db.activityStreams.delete(activityId)
}
