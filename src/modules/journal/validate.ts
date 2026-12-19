/**
 * Validasi input Performance Journal (spesifikasi §8). Semua field opsional kecuali tanggal;
 * kosong = null (tidak diketahui), tidak pernah diisi tebakan.
 */
import type { PerformanceJournalEntry } from '../storage/types'

export interface JournalForm {
  date: string
  distance: string
  pace: string
  averageHeartRate: string
  maxHeartRate: string
  cadence: string
  rpe: string
  bodyCondition: string
  notes: string
  sessionId: string
  /** 11C: '' = tanpa file (angka manual) */
  activityId: string
}

export type JournalErrors = Partial<Record<keyof JournalForm, string>>

export const LIMITS = {
  distance: { min: 0.1, max: 300 }, // km
  pace: { min: 120, max: 1200 }, // detik/km (2:00–20:00)
  hr: { min: 30, max: 230 },
  cadence: { min: 60, max: 250 },
  rpe: { min: 1, max: 10 },
  text: 1000,
} as const

export const emptyForm = (date: string): JournalForm => ({
  date,
  distance: '',
  pace: '',
  averageHeartRate: '',
  maxHeartRate: '',
  cadence: '',
  rpe: '',
  bodyCondition: '',
  notes: '',
  sessionId: '',
  activityId: '',
})

/** "5:30" / "5.30" / "5'30" → 330 detik/km. null bila kosong; NaN bila format salah. */
export function parsePace(s: string): number | null {
  const t = s.trim()
  if (!t) return null
  const m = /^(\d{1,2})\s*[:.'’]\s*(\d{1,2})$/.exec(t)
  if (!m) return NaN
  const sec = Number(m[2])
  if (sec >= 60) return NaN
  return Number(m[1]) * 60 + sec
}

export function formatPace(secPerKm: number | null): string {
  if (secPerKm === null || !Number.isFinite(secPerKm)) return '—'
  const r = Math.round(secPerKm)
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`
}

/** Angka desimal dengan koma atau titik. null bila kosong; NaN bila bukan angka. */
export function parseNum(s: string): number | null {
  const t = s.trim().replace(',', '.')
  if (!t) return null
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN
}

const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T00:00:00`).getTime())

export function validateJournal(input: JournalForm): { ok: true; value: Omit<PerformanceJournalEntry, 'id'> } | { ok: false; errors: JournalErrors } {
  const e: JournalErrors = {}
  // 11C: dikaitkan ke lari hasil import → angka lari diambil dari file, kolom angka manual diabaikan
  const f: JournalForm = input.activityId ? { ...input, distance: '', pace: '', averageHeartRate: '', maxHeartRate: '', cadence: '' } : input
  if (!isIsoDate(f.date)) e.date = 'Tanggal wajib diisi.'

  const range = (key: keyof JournalForm, v: number | null, min: number, max: number, unit: string, int = false) => {
    if (v === null) return null
    if (Number.isNaN(v)) {
      e[key] = 'Harus berupa angka.'
      return null
    }
    if (int && !Number.isInteger(v)) {
      e[key] = 'Harus bilangan bulat.'
      return null
    }
    if (v < min || v > max) {
      e[key] = `Di luar rentang wajar (${min}–${max}${unit}).`
      return null
    }
    return v
  }

  const distance = range('distance', parseNum(f.distance), LIMITS.distance.min, LIMITS.distance.max, ' km')
  const paceRaw = parsePace(f.pace)
  let averagePace: number | null = null
  if (paceRaw !== null) {
    if (Number.isNaN(paceRaw)) e.pace = 'Format menit:detik, mis. 5:30.'
    else if (paceRaw < LIMITS.pace.min || paceRaw > LIMITS.pace.max) e.pace = 'Di luar rentang wajar (2:00–20:00 /km).'
    else averagePace = paceRaw
  }
  const averageHeartRate = range('averageHeartRate', parseNum(f.averageHeartRate), LIMITS.hr.min, LIMITS.hr.max, ' bpm', true)
  const maxHeartRate = range('maxHeartRate', parseNum(f.maxHeartRate), LIMITS.hr.min, LIMITS.hr.max, ' bpm', true)
  if (averageHeartRate !== null && maxHeartRate !== null && maxHeartRate < averageHeartRate) e.maxHeartRate = 'HR maksimum tidak boleh lebih kecil dari rata-rata.'
  const cadence = range('cadence', parseNum(f.cadence), LIMITS.cadence.min, LIMITS.cadence.max, ' spm', true)
  const rpe = range('rpe', parseNum(f.rpe), LIMITS.rpe.min, LIMITS.rpe.max, '', true)
  if (f.bodyCondition.length > 200) e.bodyCondition = 'Maks. 200 karakter.'
  if (f.notes.length > LIMITS.text) e.notes = `Maks. ${LIMITS.text} karakter.`

  if (Object.keys(e).length) return { ok: false, errors: e }
  return {
    ok: true,
    value: {
      date: f.date,
      sessionId: f.sessionId || null,
      distance,
      averagePace,
      averageHeartRate,
      maxHeartRate,
      cadence,
      rpe,
      bodyCondition: f.bodyCondition.trim(),
      notes: f.notes.trim(),
      ...(f.activityId ? { activityId: f.activityId } : {}),
    },
  }
}

export function toForm(e: PerformanceJournalEntry): JournalForm {
  const s = (v: number | null) => (v === null ? '' : String(v).replace('.', ','))
  return {
    date: e.date,
    distance: s(e.distance),
    pace: e.averagePace === null ? '' : formatPace(e.averagePace),
    averageHeartRate: s(e.averageHeartRate),
    maxHeartRate: s(e.maxHeartRate),
    cadence: s(e.cadence),
    rpe: s(e.rpe),
    bodyCondition: e.bodyCondition,
    notes: e.notes,
    sessionId: e.sessionId ?? '',
    activityId: e.activityId ?? '',
  }
}
