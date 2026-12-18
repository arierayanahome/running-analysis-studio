import { newId, type StudioDB } from '../storage/db'
import type { Checkup } from '../storage/types'
import { sortCheckups } from './checkup'

export type CheckupInput = Pick<Checkup, 'date' | 'place' | 'items' | 'doctorNotes'>

export async function listCheckups(db: StudioDB): Promise<Checkup[]> {
  return sortCheckups(await db.checkups.toArray())
}

export async function saveCheckup(db: StudioDB, input: CheckupInput, id: string | null, now = Date.now()): Promise<Checkup> {
  const prev = id ? await db.checkups.get(id) : undefined
  const row: Checkup = { ...input, id: prev?.id ?? newId(), createdAt: prev?.createdAt ?? now, updatedAt: now }
  await db.checkups.put(row)
  return row
}

export async function deleteCheckup(db: StudioDB, id: string): Promise<void> {
  await db.checkups.delete(id)
}
