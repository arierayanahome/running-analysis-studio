/**
 * 0.11.46: rekap kebugaran mingguan (Lari › Progres). Angka VDOT/VO2max tetap dihitung ulang setiap ada lari; rekap ini
 * hanya memotretnya per hari Minggu supaya perubahan antar-minggu mudah dibaca.
 */
import { addDays, daysBetween, weekdayOf } from '../../lib/dates'
import type { HrVo2Estimate, VdotEstimate } from './physio'

/** Tanpa lari di hari Minggu, rekap muncul mulai jam ini (zona aplikasi). */
export const RECAP_HOUR = 9
export const RECAP_WEEKS = 8
/** Perubahan di bawah ini ditulis "Tetap" (persepuluhan, dari angka yang tampil). */
export const VDOT_SAME = 3
export const VO2_SAME = 5
/** Jendela VDOT: usaha terbaik berlaku s.d. 42 hari sesudahnya (sama dengan effortsFor). */
const WINDOW = 42
const WARN_DAYS = 10

/** Minggu rekap yang berlaku: hari ini bila Minggu dan sudah lari / lewat jam 9, selain itu Minggu sebelumnya. */
export function recapSunday(today: string, hour: number, ranToday: boolean): string {
  const wd = weekdayOf(today)
  if (wd === 6) return ranToday || hour >= RECAP_HOUR ? today : addDays(today, -7)
  return addDays(today, -(wd + 1))
}

/** 8 hari Minggu sampai `sunday`, lama → baru. */
export const recapSundays = (sunday: string): string[] => Array.from({ length: RECAP_WEEKS }, (_, i) => addDays(sunday, (i - RECAP_WEEKS + 1) * 7))

export interface FitnessDelta {
  value: number | null
  /** selisih vs Minggu sebelumnya (1 desimal); null = tidak ada pembanding */
  diff: number | null
  dir: 'up' | 'down' | 'same' | null
  low: boolean
  series: (number | null)[]
}

const tenths = (v: number) => Math.round(v * 10)
function delta(rows: readonly ({ value: number | null; confidence: string | null } | null)[], same: number): FitnessDelta {
  const series = rows.map((r) => (r?.value == null ? null : tenths(r.value) / 10))
  const now = series[series.length - 1] ?? null
  const prev = series[series.length - 2] ?? null
  const d = now === null || prev === null ? null : tenths(now) - tenths(prev)
  return { value: now, diff: d === null ? null : d / 10, dir: d === null ? null : Math.abs(d) < same ? 'same' : d > 0 ? 'up' : 'down', low: rows[rows.length - 1]?.confidence === 'low', series }
}

export interface WeeklyFitness {
  from: string
  sunday: string
  /** Minggu awal grafik */
  first: string
  vdot: FitnessDelta
  vo2: FitnessDelta
  vo2Missing: string | null
  basis: (VdotEstimate['basis'] & { until: string; daysLeft: number; warn: boolean }) | null
  text: string
}

const DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
export const shortDate = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`
const num = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })
export const basisKm = (km: number) => (Math.abs(km - Math.round(km)) < 0.05 ? `${Math.round(km)}K` : `${num(km)} km`)

/** null = belum ada angka sama sekali. `vdots`/`vo2s` sejajar dengan recapSundays(sunday). */
export function weeklyFitness(sunday: string, today: string, vdots: readonly (VdotEstimate | null)[], vo2s: readonly HrVo2Estimate[]): WeeklyFitness | null {
  const vdot = delta(vdots, VDOT_SAME)
  const vo2 = delta(vo2s, VO2_SAME)
  if (vdot.value === null && vo2.value === null) return null
  const b = vdots[vdots.length - 1]?.basis ?? null
  const old = vdots[vdots.length - 2]?.basis ?? null
  const until = b ? addDays(b.date, WINDOW) : ''
  const daysLeft = b ? daysBetween(today, until) : 0

  const say: string[] = []
  if (vdot.dir === 'up' && b) say.push(b.date > addDays(sunday, -7) ? `VDOT naik berkat ${basisKm(b.km)} hari ${DAYS[weekdayOf(b.date)]}.` : 'VDOT naik dari minggu sebelumnya.')
  if (vdot.dir === 'down') say.push(old && addDays(old.date, WINDOW) < sunday ? `VDOT turun karena ${basisKm(old.km)} tanggal ${shortDate(old.date)} sudah lewat 6 minggu, belum tentu kebugaran menurun.` : 'VDOT turun dari minggu sebelumnya.')
  if (vo2.dir === 'up') say.push('VO2max naik: HR cenderung lebih rendah di pace yang sama.')
  if (vo2.dir === 'down') say.push('VO2max turun: HR cenderung lebih tinggi di pace yang sama. Bisa karena panas atau capek, jadi lihat trennya dulu.')
  if (!say.length) {
    if (vdot.dir === null && vo2.dir === null) say.push('Belum ada angka minggu sebelumnya untuk dibandingkan.')
    else {
      say.push(`${vdot.dir === null ? 'VO2max' : vo2.dir === null ? 'VDOT' : 'Kebugaran'} stabil dibanding minggu sebelumnya.`)
      const first = vo2.series[0] ?? null
      const d = first === null || vo2.value === null ? 0 : tenths(vo2.value) - tenths(first)
      if (Math.abs(d) >= 10) say.push(`VO2max ${d > 0 ? 'naik' : 'turun'} ${num(Math.abs(d) / 10)} sejak ${shortDate(addDays(sunday, -7 * (RECAP_WEEKS - 1)))}.`)
    }
  }
  return {
    from: addDays(sunday, -6),
    sunday,
    first: addDays(sunday, -7 * (RECAP_WEEKS - 1)),
    vdot,
    vo2,
    vo2Missing: vo2s[vo2s.length - 1]?.missing ?? null,
    basis: b ? { ...b, until, daysLeft, warn: daysLeft <= WARN_DAYS } : null,
    text: say.join(' '),
  }
}
