/**
 * Profil tubuh (Phase 10U): tanggal lahir & jenis kelamin — dipakai HANYA untuk kategori VO2max, age-grade VDOT, dan perkiraan HR maks dari umur (0.11.49).
 * Disimpan hanya di perangkat (setelan IndexedDB) + ikut file cadangan JSON. Tidak pernah dikirim ke Tanya AI, widget atau mana pun.
 *
 * Sumber:
 * - Norma VO2max (ml/kg/mnt) per umur & jenis kelamin: The Cooper Institute, via Heyward, Advanced Fitness Assessment & Exercise Prescription.
 *   Ini norma tes lab; estimasi dari HR hanya pendekatan.
 * - Age-grade jalan raya 5 km: tabel Alan Jones "Road Age Standards 2025" (WMA/USATF), lisensi CC0 1.0 —
 *   github.com/AlanLyttonJones/age-grade-tables, kolom 5 km, umur 18–90.
 */

export const BODY_KEY = 'profileBody'
export type Sex = 'L' | 'P'
export interface BodyProfile {
  /** yyyy-mm-dd */
  birthDate: string
  sex: Sex
}

const ISO = /^\d{4}-\d{2}-\d{2}$/
const okDate = (s: string) => {
  if (!ISO.test(s)) return false
  const t = Date.parse(`${s}T00:00:00Z`)
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s
}

export function validBody(v: unknown): v is BodyProfile {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return typeof o.birthDate === 'string' && okDate(o.birthDate) && o.birthDate >= '1920-01-01' && (o.sex === 'L' || o.sex === 'P')
}

/** Validasi isian form; today membatasi umur 7–100 tahun (11K: anak mulai 7 tahun). */
export const MIN_AGE = 7
/** Tabel age-grade dewasa mulai 18 tahun; di bawahnya kelas tidak ditampilkan. */
export const AG_MIN_AGE = 18

export function validateBody(birthDate: string, sex: string, today: string): { value: BodyProfile | null; error: string | null } {
  if (!birthDate && !sex) return { value: null, error: null }
  if (!okDate(birthDate)) return { value: null, error: 'Tanggal lahir belum benar.' }
  if (sex !== 'L' && sex !== 'P') return { value: null, error: 'Pilih jenis kelamin.' }
  const age = ageOn(birthDate, today)
  if (age < MIN_AGE || age > 100) return { value: null, error: `Tanggal lahir di luar rentang ${MIN_AGE}–100 tahun.` }
  return { value: { birthDate, sex }, error: null }
}

/** Umur (tahun penuh) pada tanggal tertentu. */
export function ageOn(birthDate: string, date: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number]
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0)
}

// ---------- Kategori VO2max ----------

export type Vo2Class = 'very-poor' | 'poor' | 'fair' | 'good' | 'excellent' | 'superior'
export const VO2_CLASS_LABEL: Record<Vo2Class, string> = {
  'very-poor': 'Sangat kurang',
  poor: 'Kurang',
  fair: 'Cukup',
  good: 'Baik',
  excellent: 'Sangat baik',
  superior: 'Unggul',
}
const VO2_ORDER: Vo2Class[] = ['very-poor', 'poor', 'fair', 'good', 'excellent', 'superior']
/** Batas BAWAH kategori Kurang, Cukup, Baik, Sangat baik, Unggul (di bawah batas pertama = Sangat kurang). Kelompok umur 20-29, 30-39, 40-49, 50-59, 60+. */
const VO2_CUTS: Record<Sex, number[][]> = {
  L: [
    [33.0, 36.5, 42.5, 46.5, 52.5],
    [31.5, 35.5, 41.0, 45.0, 49.5],
    [30.2, 33.6, 39.0, 43.8, 48.1],
    [26.1, 31.0, 35.8, 41.0, 45.4],
    [20.5, 26.1, 32.3, 36.5, 44.3],
  ],
  P: [
    [23.6, 29.0, 33.0, 37.0, 41.1],
    [22.8, 27.0, 31.5, 35.7, 40.1],
    [21.0, 24.5, 29.0, 32.9, 37.0],
    [20.2, 22.8, 27.0, 31.5, 35.8],
    [17.5, 20.2, 24.5, 30.3, 31.5],
  ],
}

/** Kategori VO2max; null untuk umur di bawah 20 (norma dewasa). */
export function vo2Class(vo2: number, age: number, sex: Sex): Vo2Class | null {
  if (age < 20) return null
  const cuts = VO2_CUTS[sex][Math.min(4, Math.floor((age - 20) / 10))]!
  let i = 0
  while (i < cuts.length && vo2 >= cuts[i]!) i++
  return VO2_ORDER[i]!
}

// ---------- Age-grade 5 km ----------

const AG_5K: Record<Sex, { oc: number; f: number[] }> = {
  L: { oc: 769, f: [0.9995, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.9999, 0.9988, 0.9965, 0.993, 0.9883, 0.9824, 0.9755, 0.9685, 0.9615, 0.9545, 0.9475, 0.9405, 0.9335, 0.9265, 0.9195, 0.9125, 0.9055, 0.8985, 0.8915, 0.8845, 0.8775, 0.8705, 0.8635, 0.8565, 0.8495, 0.8425, 0.8355, 0.8285, 0.8215, 0.8145, 0.8075, 0.8005, 0.7935, 0.7865, 0.7795, 0.7725, 0.7655, 0.7585, 0.7514, 0.7436, 0.7353, 0.7264, 0.7169, 0.7068, 0.696, 0.6847, 0.6728, 0.6603, 0.6472, 0.6334, 0.6191, 0.6042, 0.5887, 0.5726, 0.5558, 0.5385, 0.5206, 0.5021, 0.483, 0.4632, 0.4429] },
  P: { oc: 834, f: [0.9953, 1, 1, 1, 1, 1, 1, 1, 1, 0.9997, 0.999, 0.9977, 0.9959, 0.9936, 0.9908, 0.9875, 0.9836, 0.9793, 0.9744, 0.9691, 0.9632, 0.9568, 0.9499, 0.9425, 0.9346, 0.9262, 0.9172, 0.9078, 0.898, 0.8883, 0.8786, 0.8689, 0.8592, 0.8495, 0.8398, 0.8301, 0.8204, 0.8107, 0.8009, 0.7912, 0.7815, 0.7718, 0.7621, 0.7524, 0.7427, 0.733, 0.7233, 0.7136, 0.7038, 0.6941, 0.6844, 0.6747, 0.665, 0.6553, 0.6456, 0.6359, 0.6262, 0.6165, 0.6067, 0.597, 0.5868, 0.5758, 0.564, 0.5515, 0.5382, 0.5242, 0.5094, 0.4938, 0.4775, 0.4604, 0.4426, 0.424, 0.4046] },
}

export type AgClass = 'recreational' | 'local' | 'regional' | 'national' | 'world'
export const AG_CLASS_LABEL: Record<AgClass, string> = { recreational: 'Rekreasi', local: 'Lokal', regional: 'Regional', national: 'Nasional', world: 'Kelas dunia' }

/** Faktor umur 5 km (umur dibatasi 18–90). */
export const ageFactor5k = (age: number, sex: Sex) => AG_5K[sex].f[Math.min(90, Math.max(18, Math.round(age))) - 18]!

/** Persen age-grade untuk catatan 5 km (detik): standar umur ÷ waktu. */
export function ageGrade5k(timeSec: number, age: number, sex: Sex): number {
  const std = AG_5K[sex].oc / ageFactor5k(age, sex)
  return Math.round((std / timeSec) * 1000) / 10
}

/** Kelas age-grade (standar WMA): ≥90 kelas dunia, ≥80 nasional, ≥70 regional, ≥60 lokal, di bawahnya rekreasi. */
export function agClass(pct: number): AgClass {
  return pct >= 90 ? 'world' : pct >= 80 ? 'national' : pct >= 70 ? 'regional' : pct >= 60 ? 'local' : 'recreational'
}
