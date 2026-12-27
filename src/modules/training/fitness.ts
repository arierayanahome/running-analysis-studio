/**
 * "Kondisi saat ini" dari riwayat lari hasil import (Phase 7).
 * Semua angka dihitung relatif terhadap HARI INI. Bila data kurang/basi, nilai = null + catatan —
 * tidak ada angka yang dikarang dan tidak ada penilaian "bagus/buruk".
 */
import type { Activity } from '../storage/types'
import { DAY_MS as DAY, addDays, dayMs as toUtc, isoOfMs as toIso } from '../../lib/dates'

export interface WeekBucket {
  /** Senin (yyyy-mm-dd) */
  start: string
  km: number
  runs: number
  longestKm: number
}

export interface BestRun {
  label: '5K' | '10K' | 'Half' | 'Full'
  distanceKm: number
  timeSec: number
  paceSec: number
  date: string
}

export interface FitnessSummary {
  asOf: string
  totalRuns: number
  firstDate: string | null
  lastDate: string | null
  daysSinceLast: number | null
  /** 12 minggu penuh terakhir (lama → baru). */
  weeks: WeekBucket[]
  /** Minggu berjalan (belum penuh). */
  thisWeek: WeekBucket
  avg4Km: number | null
  avg8Km: number | null
  runsPerWeek4: number | null
  /** Minggu yang ada larinya dari 8 minggu terakhir. */
  activeWeeks8: number | null
  /** Perubahan rata-rata 4 minggu terakhir vs 4 minggu sebelumnya (%). */
  change4Pct: number | null
  longest8: { km: number; date: string } | null
  /** Median pace lari ≥ 3 km dalam 8 minggu (detik/km). */
  typicalPaceSec: number | null
  typicalPaceRuns: number
  /** Lari tercepat per rentang jarak (12 minggu), dari rata-rata SELURUH aktivitas. */
  best: BestRun[]
  hrCoveragePct: number | null
  level: 'none' | 'limited' | 'ok'
  notes: string[]
}

/** Senin dari minggu yang memuat tanggal ini. */
export function weekStart(iso: string): string {
  const t = toUtc(iso)
  const dow = (new Date(t).getUTCDay() + 6) % 7
  return toIso(t - dow * DAY)
}
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}
const r1 = (v: number) => Math.round(v * 10) / 10
/** Audit 15L: lari tanpa jarak (0 / kosong) tidak dihitung sebagai "lari" di jumlah volume — sama di semua kartu. */
export const hasKm = (a: Pick<Activity, 'distanceKm'>) => (a.distanceKm ?? 0) > 0
const movingOrElapsed = (a: Activity) => a.movingSec ?? a.elapsedSec
/** Pace < 2:30/km dianggap kesalahan GPS/data (bukan lari manusia rekreasi). */
const MIN_PACE = 150

const BANDS: { label: BestRun['label']; km: number }[] = [
  { label: '5K', km: 5 },
  { label: '10K', km: 10 },
  { label: 'Half', km: 21.0975 },
  { label: 'Full', km: 42.195 },
]

export function summarizeFitness(all: readonly Activity[], today: string): FitnessSummary {
  const runs = all.filter((a) => a.date <= today).sort((a, b) => a.startTime - b.startTime)
  const notes: string[] = []
  const thisMonday = weekStart(today)
  const bucket = (start: string): WeekBucket => {
    const end = addDays(start, 7)
    const w = runs.filter((a) => a.date >= start && a.date < end)
    const kms = w.map((a) => a.distanceKm ?? 0)
    return { start, km: r1(kms.reduce((x, y) => x + y, 0)), runs: w.filter(hasKm).length, longestKm: r1(Math.max(0, ...kms)) }
  }
  const weeks = Array.from({ length: 12 }, (_, i) => bucket(addDays(thisMonday, -7 * (12 - i))))
  const thisWeek = bucket(thisMonday)
  const firstDate = runs[0]?.date ?? null
  const lastDate = runs.at(-1)?.date ?? null
  const daysSinceLast = lastDate ? Math.round((toUtc(today) - toUtc(lastDate)) / DAY) : null

  if (!runs.length) {
    return { asOf: today, totalRuns: 0, firstDate, lastDate, daysSinceLast, weeks, thisWeek, avg4Km: null, avg8Km: null, runsPerWeek4: null, activeWeeks8: null, change4Pct: null, longest8: null, typicalPaceSec: null, typicalPaceRuns: 0, best: [], hrCoveragePct: null, level: 'none', notes: ['Belum ada riwayat lari. Import arsip Strava untuk melihat kondisi saat ini.'] }
  }

  // Rata-rata hanya bila riwayat mencakup seluruh jendela (kalau tidak, minggu sebelum mulai mencatat terhitung 0).
  const covers = (nWeeks: number) => firstDate! <= addDays(thisMonday, -7 * nWeeks)
  const last = (n: number) => weeks.slice(12 - n)
  const avg = (ws: WeekBucket[]) => r1(ws.reduce((s, w) => s + w.km, 0) / ws.length)
  const avg4Km = covers(4) ? avg(last(4)) : null
  const avg8Km = covers(8) ? avg(last(8)) : null
  const runsPerWeek4 = covers(4) ? r1(last(4).reduce((s, w) => s + w.runs, 0) / 4) : null
  const activeWeeks8 = covers(8) ? last(8).filter((w) => w.runs > 0).length : null
  const prev4 = weeks.slice(4, 8)
  const prevAvg = avg(prev4)
  const change4Pct = covers(8) && avg4Km !== null && prevAvg > 0 ? Math.round(((avg4Km - prevAvg) / prevAvg) * 100) : null
  if (!covers(4)) notes.push('Riwayat kurang dari 4 minggu — rata-rata mingguan belum dihitung.')

  const from8 = addDays(thisMonday, -56)
  const recent8 = runs.filter((a) => a.date >= from8)
  const longestRun = recent8.filter((a) => a.distanceKm !== null).sort((a, b) => b.distanceKm! - a.distanceKm!)[0]
  const longest8 = longestRun ? { km: r1(longestRun.distanceKm!), date: longestRun.date } : null

  const paced = recent8
    .filter((a) => (a.distanceKm ?? 0) >= 3 && movingOrElapsed(a))
    .map((a) => movingOrElapsed(a)! / a.distanceKm!)
    .filter((p) => p >= MIN_PACE)
  const typicalPaceSec = paced.length >= 3 ? Math.round(median(paced)) : null
  if (recent8.length && paced.length < 3) notes.push('Kurang dari 3 lari ≥ 3 km dengan waktu dalam 8 minggu — pace tipikal belum dihitung.')

  const from12 = addDays(thisMonday, -84)
  const best: BestRun[] = []
  for (const b of BANDS) {
    const cands = runs
      .filter((a) => a.date >= from12 && a.distanceKm !== null && a.distanceKm >= b.km * 0.98 && a.distanceKm <= b.km * 1.1 && movingOrElapsed(a))
      .map((a) => ({ a, pace: movingOrElapsed(a)! / a.distanceKm! }))
      .filter((c) => c.pace >= MIN_PACE)
      .sort((x, y) => x.pace - y.pace)
    const c = cands[0]
    if (c) best.push({ label: b.label, distanceKm: r1(c.a.distanceKm!), timeSec: movingOrElapsed(c.a)!, paceSec: Math.round(c.pace), date: c.a.date })
  }

  const hrCoveragePct = recent8.length ? Math.round((recent8.filter((a) => a.avgHr !== null).length / recent8.length) * 100) : null

  if (daysSinceLast !== null && daysSinceLast > 14)
    notes.push(`Lari terakhir tercatat ${daysSinceLast} hari lalu. Bila sudah lari sejak itu, import ulang arsip Strava terbaru — angka di bawah dihitung terhadap hari ini.`)

  const level: FitnessSummary['level'] = !covers(4) || recent8.length < 4 ? 'limited' : 'ok'
  if (level === 'limited' && recent8.length < 4 && covers(4)) notes.push('Kurang dari 4 lari dalam 8 minggu terakhir — gambaran kondisi masih kasar.')

  return { asOf: today, totalRuns: runs.length, firstDate, lastDate, daysSinceLast, weeks, thisWeek, avg4Km, avg8Km, runsPerWeek4, activeWeeks8, change4Pct, longest8, typicalPaceSec, typicalPaceRuns: paced.length, best, hrCoveragePct, level, notes }
}

export interface MonthVolume {
  /** yyyy-mm */
  ym: string
  km: number
  runs: number
}

export interface MonthlyVolume {
  /** n bulan terakhir, terakhir = bulan berjalan */
  months: MonthVolume[]
  current: MonthVolume
  /** hari ke-berapa bulan berjalan */
  dayOfMonth: number
  /** bulan lalu sampai tanggal yang sama — pembanding adil untuk bulan berjalan */
  lastSameDay: MonthVolume
  lastFull: MonthVolume
  /** rata-rata 3 bulan penuh terakhir; null bila riwayat belum mencakup 3 bulan */
  avg3Km: number | null
}

/** Mileage per bulan kalender (lari s.d. `today`). */
export function monthlyVolume(all: readonly Activity[], today: string, n = 12): MonthlyVolume {
  const runs = all.filter((a) => a.date <= today)
  const ym0 = today.slice(0, 7)
  const shift = (ym: string, by: number) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + by, 1)).toISOString().slice(0, 7)
  const sum = (ym: string, maxDay = 31): MonthVolume => {
    const w = runs.filter((a) => a.date.startsWith(ym) && Number(a.date.slice(8, 10)) <= maxDay)
    return { ym, km: r1(w.reduce((s, a) => s + (a.distanceKm ?? 0), 0)), runs: w.filter(hasKm).length }
  }
  const months = Array.from({ length: n }, (_, i) => sum(shift(ym0, i - n + 1)))
  const dayOfMonth = Number(today.slice(8, 10))
  const prev = shift(ym0, -1)
  const first = runs.reduce<string | null>((m, a) => (m === null || a.date < m ? a.date : m), null)
  const full3 = [1, 2, 3].map((k) => months[n - 1 - k]).filter((m): m is MonthVolume => !!m)
  const avg3Km = first && first.slice(0, 7) <= shift(ym0, -3) && full3.length === 3 ? r1(full3.reduce((s, m) => s + m.km, 0) / 3) : null
  return { months, current: months[n - 1]!, dayOfMonth, lastSameDay: sum(prev, dayOfMonth), lastFull: sum(prev), avg3Km }
}

export interface WeekVolume {
  /** Senin minggu itu */
  week: string
  km: number
  runs: number
}

/** Mileage per minggu (Senin–Minggu), n minggu terakhir; terakhir = minggu berjalan (10I). */
export function weeklyVolume(all: readonly Activity[], today: string, n = 12): WeekVolume[] {
  const runs = all.filter((a) => a.date <= today)
  const w0 = weekStart(today)
  return Array.from({ length: n }, (_, i) => {
    const week = addDays(w0, (i - n + 1) * 7)
    const end = addDays(week, 7)
    const w = runs.filter((a) => a.date >= week && a.date < end)
    return { week, km: r1(w.reduce((s, a) => s + (a.distanceKm ?? 0), 0)), runs: w.filter(hasKm).length }
  })
}

export interface YearlyVolume {
  year: string
  /** tahun berjalan s.d. hari ini */
  current: { km: number; runs: number }
  /** tahun lalu s.d. tanggal yang sama (pembanding adil); null bila belum ada lari tahun lalu */
  lastSameDay: { km: number; runs: number } | null
  lastFull: { km: number; runs: number } | null
  /** Jan..Des tahun berjalan (bulan mendatang = 0) */
  months: MonthVolume[]
}

/** Mileage tahunan (10I): tahun berjalan vs tahun lalu di tanggal yang sama. */
export function yearlyVolume(all: readonly Activity[], today: string): YearlyVolume {
  const runs = all.filter((a) => a.date <= today)
  const y = today.slice(0, 4)
  const py = String(Number(y) - 1)
  const tot = (xs: readonly Activity[]) => ({ km: r1(xs.reduce((s, a) => s + (a.distanceKm ?? 0), 0)), runs: xs.filter(hasKm).length })
  const prev = runs.filter((a) => a.date.startsWith(py))
  const md = today.slice(5)
  return {
    year: y,
    current: tot(runs.filter((a) => a.date.startsWith(y))),
    lastSameDay: prev.length ? tot(prev.filter((a) => a.date.slice(5) <= md)) : null,
    lastFull: prev.length ? tot(prev) : null,
    months: Array.from({ length: 12 }, (_, i) => {
      const ym = `${y}-${String(i + 1).padStart(2, '0')}`
      return { ym, ...tot(runs.filter((a) => a.date.startsWith(ym))) }
    }),
  }
}
