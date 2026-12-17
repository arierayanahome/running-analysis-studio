/**
 * Sepatu & km pemakaian (Phase 9 tahap 7C).
 * Km = km awal + jarak lari yang terhubung. Lari tanpa pilihan manual → sepatu default bila tanggalnya ≥ mulai dipakai.
 */
import { newId, type StudioDB } from '../storage/db'
import type { Activity, Shoe } from '../storage/types'

export const DEFAULT_LIMIT_KM = 700
/** Batas tampil pengingat (85% dari batas). */
export const WARN_RATIO = 0.85

export function shoeFor(a: Pick<Activity, 'shoeId' | 'date'>, shoes: readonly Shoe[]): Shoe | null {
  if (a.shoeId !== undefined) return a.shoeId === null ? null : (shoes.find((s) => s.id === a.shoeId) ?? null)
  const d = shoes.find((s) => s.isDefault && !s.retired)
  return d && a.date >= d.startDate ? d : null
}

export interface ShoeTotal {
  shoe: Shoe
  runs: number
  runKm: number
  totalKm: number
  /** totalKm / limitKm */
  ratio: number
  lastRun: string | null
}

const r1 = (v: number) => Math.round(v * 10) / 10

export function shoeTotals(shoes: readonly Shoe[], activities: readonly Activity[]): ShoeTotal[] {
  const acc = new Map(shoes.map((s) => [s.id, { runs: 0, km: 0, last: null as string | null }]))
  for (const a of activities) {
    const s = shoeFor(a, shoes)
    if (!s) continue
    const e = acc.get(s.id)!
    e.runs++
    e.km += a.distanceKm ?? 0
    if (!e.last || a.date > e.last) e.last = a.date
  }
  return shoes
    .map((shoe) => {
      const e = acc.get(shoe.id)!
      const totalKm = r1(shoe.startKm + e.km)
      return { shoe, runs: e.runs, runKm: r1(e.km), totalKm, ratio: shoe.limitKm > 0 ? totalKm / shoe.limitKm : 0, lastRun: e.last }
    })
    .sort((a, b) => Number(a.shoe.retired) - Number(b.shoe.retired) || Number(b.shoe.isDefault) - Number(a.shoe.isDefault) || b.totalKm - a.totalKm)
}

// ---------- Form ----------

export interface ShoeForm {
  name: string
  startDate: string
  startKm: string
  limitKm: string
  isDefault: boolean
}

export const emptyShoe = (today: string, first: boolean): ShoeForm => ({ name: '', startDate: today, startKm: '0', limitKm: String(DEFAULT_LIMIT_KM), isDefault: first })
export const toShoeForm = (s: Shoe): ShoeForm => ({ name: s.name, startDate: s.startDate, startKm: String(s.startKm), limitKm: String(s.limitKm), isDefault: s.isDefault })

type ShoeErrors = Partial<Record<'name' | 'startDate' | 'startKm' | 'limitKm', string>>
export function validateShoe(f: ShoeForm): { value: Pick<Shoe, 'name' | 'startDate' | 'startKm' | 'limitKm' | 'isDefault'> } | { errors: ShoeErrors } {
  const e: ShoeErrors = {}
  const name = f.name.trim()
  if (!name || name.length > 40) e.name = 'Nama 1–40 karakter.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.startDate)) e.startDate = 'Tanggal tidak valid.'
  const num = (v: string) => Number(v.trim().replace(',', '.'))
  const startKm = num(f.startKm || '0')
  const limitKm = num(f.limitKm)
  if (!Number.isFinite(startKm) || startKm < 0 || startKm > 5000) e.startKm = 'Km awal 0–5000.'
  if (!Number.isFinite(limitKm) || limitKm < 100 || limitKm > 5000) e.limitKm = 'Batas 100–5000 km.'
  if (Object.keys(e).length) return { errors: e }
  return { value: { name, startDate: f.startDate, startKm: r1(startKm), limitKm: Math.round(limitKm), isDefault: f.isDefault } }
}

export function validShoeRow(v: unknown): v is Shoe {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const s = v as Record<string, unknown>
  return (
    typeof s.id === 'string' &&
    /^[0-9a-zA-Z-]{8,64}$/.test(s.id) &&
    typeof s.name === 'string' &&
    s.name.length > 0 &&
    s.name.length <= 40 &&
    typeof s.startDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(s.startDate) &&
    typeof s.startKm === 'number' &&
    s.startKm >= 0 &&
    typeof s.limitKm === 'number' &&
    s.limitKm > 0 &&
    typeof s.isDefault === 'boolean' &&
    typeof s.retired === 'boolean' &&
    typeof s.createdAt === 'number'
  )
}

// ---------- Repo ----------

export async function listShoes(db: StudioDB): Promise<Shoe[]> {
  return db.shoes.toArray()
}

/** Simpan sepatu; menjadikannya default mencabut default sepatu lain. */
export async function saveShoe(db: StudioDB, value: Pick<Shoe, 'name' | 'startDate' | 'startKm' | 'limitKm' | 'isDefault'>, id?: string, now = Date.now()): Promise<Shoe> {
  return db.transaction('rw', db.shoes, async () => {
    const prev = id ? await db.shoes.get(id) : undefined
    const row: Shoe = { id: prev?.id ?? newId(), retired: prev?.retired ?? false, createdAt: prev?.createdAt ?? now, ...value }
    if (row.isDefault) {
      row.retired = false
      await db.shoes.toCollection().modify((s) => {
        if (s.id !== row.id) s.isDefault = false
      })
    }
    await db.shoes.put(row)
    return row
  })
}

/** Pensiun: tidak lagi default, km tetap tersimpan. */
export async function setRetired(db: StudioDB, id: string, retired: boolean): Promise<void> {
  await db.shoes.update(id, retired ? { retired: true, isDefault: false } : { retired: false })
}

/** Hapus sepatu; lari yang memilihnya kembali ke otomatis. */
export async function deleteShoe(db: StudioDB, id: string): Promise<void> {
  await db.transaction('rw', db.shoes, db.activities, async () => {
    await db.shoes.delete(id)
    await db.activities
      .filter((a) => a.shoeId === id)
      .modify((a) => {
        delete a.shoeId
      })
  })
}

/** id = pilih sepatu, null = tanpa sepatu, undefined = otomatis. */
export async function setActivityShoe(db: StudioDB, activityId: string, shoeId: string | null | undefined): Promise<void> {
  await db.activities
    .where('id')
    .equals(activityId)
    .modify((a) => {
      if (shoeId === undefined) delete a.shoeId
      else a.shoeId = shoeId
    })
}
