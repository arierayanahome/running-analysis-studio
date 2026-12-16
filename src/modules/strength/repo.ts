import type { StudioDB } from '../storage/db'
import type { StrengthSession } from '../storage/types'

export async function saveStrength(db: StudioDB, s: StrengthSession): Promise<void> {
  await db.strengthSessions.put(s)
}
export async function deleteStrength(db: StudioDB, id: string): Promise<void> {
  await db.strengthSessions.delete(id)
}
/** Semua sesi (berjalan & selesai), terbaru dulu. */
export function listStrength(db: StudioDB): Promise<StrengthSession[]> {
  return db.strengthSessions.orderBy('startedAt').reverse().toArray()
}
