/**
 * Target vs real: pace & HR per km satu lari dibanding target sesi di jadwal, dan tren mingguan lari easy/long.
 * Target berupa rentang (pita), bukan satu angka. HR target dari program (panduan HR) atau dari zona HR pengguna.
 * Hanya informasi — bukan penilaian bagus/buruk.
 */
import type { Activity, PlanWorkout } from '../storage/types'
import type { Split } from '../streams/analyze'
import { PACE_TOL } from './actual'
import { effectiveAll, isRestLike } from './effective'

/** toleransi HR terhadap pita target (bpm) */
export const HR_TOL = 2

export interface TargetBand {
  /** [cepat, lambat] detik/km */
  pace: [number, number] | null
  /** [bawah, atas] bpm */
  hr: [number, number] | null
  hrFrom: 'program' | 'zona' | null
}

type TargetSource = Pick<PlanWorkout, 'kind' | 'title' | 'paceSec' | 'hrBpm'>

const isTest = (title: string) => title.startsWith('Checkpoint') || title.startsWith('Tes') || title.startsWith('Uji')
/** Sesi interval: rata-rata per km mencampur repetisi & istirahat. */
export const isIntervalWorkout = (w: Pick<PlanWorkout, 'kind' | 'title'>) => w.kind === 'quality' && w.title === 'Interval'

/** Pita HR dari batas zona [Z2, Z3, Z4, Z5] sesuai jenis sesi (sama seperti panduan HR program). */
export function zoneHrBand(w: Pick<PlanWorkout, 'kind' | 'title'>, bounds: readonly number[] | null): [number, number] | null {
  if (!bounds || bounds.length < 4) return null
  const [z2, z3, z4, z5] = bounds as [number, number, number, number]
  if (w.kind === 'easy' || w.kind === 'long' || w.kind === 'strides') return [z2, z3 - 1]
  if (w.kind === 'quality') return isTest(w.title) ? null : isIntervalWorkout(w) ? [z4, z5] : [z3, z4]
  return null
}

/** Target pace & HR satu sesi. Pace dari jadwal; HR dari program bila ada, selain itu dari zona HR. */
export function workoutTarget(w: TargetSource, bounds: readonly number[] | null): TargetBand {
  const pace = w.paceSec ? ([Math.min(...w.paceSec), Math.max(...w.paceSec)] as [number, number]) : null
  if (w.hrBpm) return { pace, hr: [Math.min(...w.hrBpm), Math.max(...w.hrBpm)], hrFrom: 'program' }
  const hr = zoneHrBand(w, bounds)
  return { pace, hr, hrFrom: hr ? 'zona' : null }
}

/** Sesi lari di jadwal yang paling cocok untuk lari ini (jarak terdekat). null bila tidak ada. */
export function pickPlanned<T extends Pick<PlanWorkout, 'kind' | 'distanceKm'>>(planned: readonly T[], distanceKm: number | null): T | null {
  const runs = planned.filter((w) => w.kind !== 'strength')
  if (runs.length <= 1 || distanceKm === null) return runs[0] ?? null
  return [...runs].sort((a, b) => Math.abs((a.distanceKm ?? 0) - distanceKm) - Math.abs((b.distanceKm ?? 0) - distanceKm))[0]!
}

export type PaceVsBand = 'in' | 'fast' | 'slow'
export type HrVsBand = 'in' | 'low' | 'high'

export const paceVsBand = (pace: number, band: [number, number]): PaceVsBand => (pace < band[0] - PACE_TOL ? 'fast' : pace > band[1] + PACE_TOL ? 'slow' : 'in')
export const hrVsBand = (hr: number, band: [number, number]): HrVsBand => (hr < band[0] - HR_TOL ? 'low' : hr > band[1] + HR_TOL ? 'high' : 'in')

export interface SplitVsRow {
  /** posisi di grafik (km ke-n; km terakhir yang tidak penuh = jarak sebenarnya) */
  x: number
  label: string
  pace: number | null
  hr: number | null
  paceVs: PaceVsBand | null
  hrVs: HrVsBand | null
}

export interface SplitVs {
  rows: SplitVsRow[]
  pace: { in: number; n: number; fast: number; slow: number } | null
  hr: { in: number; n: number; low: number; high: number; firstHigh: string | null } | null
}

/** Split minimal 500 m (km terakhir yang pendek terlalu berisik). */
const MIN_SPLIT_M = 500

/** Bandingkan split per km dengan pita target. Ringkasan null bila target atau datanya tidak ada. */
export function compareSplits(splits: readonly Split[], t: TargetBand): SplitVs {
  const rows = splits
    .filter((s) => s.distM >= MIN_SPLIT_M)
    .map((s): SplitVsRow => {
      const full = s.distM >= 999
      return {
        x: full ? s.index : Math.round((s.index - 1 + s.distM / 1000) * 100) / 100,
        label: full ? `km ${s.index}` : `km ${s.index - 1}+${Math.round(s.distM)} m`,
        pace: s.paceSec,
        hr: s.hr,
        paceVs: t.pace && s.paceSec !== null ? paceVsBand(s.paceSec, t.pace) : null,
        hrVs: t.hr && s.hr !== null ? hrVsBand(s.hr, t.hr) : null,
      }
    })
  const pv = rows.filter((r) => r.paceVs !== null)
  const hv = rows.filter((r) => r.hrVs !== null)
  return {
    rows,
    pace: pv.length ? { in: pv.filter((r) => r.paceVs === 'in').length, n: pv.length, fast: pv.filter((r) => r.paceVs === 'fast').length, slow: pv.filter((r) => r.paceVs === 'slow').length } : null,
    hr: hv.length
      ? { in: hv.filter((r) => r.hrVs === 'in').length, n: hv.length, low: hv.filter((r) => r.hrVs === 'low').length, high: hv.filter((r) => r.hrVs === 'high').length, firstHigh: hv.find((r) => r.hrVs === 'high')?.label ?? null }
      : null,
  }
}

// ---------- tren mingguan (easy & long) ----------

const RUN = new Set<Activity['sport']>(['run', 'trail-run', 'virtual-run'])

export interface WeekTargetVs {
  /** Senin minggu itu */
  week: string
  runs: number
  /** HR rata-rata tertimbang waktu */
  hr: number | null
  hrBand: [number, number] | null
  /** pace rata-rata (total waktu / total km) */
  pace: number | null
  paceBand: [number, number] | null
}

const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length

/**
 * Per minggu: lari di hari sesi easy/long (yang sudah lewat) dibanding target sesi itu.
 * Hanya minggu yang punya lari. Urut lama → baru, maksimal `weeks` minggu terakhir.
 */
export function weeklyTargetVs(workouts: readonly PlanWorkout[], activities: readonly Activity[], bounds: readonly number[] | null, today: string, weeks = 8): WeekTargetVs[] {
  // 15P: sesi yang disesuaikan jadi easy ikut dinilai sebagai easy; yang jadi istirahat tidak
  const aerobic = effectiveAll(workouts).filter((w) => (w.kind === 'easy' || w.kind === 'long') && w.date <= today && w.status !== 'skipped' && !isRestLike(w))
  const byDate = new Map<string, Activity[]>()
  for (const a of activities) if (RUN.has(a.sport)) byDate.set(a.date, [...(byDate.get(a.date) ?? []), a])
  const groups = new Map<string, { runs: Activity[]; hrBands: [number, number][]; paceBands: [number, number][] }>()
  const seen = new Set<string>()
  for (const w of aerobic) {
    const runs = (byDate.get(w.date) ?? []).filter((a) => !seen.has(a.id))
    if (!runs.length) continue
    runs.forEach((a) => seen.add(a.id))
    const g = groups.get(w.week) ?? { runs: [], hrBands: [], paceBands: [] }
    const t = workoutTarget(w, bounds)
    g.runs.push(...runs)
    if (t.hr) g.hrBands.push(t.hr)
    if (t.pace) g.paceBands.push(t.pace)
    groups.set(w.week, g)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-weeks)
    .map(([week, g]): WeekTargetVs => {
      const timed = g.runs.map((a) => ({ a, sec: a.movingSec ?? a.elapsedSec ?? null }))
      const hrRuns = timed.filter((r) => r.a.avgHr !== null && r.sec)
      const paceRuns = timed.filter((r) => r.sec && r.a.distanceKm && r.a.distanceKm > 0)
      const hrSec = hrRuns.reduce((s, r) => s + r.sec!, 0)
      const km = paceRuns.reduce((s, r) => s + r.a.distanceKm!, 0)
      return {
        week,
        runs: g.runs.length,
        hr: hrSec ? Math.round(hrRuns.reduce((s, r) => s + r.a.avgHr! * r.sec!, 0) / hrSec) : null,
        hrBand: g.hrBands.length ? [Math.round(avg(g.hrBands.map((b) => b[0]))), Math.round(avg(g.hrBands.map((b) => b[1])))] : null,
        pace: km ? Math.round(paceRuns.reduce((s, r) => s + r.sec!, 0) / km) : null,
        paceBand: g.paceBands.length ? [Math.round(avg(g.paceBands.map((b) => b[0]))), Math.round(avg(g.paceBands.map((b) => b[1])))] : null,
      }
    })
}

/** Kalimat ringkas tren HR easy vs batas atas target (minggu pertama vs terakhir yang ada HR). */
export function weeklyHrNote(ws: readonly WeekTargetVs[]): string | null {
  const hr = ws.filter((w) => w.hr !== null && w.hrBand)
  if (!hr.length) return null
  const above = hr.filter((w) => w.hr! > w.hrBand![1] + HR_TOL).length
  if (above === 0) return `HR rata-rata lari easy/long ada di bawah batas atas target di ${hr.length} dari ${hr.length} minggu.`
  return `HR rata-rata lari easy/long di atas batas atas target di ${above} dari ${hr.length} minggu.`
}
