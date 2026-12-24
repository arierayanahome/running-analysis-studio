/**
 * Sepatu & km pemakaian (Phase 9 tahap 7C).
 * Km = km awal + jarak lari yang terhubung. Lari tanpa pilihan manual → sepatu default bila tanggalnya ≥ mulai dipakai.
 */
import { newId, type StudioDB } from '../storage/db'
import type { Activity, RunType, Shoe } from '../storage/types'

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

// ---------- 13C: km per jenis sesi & rotasi ----------

export type ShoeBucket = 'easy' | 'moderate' | 'hard' | 'race' | 'unknown'
export const SHOE_BUCKETS: ShoeBucket[] = ['easy', 'moderate', 'hard', 'race', 'unknown']
export const SHOE_BUCKET_LABEL: Record<ShoeBucket, string> = { easy: 'santai', moderate: 'sedang', hard: 'keras', race: 'lomba', unknown: 'belum diketahui' }
/** Jendela rincian (hari). */
export const USAGE_DAYS = 90

/** Jenis lari → kelompok sepatu. Tanpa jenis → 'unknown' (tidak ditebak). */
export function shoeBucket(t: RunType | null | undefined): ShoeBucket {
  if (!t || t === 'other') return 'unknown'
  if (t === 'easy' || t === 'long' || t === 'recovery' || t === 'run-walk') return 'easy'
  if (t === 'moderate' || t === 'progression') return 'moderate'
  if (t === 'race') return 'race'
  return 'hard' // tempo, interval, fartlek
}

export interface ShoeUsage {
  shoeId: string
  name: string
  km: Record<ShoeBucket, number>
  totalKm: number
  runs: number
  races: number
}

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/** Km per kelompok sesi per sepatu dalam `days` hari terakhir (s.d. today). Hanya sepatu yang dipakai. */
export function shoeUsage(shoes: readonly Shoe[], activities: readonly Activity[], types: ReadonlyMap<string, RunType>, today: string, days = USAGE_DAYS): ShoeUsage[] {
  const from = addDays(today, -(days - 1))
  const acc = new Map<string, ShoeUsage>()
  for (const a of activities) {
    if (a.date < from || a.date > today || !a.distanceKm) continue
    const s = shoeFor(a, shoes)
    if (!s) continue
    const u = acc.get(s.id) ?? { shoeId: s.id, name: s.name, km: { easy: 0, moderate: 0, hard: 0, race: 0, unknown: 0 }, totalKm: 0, runs: 0, races: 0 }
    const b = shoeBucket(types.get(a.id) ?? a.runType?.type)
    u.km[b] += a.distanceKm
    u.totalKm += a.distanceKm
    u.runs++
    if (b === 'race') u.races++
    acc.set(s.id, u)
  }
  return [...acc.values()]
    .map((u) => ({ ...u, totalKm: r1(u.totalKm), km: Object.fromEntries(SHOE_BUCKETS.map((b) => [b, r1(u.km[b])])) as Record<ShoeBucket, number> }))
    .sort((a, b) => b.totalKm - a.totalKm)
}

/** Kelompok terbesar sebuah sepatu: "80% santai". Null bila sebagian besar belum diketahui. */
export function shoeMainUse(u: ShoeUsage): { bucket: ShoeBucket; pct: number } | null {
  if (u.totalKm <= 0) return null
  const known = SHOE_BUCKETS.filter((b) => b !== 'unknown')
  const best = known.reduce((x, b) => (u.km[b] > u.km[x] ? b : x), known[0]!)
  if (u.km[best] <= 0 || u.km.unknown > u.km[best]) return null
  return { bucket: best, pct: Math.round((u.km[best] / u.totalKm) * 100) }
}

/** Satu baris fakta rotasi bila ≥ 2 sepatu aktif dipakai. Tanpa saran. */
export function rotationLine(usage: readonly ShoeUsage[], shoes: readonly Shoe[]): string | null {
  const active = usage.filter((u) => shoes.some((s) => s.id === u.shoeId && !s.retired))
  if (active.length < 2) return null
  const parts = active.slice(0, 3).map((u) => {
    if (u.races > 0) return `${u.name}: dipakai di ${u.races} lomba`
    const m = shoeMainUse(u)
    return m ? `${u.name}: ${m.pct}% ${SHOE_BUCKET_LABEL[m.bucket]}` : `${u.name}: ${Math.round(u.totalKm)} km`
  })
  return parts.join(' · ')
}

/** Sepatu untuk checklist lomba: paling banyak km keras+lomba (aktif) dalam 90 hari, else default aktif. */
export function raceShoe(totals: readonly ShoeTotal[], usage: readonly ShoeUsage[]): { total: ShoeTotal; reason: 'hard' | 'default' } | null {
  const active = totals.filter((t) => !t.shoe.retired)
  let best: { total: ShoeTotal; km: number } | null = null
  for (const u of usage) {
    const km = u.km.hard + u.km.race
    const t = active.find((x) => x.shoe.id === u.shoeId)
    if (t && km > 0 && (!best || km > best.km)) best = { total: t, km }
  }
  const def = active.find((t) => t.shoe.isDefault) ?? null
  if (best && best.total.shoe.id !== def?.shoe.id) return { total: best.total, reason: 'hard' }
  if (def) return { total: def, reason: best ? 'hard' : 'default' }
  return best ? { total: best.total, reason: 'hard' } : null
}
