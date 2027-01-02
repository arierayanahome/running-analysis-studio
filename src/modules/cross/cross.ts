/**
 * Olahraga lain (Phase 9A): saat ini badminton — dari arsip Strava atau dicatat manual.
 * Hanya untuk kalender aktivitas; TIDAK dihitung ke km lari, beban lari, atau prediksi.
 */
import { newId, type StudioDB } from '../storage/db'
import type { CrossSession, CrossSport, SessionExtras } from '../storage/types'

export type CrossInput = Omit<CrossSession, 'id' | 'createdAt'>
export const CROSS_LABEL: Record<CrossSport, string> = { badminton: 'Badminton' }
/** Jenis aktivitas Strava → olahraga lain yang dikenali. */
export const STRAVA_CROSS: Record<string, CrossSport> = { badminton: 'badminton' }

const optNum = (v: unknown, min: number, max: number) => v === undefined || v === null || (typeof v === 'number' && v >= min && v <= max)
/** 0.11.54: angka opsional dari jam (strength & badminton) — catatan lama tanpa kolom ini tetap sah. */
export const validExtras = (v: unknown): v is SessionExtras => {
  const s = v as Record<string, unknown>
  return optNum(s.calories, 0, 5000) && optNum(s.trainingLoad, 0, 1000) && optNum(s.avgHr, 30, 250)
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

export function validCrossRow(v: unknown): v is CrossSession {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const c = v as Record<string, unknown>
  return (
    typeof c.id === 'string' &&
    /^[0-9a-zA-Z-]{8,64}$/.test(c.id) &&
    typeof c.dedupeKey === 'string' &&
    /^(strava|manual):[0-9a-zA-Z-]{1,64}$/.test(c.dedupeKey) &&
    (c.source === 'strava' || c.source === 'manual') &&
    c.sport === 'badminton' &&
    typeof c.date === 'string' &&
    DATE.test(c.date) &&
    typeof c.name === 'string' &&
    c.name.length <= 200 &&
    (c.durationSec === null || (typeof c.durationSec === 'number' && c.durationSec > 0 && c.durationSec <= 86400)) &&
    typeof c.createdAt === 'number' &&
    optNum(c.rpe, 1, 10) &&
    (c.notes === undefined || (typeof c.notes === 'string' && c.notes.length <= 1000)) &&
    validExtras(c)
  )
}

/** Simpan hasil import; dedupeKey sama dilewati. */
export async function saveCrossInputs(db: StudioDB, inputs: readonly CrossInput[], now = Date.now()): Promise<{ added: number; duplicates: number }> {
  return db.transaction('rw', db.crossSessions, async () => {
    const keys = new Set((await db.crossSessions.toArray()).map((c) => c.dedupeKey))
    const rows: CrossSession[] = []
    for (const c of inputs) {
      if (keys.has(c.dedupeKey)) continue
      keys.add(c.dedupeKey)
      rows.push({ ...c, id: newId(), createdAt: now })
    }
    if (rows.length) await db.crossSessions.bulkAdd(rows)
    return { added: rows.length, duplicates: inputs.length - rows.length }
  })
}

/** Catat manual (mis. dari tombol ＋). Durasi menit opsional (1–600). */
export function validateManualCross(date: string, minutes: string): { value: { date: string; durationSec: number | null } } | { error: string } {
  if (!DATE.test(date)) return { error: 'Tanggal tidak valid.' }
  const raw = minutes.trim()
  if (!raw) return { value: { date, durationSec: null } }
  const n = Number(raw.replace(',', '.'))
  if (!Number.isFinite(n) || n < 1 || n > 600) return { error: 'Durasi 1–600 menit.' }
  return { value: { date, durationSec: Math.round(n) * 60 } }
}

export async function addManualCross(db: StudioDB, sport: CrossSport, date: string, durationSec: number | null, now = Date.now()): Promise<CrossSession> {
  const id = newId()
  const row: CrossSession = { id, dedupeKey: `manual:${id}`, source: 'manual', sport, date, name: CROSS_LABEL[sport], durationSec, createdAt: now }
  await db.crossSessions.add(row)
  return row
}

export async function deleteCross(db: StudioDB, id: string): Promise<void> {
  await db.crossSessions.delete(id)
}

export async function listCross(db: StudioDB, fromDate?: string): Promise<CrossSession[]> {
  const rows = fromDate ? await db.crossSessions.where('date').aboveOrEqual(fromDate).toArray() : await db.crossSessions.toArray()
  return rows.sort((a, b) => b.date.localeCompare(a.date))
}
