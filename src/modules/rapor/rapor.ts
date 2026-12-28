/**
 * 13B — Rapor bulanan: satu halaman yang merangkum satu bulan dari data yang sudah ada
 * (laporan bulanan, skor disiplin, VDOT/prediksi, check-in, strength, badminton, sepatu, lomba).
 *
 * Prinsip:
 * - Tidak ada skor total. Hanya angka faktual; yang tidak diketahui = null (ditampilkan "—").
 * - Kesimpulan (beban, aerobic, kebugaran) selalu membawa keyakinan.
 * - Bagian kesehatan (tidur, RHR, HRV) terpisah supaya bisa disembunyikan saat dibagikan.
 * - Tanpa nama, rute, GPS, atau catatan.
 */
import type { Confidence, LoadStatus, MonthlyReport } from '../streams/monthly'
import { addDays as shift, dayMs as dms, isoOfMs as iso } from '../../lib/dates'

export const RAPOR_WEEK_TARGET = 5

export interface RaporRun {
  date: string
  distanceKm: number | null
  movingSec: number | null
  elapsedSec: number | null
}

export interface RaporRaceIn {
  name: string
  date: string
  distanceKm: number
  targetSec: number | null
}

export interface RaporFitnessIn {
  /** null = belum bisa diperkirakan */
  vdotStart: number | null
  vdotEnd: number | null
  vdotConfidence: Confidence | null
  p5Start: number | null
  p5End: number | null
  p5Confidence: Confidence | null
}

export interface RaporWeekScore {
  /** Senin, yyyy-mm-dd */
  week: string
  score: number | null
  counted: number
  done: number
}

export interface RaporInput {
  ym: string
  today: string
  monthly: MonthlyReport
  runs: readonly RaporRun[]
  /** minggu program (null = tanpa program) */
  discipline: readonly RaporWeekScore[] | null
  races: readonly RaporRaceIn[]
  strength: readonly { date: string; finished: boolean }[]
  cross: readonly { date: string; durationSec: number | null }[]
  /** km per sepatu di bulan ini (sudah dihitung pemanggil) */
  shoes: readonly { name: string; km: number }[]
  checkins: readonly { date: string; sleepHours: number | null; rhr?: number | null; hrv?: number | null }[]
  fitness: RaporFitnessIn
  /** 15N: target hari lari per minggu (program aktif; bawaan 5) */
  weekTarget?: number
}

export interface RaporRace {
  name: string
  date: string
  distanceKm: number
  targetSec: number | null
  /** null = tidak ada lari yang cocok di tanggal itu */
  timeSec: number | null
  /** + = lebih lambat dari target */
  vsTargetSec: number | null
}

export interface Rapor {
  ym: string
  label: string
  partial: boolean
  /** sampai tanggal ini (akhir bulan, atau hari ini bila bulan berjalan) */
  until: string
  run: { count: number; km: number; movingSec: number; longestKm: number; kmPerWeek: number }
  load: { status: LoadStatus | null; pct: number | null; confidence: Confidence; baseMonths?: number }
  consistency: {
    /** minggu (Senin di bulan ini) dengan ≥ target hari lari / jumlah minggu itu */
    weeksHit: number
    weeks: number
    target: number
    /** minggu beruntun ≥ target, dihitung mundur dari akhir bulan (minggu berjalan yang belum mencapai target dilewati) */
    streak: number
  }
  program: { done: number; counted: number; discipline: number | null } | null
  aerobic: { verdict: MonthlyReport['aerobic']['verdict']; confidence: Confidence }
  fitness: {
    vdot: { start: number | null; end: number | null; confidence: Confidence | null }
    p5: { start: number | null; end: number | null; confidence: Confidence | null }
  }
  races: RaporRace[]
  other: { strength: number; cross: number; crossMin: number | null }
  shoes: { name: string; km: number }[]
  health: { days: number; sleepHours: number | null; rhr: number | null; hrv: number | null }
  /** Paket C: tantangan bulan ini (diisi loader; kosong = bagian tidak tampil) */
  challenges?: { title: string; status: string; line: string }[]
  /** 15M: angka dari jam (awal → akhir bulan) bila ada catatan bulan ini; diisi loader */
  watch?: { vo2: [number, number] | null; ltHr: [number, number] | null; ltPace: [number, number] | null } | null
}

const monday = (d: string) => shift(d, -((new Date(dms(d)).getUTCDay() + 6) % 7))
const r1 = (v: number) => Math.round(v * 10) / 10

export function monthEnd(ym: string): string {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  return iso(Date.UTC(y, m, 0))
}

/** Bulan yang dibuka pertama kali: tanggal 1–7 → bulan lalu, selebihnya bulan berjalan. */
export function defaultRaporMonth(today: string): string {
  const ym = today.slice(0, 7)
  if (Number(today.slice(8, 10)) > 7) return ym
  const [y, m] = ym.split('-').map(Number) as [number, number]
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

const runDays = (runs: readonly RaporRun[], mon: string) => {
  const end = shift(mon, 6)
  return new Set(runs.filter((r) => (r.distanceKm ?? 0) > 0 && r.date >= mon && r.date <= end).map((r) => r.date)).size
}

const avg = (xs: readonly (number | null | undefined)[], dp = 0) => {
  const v = xs.filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0)
  if (!v.length) return null
  const a = v.reduce((s, x) => s + x, 0) / v.length
  return dp ? Math.round(a * 10 ** dp) / 10 ** dp : Math.round(a)
}

/** Hasil lomba: lari di tanggal lomba dengan jarak ±15%. Waktu elapsed dipakai bila ada (mendekati waktu resmi). */
export function raceRun(race: RaporRaceIn, runs: readonly RaporRun[]): number | null {
  const hit = runs
    .filter((r) => r.date === race.date && r.distanceKm && Math.abs(r.distanceKm - race.distanceKm) <= race.distanceKm * 0.15)
    .sort((a, b) => Math.abs(a.distanceKm! - race.distanceKm) - Math.abs(b.distanceKm! - race.distanceKm))[0]
  return hit ? (hit.elapsedSec ?? hit.movingSec ?? null) : null
}

export function buildRapor(x: RaporInput): Rapor {
  const { ym, today, monthly: m } = x
  const end = monthEnd(ym)
  const until = today < end ? today : end
  const inMonth = <T extends { date: string }>(xs: readonly T[]) => xs.filter((v) => v.date.slice(0, 7) === ym && v.date <= until)

  // konsistensi: minggu yang Seninnya jatuh di bulan ini dan sudah dimulai
  const mondays: string[] = []
  for (let d = monday(`${ym}-01`); d <= until; d = shift(d, 7)) if (d.slice(0, 7) === ym) mondays.push(d)
  const target = x.weekTarget ?? RAPOR_WEEK_TARGET
  const weeksHit = mondays.filter((w) => runDays(x.runs, w) >= target).length
  // minggu yang belum selesai hanya dihitung bila sudah mencapai target (tidak memutus beruntun)
  let streak = 0
  let w = monday(until)
  if (shift(w, 6) > until && runDays(x.runs, w) < target) w = shift(w, -7)
  for (; streak < 52 && runDays(x.runs, w) >= target; w = shift(w, -7)) streak++

  // program: minggu program yang Seninnya di bulan ini
  let program: Rapor['program'] = null
  if (x.discipline) {
    const weeks = x.discipline.filter((w) => w.week.slice(0, 7) === ym && w.week <= until)
    if (weeks.length) {
      const scored = weeks.filter((w) => w.score !== null && w.counted > 0)
      const n = scored.reduce((s, w) => s + w.counted, 0)
      program = {
        done: weeks.reduce((s, w) => s + w.done, 0),
        counted: weeks.reduce((s, w) => s + w.counted, 0),
        discipline: n ? Math.round(scored.reduce((s, w) => s + w.score! * w.counted, 0) / n) : null,
      }
    }
  }

  const races = inMonth(x.races)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => {
      const timeSec = raceRun(r, x.runs)
      return { name: r.name, date: r.date, distanceKm: r.distanceKm, targetSec: r.targetSec, timeSec, vsTargetSec: timeSec !== null && r.targetSec ? Math.round(timeSec - r.targetSec) : null }
    })

  const cross = inMonth(x.cross)
  const crossKnown = cross.filter((c) => c.durationSec)
  const checks = inMonth(x.checkins)
  const f = x.fitness

  return {
    ym,
    label: m.label,
    partial: until < end,
    until,
    run: { count: m.current.runs, km: m.current.km, movingSec: m.current.movingSec, longestKm: m.current.longestKm, kmPerWeek: m.current.kmPerWeek },
    load: { status: m.load.status, pct: m.load.ratio !== null ? Math.round((m.load.ratio - 1) * 100) : null, confidence: m.load.confidence, baseMonths: m.load.baseMonths },
    consistency: { weeksHit, weeks: mondays.length, target, streak },
    program,
    aerobic: { verdict: m.aerobic.verdict, confidence: m.aerobic.confidence },
    fitness: {
      vdot: { start: f.vdotStart !== null ? r1(f.vdotStart) : null, end: f.vdotEnd !== null ? r1(f.vdotEnd) : null, confidence: f.vdotConfidence },
      p5: { start: f.p5Start, end: f.p5End, confidence: f.p5Confidence },
    },
    races,
    other: {
      strength: inMonth(x.strength).filter((s) => s.finished).length,
      cross: cross.length,
      crossMin: crossKnown.length ? Math.round(crossKnown.reduce((s, c) => s + c.durationSec!, 0) / 60) : null,
    },
    shoes: x.shoes.filter((s) => s.km > 0).map((s) => ({ name: s.name, km: r1(s.km) })).sort((a, b) => b.km - a.km),
    health: { days: checks.length, sleepHours: avg(checks.map((c) => c.sleepHours), 1), rhr: avg(checks.map((c) => c.rhr)), hrv: avg(checks.map((c) => c.hrv)) },
  }
}
