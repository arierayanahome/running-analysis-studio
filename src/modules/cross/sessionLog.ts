/** 0.11.54: isian hasil sesi strength & badminton (menit, kalori, training load, HR rata-rata, RPE, catatan) — semuanya opsional. */
import { newId, type StudioDB } from '../storage/db'
import type { CrossSession, SessionExtras, StrengthSession } from '../storage/types'
import { CROSS_LABEL } from './cross'

export interface LogForm {
  minutes: string
  calories: string
  load: string
  avgHr: string
  rpe: number | null
  notes: string
}
export interface LogValue extends Required<SessionExtras> {
  minutes: number | null
  rpe: number | null
  notes: string
}
export const EMPTY_LOG: LogForm = { minutes: '', calories: '', load: '', avgHr: '', rpe: null, notes: '' }

export const LOG_FIELDS = [
  { key: 'minutes', label: 'Lama waktu', unit: 'menit', min: 1, max: 600 },
  { key: 'calories', label: 'Kalori', unit: 'kkal', min: 1, max: 5000 },
  { key: 'load', label: 'Training load', unit: '', min: 0, max: 1000 },
  { key: 'avgHr', label: 'HR rata-rata', unit: 'bpm', min: 40, max: 230 },
] as const
type Key = (typeof LOG_FIELDS)[number]['key']

export function parseLog(f: LogForm): { value: LogValue } | { error: string; field: Key } {
  const n: Record<Key, number | null> = { minutes: null, calories: null, load: null, avgHr: null }
  for (const x of LOG_FIELDS) {
    const raw = f[x.key].trim()
    if (!raw) continue
    const v = Number(raw.replace(',', '.'))
    if (!Number.isFinite(v) || v < x.min || v > x.max) return { error: `${x.label} ${x.min}–${x.max}${x.unit ? ` ${x.unit}` : ''}.`, field: x.key }
    n[x.key] = Math.round(v)
  }
  return { value: { minutes: n.minutes, calories: n.calories, trainingLoad: n.load, avgHr: n.avgHr, rpe: f.rpe, notes: f.notes.trim().slice(0, 1000) } }
}

const str = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v))
/** Menit sesi strength; null bila lamanya tidak diisi (dicatat manual). */
export const strengthMinutes = (s: Pick<StrengthSession, 'startedAt' | 'finishedAt'>): number | null =>
  s.finishedAt !== null && s.finishedAt > s.startedAt ? Math.max(1, Math.round((s.finishedAt - s.startedAt) / 60_000)) : null

const extras = (s: SessionExtras) => ({ calories: str(s.calories), load: str(s.trainingLoad), avgHr: str(s.avgHr) })
export const crossForm = (c: CrossSession): LogForm => ({ ...extras(c), minutes: str(c.durationSec === null ? null : Math.round(c.durationSec / 60)), rpe: c.rpe ?? null, notes: c.notes ?? '' })
export const strengthForm = (s: StrengthSession): LogForm => ({ ...extras(s), minutes: str(strengthMinutes(s)), rpe: s.rpe, notes: s.notes })

/** "75 menit · 520 kkal · load 88 · HR 142 · RPE 7" — hanya yang terisi. */
export function logLine(f: LogForm): string {
  return [f.minutes && `${f.minutes} mnt`, f.calories && `${f.calories} kkal`, f.load && `load ${f.load}`, f.avgHr && `HR ${f.avgHr}`, f.rpe && `RPE ${f.rpe}`].filter(Boolean).join(' · ')
}

const pick = (v: LogValue) => ({ calories: v.calories, trainingLoad: v.trainingLoad, avgHr: v.avgHr, rpe: v.rpe, notes: v.notes })

/** Badminton: baru (manual) atau lengkapi catatan yang ada, termasuk yang dari Strava. */
export async function saveCrossLog(db: StudioDB, date: string, v: LogValue, prev: CrossSession | null, now = Date.now()): Promise<void> {
  const durationSec = v.minutes === null ? null : v.minutes * 60
  if (prev) {
    // durasi yang tidak diubah tetap persis (detik dari Strava tidak ikut dibulatkan)
    const same = crossForm(prev).minutes === str(v.minutes)
    await db.crossSessions.update(prev.id, { ...pick(v), durationSec: same ? prev.durationSec : durationSec })
    return
  }
  const id = newId()
  await db.crossSessions.add({ id, dedupeKey: `manual:${id}`, source: 'manual', sport: 'badminton', date, name: CROSS_LABEL.badminton, durationSec, createdAt: now, ...pick(v) })
}

/** Strength: catatan hasil tanpa daftar set (dikerjakan di luar aplikasi) atau lengkapi sesi yang sudah selesai. */
export async function saveStrengthLog(db: StudioDB, date: string, v: LogValue, prev: StrengthSession | null, plan: { templateId: string | null; name: string }): Promise<void> {
  const ms = (v.minutes ?? 0) * 60_000
  if (prev) {
    const same = strengthForm(prev).minutes === str(v.minutes)
    await db.strengthSessions.update(prev.id, { ...pick(v), finishedAt: same ? prev.finishedAt : prev.startedAt + ms })
    return
  }
  // jam tidak ditanyakan: 12.00 WIB di tanggal itu, hanya untuk urutan riwayat
  const startedAt = Date.parse(`${date}T12:00:00+07:00`)
  await db.strengthSessions.add({ id: newId(), date, startedAt, finishedAt: startedAt + ms, templateId: plan.templateId, name: plan.name, entries: [], ...pick(v) })
}

/** 0.11.55: angka satu sesi untuk Tanya AI. Catatan teks & nama sesi sengaja tidak ikut. */
const aiRow = (date: string, x: SessionExtras, menit: number | null, rpe: number | null) => ({ tanggal: date, menit, rpe_1_10: rpe, hr_rata: x.avgHr ?? null, kalori: x.calories ?? null, training_load_jam: x.trainingLoad ?? null })
export const crossAiRow = (c: CrossSession) => aiRow(c.date, c, c.durationSec === null ? null : Math.round(c.durationSec / 60), c.rpe ?? null)
export const strengthAiRow = (s: StrengthSession) => ({ ...aiRow(s.date, s, strengthMinutes(s), s.rpe), set_selesai: s.entries.length ? s.entries.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0) : null })
