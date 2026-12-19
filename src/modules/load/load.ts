/**
 * Beban latihan (Phase 9 tahap 8A).
 *
 * Satuan: TRIMP Edwards = Σ menit di zona × bobot zona (Z1 = 1 … Z5 = 5), dari waktu bergerak.
 * Bila lari tidak punya rekaman HR, dipakai perkiraan dengan skala yang sama:
 *   HR rata-rata (zona × durasi) → RPE jurnal (dipetakan ke bobot 1–5) → jenis lari → asumsi santai.
 * Strength dicatat terpisah (sRPE = menit × RPE) dan tidak ikut rasio lari.
 *
 * Rasio akut:kronis = beban 7 hari / rata-rata mingguan 28 hari. Ini pola populasi, bukan prediksi cedera.
 * Tidak ada skor kesiapan.
 */
import type { Insight } from '../insights/home'
import { timeInZones, zoneOf, type Zones } from '../physio/physio'
import type { Activity, ActivityStream, PerformanceJournalEntry, PlanWorkout, RunType, StrengthSession } from '../storage/types'

export type LoadMethod = 'hr' | 'avgHr' | 'rpe' | 'type' | 'assumed'
export type Conf = 'high' | 'medium' | 'low'
export const METHOD_LABEL: Record<LoadMethod, string> = {
  hr: 'rekaman HR',
  avgHr: 'HR rata-rata',
  rpe: 'RPE jurnal',
  type: 'perkiraan dari jenis lari',
  assumed: 'diasumsikan santai',
}
const MEASURED = new Set<LoadMethod>(['hr', 'avgHr'])

const DAY = 86_400_000
const dms = (d: string) => Date.parse(`${d}T00:00:00Z`)
const addD = (iso: string, n: number) => new Date(dms(iso) + n * DAY).toISOString().slice(0, 10)
const r1 = (v: number) => Math.round(v * 10) / 10

/** Bobot zona rata-rata per jenis lari (perkiraan bila tanpa HR). */
const TYPE_WEIGHT: Record<RunType, number> = {
  recovery: 1.5,
  easy: 2,
  long: 2.2,
  moderate: 2.8,
  'run-walk': 1.5,
  progression: 3,
  fartlek: 3.2,
  tempo: 3.5,
  interval: 3.5,
  race: 4,
  other: 2,
}
/** RPE 1–10 → bobot zona 1–5 */
export const rpeWeight = (rpe: number) => Math.min(5, Math.max(1, Math.ceil(rpe / 2)))

export interface RunLoad {
  activityId: string
  date: string
  load: number
  method: LoadMethod
}

export interface LoadContext {
  zones: Zones | null
  maxHr: number | null
  streams: ReadonlyMap<string, ActivityStream>
  types: ReadonlyMap<string, RunType>
  /** RPE jurnal per tanggal (hanya bila hari itu satu lari) — 11C: juga per id lari untuk catatan yang dikaitkan ke lari */
  rpeByDate: ReadonlyMap<string, number>
}

export function runLoad(a: Activity, ctx: LoadContext): RunLoad | null {
  const min = (a.movingSec ?? a.elapsedSec ?? 0) / 60
  if (min <= 0) return null
  const base = { activityId: a.id, date: a.date }
  const s = ctx.streams.get(a.id)
  if (s && ctx.zones) {
    const t = timeInZones(s, ctx.zones, ctx.maxHr)
    if (t && t.coveragePct >= 60) {
      const weighted = t.sec.reduce((sum, sec, i) => sum + (sec / 60) * (i + 1), 0)
      // sisa waktu bergerak tanpa HR: bobot rata-rata yang terukur
      const scale = t.movingSec / Math.max(1, t.countedSec)
      return { ...base, load: Math.round(weighted * scale), method: 'hr' }
    }
  }
  if (a.avgHr && ctx.zones) return { ...base, load: Math.round(min * (zoneOf(a.avgHr, ctx.zones) + 1)), method: 'avgHr' }
  const rpe = ctx.rpeByDate.get(a.id) ?? ctx.rpeByDate.get(a.date)
  if (rpe) return { ...base, load: Math.round(min * rpeWeight(rpe)), method: 'rpe' }
  const type = a.runType?.type ?? ctx.types.get(a.id)
  if (type) return { ...base, load: Math.round(min * TYPE_WEIGHT[type]), method: 'type' }
  return { ...base, load: Math.round(min * TYPE_WEIGHT.easy), method: 'assumed' }
}

/**
 * RPE jurnal: catatan yang dikaitkan ke lari (11C) → kunci id lari; catatan tanpa lari → kunci tanggal,
 * hanya untuk tanggal yang punya tepat satu lari. Id lari & tanggal (yyyy-mm-dd) tidak pernah bentrok.
 */
export function rpeByDate(journal: readonly PerformanceJournalEntry[], activities: readonly Activity[]): Map<string, number> {
  const runsPerDay = new Map<string, number>()
  for (const a of activities) runsPerDay.set(a.date, (runsPerDay.get(a.date) ?? 0) + 1)
  const out = new Map<string, number>()
  for (const j of journal) {
    if (!j.rpe) continue
    if (j.activityId) out.set(j.activityId, j.rpe)
    else if (runsPerDay.get(j.date) === 1) out.set(j.date, j.rpe)
  }
  return out
}

/** sRPE strength (menit × RPE); null bila RPE/durasi tidak ada. */
export function strengthLoad(s: StrengthSession): number | null {
  if (!s.finishedAt || !s.rpe) return null
  const min = Math.min(150, (s.finishedAt - s.startedAt) / 60000)
  return min > 0 ? Math.round(min * s.rpe) : null
}

export interface Acwr {
  /** beban 7 hari terakhir (termasuk hari ini) */
  acute: number
  /** rata-rata mingguan 28 hari terakhir */
  chronic: number
  ratio: number | null
  confidence: Conf
  /** porsi beban dari HR terukur (%) */
  measuredPct: number
  /** alasan bila rasio tidak dihitung */
  missing: string | null
  runs: number
}

export const ACWR_HIGH = 1.5
export const ACWR_LOW = 0.8
const MIN_CHRONIC = 60

export function acwr(loads: readonly RunLoad[], firstRunDate: string | null, today: string): Acwr {
  const in7 = loads.filter((l) => l.date > addD(today, -7) && l.date <= today)
  const in28 = loads.filter((l) => l.date > addD(today, -28) && l.date <= today)
  const sum = (xs: readonly RunLoad[]) => xs.reduce((s, l) => s + l.load, 0)
  const acute = sum(in7)
  const chronic = Math.round(sum(in28) / 4)
  const total28 = sum(in28)
  const measuredPct = total28 ? Math.round((sum(in28.filter((l) => MEASURED.has(l.method))) / total28) * 100) : 0
  const base = { acute, chronic, measuredPct, runs: in28.length }
  if (!firstRunDate || firstRunDate > addD(today, -27)) return { ...base, ratio: null, confidence: 'low', missing: 'Butuh riwayat lari minimal 4 minggu.' }
  if (chronic < MIN_CHRONIC) return { ...base, ratio: null, confidence: 'low', missing: 'Beban 4 minggu terakhir terlalu kecil untuk dibandingkan.' }
  const confidence: Conf = measuredPct >= 70 ? 'medium' : 'low'
  return { ...base, ratio: r1(acute / chronic), confidence, missing: null }
}

export interface LoadWeek {
  week: string
  run: number
  runs: number
  strength: number | null
  strengthSessions: number
  measuredPct: number
  /** minggu ringan menurut program (km rencana < 85% minggu sebelumnya, atau taper/pemulihan) */
  light: boolean
}

export function loadWeeks(loads: readonly RunLoad[], strength: readonly StrengthSession[], workouts: readonly PlanWorkout[] | null, lastMonday: string, n: number): LoadWeek[] {
  const plannedKm = (w: string) => (workouts ?? []).filter((x) => x.week === w && x.kind !== 'strength').reduce((s, x) => s + (x.distanceKm ?? 0), 0)
  return Array.from({ length: n }, (_, i) => {
    const week = addD(lastMonday, -7 * (n - 1 - i))
    const end = addD(week, 7)
    const ls = loads.filter((l) => l.date >= week && l.date < end)
    const run = ls.reduce((s, l) => s + l.load, 0)
    const ss = strength.filter((s) => s.date >= week && s.date < end && s.finishedAt)
    const sl = ss.map(strengthLoad).filter((x): x is number => x !== null)
    const phases = (workouts ?? []).filter((x) => x.week === week).map((x) => x.phase)
    const km = plannedKm(week)
    const prev = plannedKm(addD(week, -7))
    const light = phases.some((p) => p === 'taper' || p === 'recovery') || (km > 0 && prev > 0 && km < prev * 0.85)
    return {
      week,
      run,
      runs: ls.length,
      strength: sl.length ? sl.reduce((a, b) => a + b, 0) : null,
      strengthSessions: ss.length,
      measuredPct: run ? Math.round((ls.filter((l) => MEASURED.has(l.method)).reduce((s, l) => s + l.load, 0) / run) * 100) : 0,
      light,
    }
  })
}

/** Insight Beranda. Lonjakan > 1,5×; turun < 0,8× dekat lomba = taper wajar. Saran hanya bila keyakinan bukan rendah. */
export function loadInsight(a: Acwr, daysToRace: number | null): Insight | null {
  if (a.ratio === null) return null
  const x = a.ratio.toLocaleString('id-ID')
  const basis = `7 hari: ${a.acute} · rata-rata mingguan 4 minggu: ${a.chronic} (${a.measuredPct}% dari HR terukur).`
  if (a.ratio > ACWR_HIGH)
    return {
      id: 'load-spike',
      tone: 'warn',
      title: `Beban latihan 7 hari ${x}× dari biasanya`,
      text: `${basis} Lonjakan di atas ±1,5× dikaitkan dengan risiko cedera berlebih yang lebih tinggi — pola umum, bukan prediksi.`,
      confidence: a.confidence,
      advice: a.confidence === 'low' ? null : 'Buat 3–4 hari ke depan lebih ringan (easy pendek atau istirahat) sebelum menambah lagi.',
      to: ['runs', 'progress', 'load'],
    }
  if (a.ratio < ACWR_LOW && daysToRace !== null && daysToRace >= 0 && daysToRace <= 14)
    return {
      id: 'load-taper',
      tone: 'ok',
      title: `Beban turun ke ${x}× menjelang lomba`,
      text: `${basis} Penurunan beban di 1–2 minggu sebelum lomba adalah taper yang wajar.`,
      confidence: a.confidence,
      advice: null,
      to: ['runs', 'progress', 'load'],
    }
  return null
}

export const computeLoads = (activities: readonly Activity[], ctx: LoadContext) => activities.map((a) => runLoad(a, ctx)).filter((x): x is RunLoad => x !== null)

/** Beban satu minggu vs rata-rata 4 minggu sebelumnya (minggu tanpa lari sebelum lari pertama tidak dihitung). */
export function weekLoad(loads: readonly RunLoad[], week: string, firstRunDate: string | null): { run: number; runs: number; prevAvg: number | null; measuredPct: number } {
  const ws = loadWeeks(loads, [], null, week, 5)
  const cur = ws[4]!
  const prev = ws.slice(0, 4).filter((w) => firstRunDate !== null && addD(w.week, 7) > firstRunDate)
  return { run: cur.run, runs: cur.runs, measuredPct: cur.measuredPct, prevAvg: prev.length ? Math.round(prev.reduce((s, w) => s + w.run, 0) / prev.length) : null }
}
export type WeekLoad = ReturnType<typeof weekLoad>
