import { newId, type StudioDB } from '../storage/db'
import type { PerformanceJournalEntry } from '../storage/types'

/** Terbaru dulu. */
export async function listJournal(db: StudioDB): Promise<PerformanceJournalEntry[]> {
  const rows = await db.performanceJournal.toArray()
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
}

export async function saveJournal(db: StudioDB, value: Omit<PerformanceJournalEntry, 'id'>, id?: string): Promise<string> {
  const row = { ...value, id: id ?? newId() }
  await db.performanceJournal.put(row)
  return row.id
}

export async function deleteJournal(db: StudioDB, id: string): Promise<void> {
  await db.performanceJournal.delete(id)
}

export async function journalForSession(db: StudioDB, sessionId: string): Promise<PerformanceJournalEntry[]> {
  return db.performanceJournal.where('sessionId').equals(sessionId).toArray()
}
