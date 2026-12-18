import { newId, type StudioDB } from '../storage/db'
import type { Checkup, Injury, ParqRecord } from '../storage/types'
import { sortCheckups } from './checkup'
import { sortInjuries, type InjuryInput } from './injury'
import { sortParq } from './parq'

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

// ---------- PAR-Q+ (10B) ----------

export async function listParq(db: StudioDB): Promise<ParqRecord[]> {
  return sortParq(await db.parq.toArray())
}
export async function saveParq(db: StudioDB, date: string, answers: boolean[], now = Date.now()): Promise<ParqRecord> {
  const row: ParqRecord = { id: newId(), date, answers, createdAt: now }
  await db.parq.put(row)
  return row
}
export async function deleteParq(db: StudioDB, id: string): Promise<void> {
  await db.parq.delete(id)
}

// ---------- Riwayat cedera (10B) ----------

export async function listInjuries(db: StudioDB): Promise<Injury[]> {
  return sortInjuries(await db.injuries.toArray())
}
export async function saveInjury(db: StudioDB, input: InjuryInput, id: string | null, now = Date.now()): Promise<Injury> {
  const prev = id ? await db.injuries.get(id) : undefined
  const row: Injury = { ...input, id: prev?.id ?? newId(), createdAt: prev?.createdAt ?? now, updatedAt: now }
  await db.injuries.put(row)
  return row
}
export async function deleteInjury(db: StudioDB, id: string): Promise<void> {
  await db.injuries.delete(id)
}
