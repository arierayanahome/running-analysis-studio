import type { StudioDB } from '../storage/db'
import type { Checkin, PainArea, PainEntry, Side } from '../storage/types'
import { addDays as shiftDate } from '../../lib/dates'

export const PAIN_AREAS: readonly PainArea[] = ['foot', 'achilles', 'calf', 'shin', 'knee', 'hamstring', 'quad', 'hip', 'lower-back', 'other']
export const PAIN_LABEL: Record<PainArea, string> = {
  foot: 'Telapak kaki',
  achilles: 'Achilles',
  calf: 'Betis',
  shin: 'Tulang kering',
  knee: 'Lutut',
  hamstring: 'Paha belakang',
  quad: 'Paha depan',
  hip: 'Pinggul',
  'lower-back': 'Punggung bawah',
  other: 'Lainnya',
}
/** Area tanpa sisi kiri/kanan. */
export const CENTER_AREAS: readonly PainArea[] = ['lower-back', 'other']
export const SIDE_LABEL: Record<Side, string> = { L: 'kiri', R: 'kanan' }

export const painLabel = (p: Pick<PainEntry, 'area' | 'side'>) => `${PAIN_LABEL[p.area]}${p.side ? ` ${SIDE_LABEL[p.side]}` : ''}`
export const painKey = (p: Pick<PainEntry, 'area' | 'side'>) => `${p.area}:${p.side ?? '-'}`

export const checkinId = (date: string) => `checkin-${date}`


export interface PainFlag {
  key: string
  label: string
  /** hari dengan nyeri > 0 dalam 5 hari terakhir */
  days: number
  /** skor tertinggi dalam 3 hari terakhir */
  max3: number
  /** skor hari ini (0 bila tidak ada / belum check-in) */
  today: number
}

/** Nyeri yang perlu diperhatikan: ≥ 5/10 dalam 3 hari terakhir, atau area+sisi sama ≥ 3 dari 5 hari terakhir. */
export function painFlags(checkins: readonly Checkin[], today: string): PainFlag[] {
  const byDate = new Map(checkins.map((c) => [c.date, c]))
  const out = new Map<string, PainFlag>()
  for (let i = 0; i < 5; i++) {
    const c = byDate.get(shiftDate(today, -i))
    if (!c) continue
    for (const p of c.pain) {
      if (p.score <= 0) continue
      const k = painKey(p)
      const e = out.get(k) ?? { key: k, label: painLabel(p), days: 0, max3: 0, today: 0 }
      e.days++
      if (i < 3) e.max3 = Math.max(e.max3, p.score)
      if (i === 0) e.today = p.score
      out.set(k, e)
    }
  }
  return [...out.values()].filter((e) => e.max3 >= 5 || e.days >= 3).sort((a, b) => b.max3 - a.max3 || b.days - a.days)
}

/** Kolom yang disalin dari layar pagi Zepp (Phase 9A): batas wajar untuk validasi. */
export const ZEPP_FIELDS = {
  hrv: { min: 5, max: 300 },
  rhr: { min: 25, max: 130 },
  zeppFatigue: { min: 0, max: 100 },
  zeppFitness: { min: 0, max: 200 },
} as const
export type ZeppField = keyof typeof ZEPP_FIELDS

/** "6:18", "06:18", "6,3", "6.5" → jam (presisi menit); null = kosong; NaN = tidak terbaca. */
export function parseSleep(raw: string): number | null {
  const t = raw.trim()
  if (!t) return null
  const m = t.match(/^(\d{1,2})[:.h ](\d{2})$/)
  if (m && t.includes(':')) {
    const mm = Number(m[2])
    return mm < 60 ? Number(m[1]) + mm / 60 : NaN
  }
  const n = Number(t.replace(',', '.'))
  return Number.isFinite(n) ? n : NaN
}

/** Jam → "6:18". */
export const formatSleep = (h: number) => {
  const total = Math.round(h * 60)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

export interface CheckinForm {
  sleepHours: string
  rhr: string
  hrv: string
  zeppFatigue: string
  zeppFitness: string
  sleepQuality: number | null
  fatigue: number | null
  soreness: number | null
  pain: PainEntry[]
  notes: string
  haid: boolean
}

export const emptyCheckin = (): CheckinForm => ({ sleepHours: '', rhr: '', hrv: '', zeppFatigue: '', zeppFitness: '', sleepQuality: null, fatigue: null, soreness: null, pain: [], notes: '', haid: false })
export const toCheckinForm = (c: Checkin): CheckinForm => ({
  // nilai lama (kelipatan ¼ jam) tetap "6,5"; nilai menit dari Zepp → "6:18"
  sleepHours: c.sleepHours === null ? '' : Number.isInteger(c.sleepHours * 4) ? String(c.sleepHours).replace('.', ',') : formatSleep(c.sleepHours),
  rhr: c.rhr == null ? '' : String(c.rhr),
  hrv: c.hrv == null ? '' : String(c.hrv),
  zeppFatigue: c.zeppFatigue == null ? '' : String(c.zeppFatigue),
  zeppFitness: c.zeppFitness == null ? '' : String(c.zeppFitness),
  sleepQuality: c.sleepQuality,
  fatigue: c.fatigue,
  soreness: c.soreness,
  pain: c.pain.map((p) => ({ ...p })),
  notes: c.notes,
  haid: c.haid === true,
})

const zeppOk = (k: ZeppField, v: unknown) => v === undefined || v === null || (typeof v === 'number' && Number.isInteger(v) && v >= ZEPP_FIELDS[k].min && v <= ZEPP_FIELDS[k].max)
const scale = (v: unknown) => v === null || (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5)

type CheckinErrorKey = 'sleepHours' | 'pain' | 'empty' | ZeppField

/** Validasi form → nilai tersimpan, atau pesan galat per kolom. */
export function validateCheckin(f: CheckinForm): { value: Omit<Checkin, 'id' | 'date' | 'createdAt' | 'updatedAt'> } | { errors: Partial<Record<CheckinErrorKey, string>> } {
  const errors: Partial<Record<CheckinErrorKey, string>> = {}
  let sleepHours: number | null = null
  const sh = parseSleep(f.sleepHours)
  if (sh !== null) {
    if (!Number.isFinite(sh) || sh < 0 || sh > 16) errors.sleepHours = 'Jam tidur 0–16 (mis. 6:18 atau 6,5).'
    else sleepHours = Math.round(sh * 60) / 60
  }
  const zepp: Partial<Record<ZeppField, number | null>> = {}
  for (const k of Object.keys(ZEPP_FIELDS) as ZeppField[]) {
    const raw = f[k].trim()
    if (!raw) {
      zepp[k] = null
      continue
    }
    const n = Number(raw.replace(',', '.'))
    const { min, max } = ZEPP_FIELDS[k]
    if (!Number.isFinite(n) || n < min || n > max) errors[k] = `Isi ${min}–${max}.`
    else zepp[k] = Math.round(n)
  }
  const keys = new Set<string>()
  for (const p of f.pain) {
    if (!PAIN_AREAS.includes(p.area) || !Number.isInteger(p.score) || p.score < 0 || p.score > 10) errors.pain = 'Nilai nyeri 0–10.'
    const k = painKey(p)
    if (keys.has(k)) errors.pain = `${painLabel(p)} tercatat dua kali.`
    keys.add(k)
  }
  const pain = f.pain.filter((p) => p.score > 0)
  const anyZepp = Object.values(zepp).some((v) => v !== null && v !== undefined)
  if (sleepHours === null && !anyZepp && f.sleepQuality === null && f.fatigue === null && f.soreness === null && pain.length === 0 && !f.haid && !f.notes.trim() && Object.keys(errors).length === 0)
    errors.empty = 'Isi minimal satu bagian.'
  if (Object.keys(errors).length) return { errors }
  return {
    value: {
      sleepHours,
      sleepQuality: f.sleepQuality,
      fatigue: f.fatigue,
      soreness: f.soreness,
      pain,
      notes: f.notes.trim().slice(0, 1000),
      rhr: zepp.rhr ?? null,
      hrv: zepp.hrv ?? null,
      zeppFatigue: zepp.zeppFatigue ?? null,
      zeppFitness: zepp.zeppFitness ?? null,
      ...(f.haid ? { haid: true } : {}),
    },
  }
}

export function validCheckinRow(v: unknown): v is Checkin {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const c = v as Record<string, unknown>
  return (
    typeof c.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(c.date) &&
    c.id === checkinId(c.date) &&
    (c.sleepHours === null || (typeof c.sleepHours === 'number' && c.sleepHours >= 0 && c.sleepHours <= 16)) &&
    scale(c.sleepQuality) &&
    zeppOk('rhr', c.rhr) &&
    zeppOk('hrv', c.hrv) &&
    zeppOk('zeppFatigue', c.zeppFatigue) &&
    zeppOk('zeppFitness', c.zeppFitness) &&
    (c.haid === undefined || c.haid === null || typeof c.haid === 'boolean') &&
    scale(c.fatigue) &&
    scale(c.soreness) &&
    Array.isArray(c.pain) &&
    c.pain.length <= 20 &&
    c.pain.every(
      (p) =>
        typeof p === 'object' &&
        p !== null &&
        PAIN_AREAS.includes((p as PainEntry).area) &&
        ((p as PainEntry).side === null || (p as PainEntry).side === 'L' || (p as PainEntry).side === 'R') &&
        Number.isInteger((p as PainEntry).score) &&
        (p as PainEntry).score >= 0 &&
        (p as PainEntry).score <= 10,
    ) &&
    typeof c.notes === 'string' &&
    typeof c.createdAt === 'number' &&
    typeof c.updatedAt === 'number'
  )
}

// ---------- Repo ----------

/** Terbaru dulu. */
export async function listCheckins(db: StudioDB, fromDate?: string): Promise<Checkin[]> {
  const rows = fromDate ? await db.checkins.where('date').aboveOrEqual(fromDate).toArray() : await db.checkins.toArray()
  return rows.sort((a, b) => b.date.localeCompare(a.date))
}

/** 11M: check-in 30 hari terakhir (s.d. hari ini) untuk taksiran HR istirahat dari RHR pagi. */
export async function rhrCheckins(db: StudioDB, today: string): Promise<Checkin[]> {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10)
  return (await listCheckins(db, from)).filter((c) => c.date <= today)
}

export async function getCheckin(db: StudioDB, date: string): Promise<Checkin | undefined> {
  return db.checkins.get(checkinId(date))
}

/** Satu per hari: menyimpan ulang tanggal yang sama = memperbarui. */
export async function saveCheckin(db: StudioDB, date: string, value: Omit<Checkin, 'id' | 'date' | 'createdAt' | 'updatedAt'>, now = Date.now()): Promise<Checkin> {
  const prev = await getCheckin(db, date)
  const row: Checkin = { ...value, id: checkinId(date), date, createdAt: prev?.createdAt ?? now, updatedAt: now }
  await db.checkins.put(row)
  return row
}

export async function deleteCheckin(db: StudioDB, date: string): Promise<void> {
  await db.checkins.delete(checkinId(date))
}
