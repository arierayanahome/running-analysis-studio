/**
 * Ringkasan mingguan (Phase 9 tahap 7D): minggu Senin–Minggu yang sudah lewat + fokus minggu berikutnya.
 *
 * Prinsip: hanya merangkum data & aturan yang sudah ada (rekap, check-in, strength, sepatu); tanpa skor minggu.
 * Bila data lari minggu itu kemungkinan belum di-import, angka lari tidak ditampilkan.
 */
import { painFlags, painLabel } from '../checkin/checkin'
import { shoeTotals } from '../shoes/shoes'
import { holdInEffect } from '../plan/verdict'
import { effectiveAll } from '../plan/effective'
import type { Activity, Checkin, PlanHold, PlanSettings, PlanWorkout, RunType, Shoe, StrengthSession } from '../storage/types'
import { buildRecap, type TypeSource } from '../streams/recap'
import type { Insight } from './home'
import { shoeInsights } from './recovery'
import { DAY_MS as DAY, addDays as shift, dayMs as dms } from '../../lib/dates'

const r1 = (v: number) => Math.round(v * 10) / 10
const avg = (xs: number[]) => (xs.length ? r1(xs.reduce((s, x) => s + x, 0) / xs.length) : null)

export interface WeeklyInput {
  /** Senin minggu yang dirangkum */
  week: string
  today: string
  activities: readonly Activity[]
  types: ReadonlyMap<string, { type: RunType; source: TypeSource }>
  strength: readonly StrengthSession[]
  plan: { settings: PlanSettings; workouts: readonly PlanWorkout[]; holds: readonly PlanHold[] } | null
  checkins: readonly Checkin[]
  shoes?: readonly Shoe[]
}

export interface WeeklyRun {
  km: number
  count: number
  plannedKm: number | null
  sessionsDone: number
  sessionsDue: number
  keyPlanned: number
  keyDone: number
  adjusted: number
  missed: number
  easyPct: number | null
  plannedEasyPct: number | null
  longestKm: number | null
  /** rata-rata 3 minggu sebelumnya (null bila tidak ada data) */
  baseKm: number | null
  changePct: number | null
}

export interface WeeklyRecovery {
  days: number
  /** ≥ 3 hari terisi: rata-rata layak ditampilkan */
  enough: boolean
  sleepAvg: number | null
  fatigueAvg: number | null
  sorenessAvg: number | null
  pains: { label: string; max: number; days: number }[]
}

export interface WeeklyFocus {
  week: string
  plannedKm: number | null
  keySessions: { date: string; title: string; km: number | null }[]
  hold: string | null
  advice: string
}

export interface WeeklyReport {
  week: string
  /** eksklusif */
  end: string
  /** false = lari minggu itu kemungkinan belum di-import */
  runDataComplete: boolean
  run: WeeklyRun
  strength: { done: number; target: number | null }
  recovery: WeeklyRecovery
  notes: Insight[]
  focus: WeeklyFocus
}

const DONE = new Set(['match', 'harder', 'easier', 'different', 'done-unknown'])

export function buildWeekly(input: WeeklyInput): WeeklyReport {
  const { week, plan } = input
  const end = shift(week, 7)
  const sunday = shift(week, 6)
  const runs = input.activities.filter((a) => a.date < end)
  const inWeek = runs.filter((a) => a.date >= week)

  // ---- lari
  const recap = buildRecap({ from: week, to: end, today: input.today, activities: inWeek, types: input.types, workouts: plan?.workouts ?? null })
  const c = recap.counts
  const keySessions = recap.sessions.filter((s) => s.workout.key && s.workout.kind !== 'race')
  const weekKm = (from: string) => r1(runs.filter((a) => a.date >= from && a.date < shift(from, 7)).reduce((s, a) => s + (a.distanceKm ?? 0), 0))
  const prev = [1, 2, 3].map((i) => weekKm(shift(week, -7 * i)))
  const firstRun = runs.reduce<string | null>((m, a) => (m === null || a.date < m ? a.date : m), null)
  const prevWithData = [1, 2, 3].filter((i) => firstRun !== null && firstRun < shift(week, -7 * (i - 1))).map((i) => prev[i - 1]!)
  const baseKm = prevWithData.length ? r1(prevWithData.reduce((s, x) => s + x, 0) / prevWithData.length) : null
  const km = recap.actualKm
  const run: WeeklyRun = {
    km,
    count: recap.runs.filter((r) => r.km > 0).length,
    plannedKm: recap.sessions.length ? recap.plannedKm : null,
    sessionsDone: c.done,
    sessionsDue: c.planned - c.upcoming - c.adjusted,
    keyPlanned: keySessions.length,
    keyDone: keySessions.filter((s) => DONE.has(s.status)).length,
    adjusted: c.adjusted,
    missed: c.missed,
    easyPct: recap.mix.easyPct,
    plannedEasyPct: recap.plannedEasyPct,
    longestKm: inWeek.length ? r1(Math.max(...inWeek.map((a) => a.distanceKm ?? 0))) : null,
    baseKm,
    changePct: baseKm && baseKm > 0 ? Math.round(((km - baseKm) / baseKm) * 100) : null,
  }

  // Data mungkin belum lengkap: tidak ada lari tercatat setelah sesi lari terencana terakhir yang belum ditandai,
  // atau (tanpa program) tidak ada lari sama sekali di minggu itu padahal minggu sebelumnya ada.
  const lastRun = input.activities.reduce<string | null>((m, a) => (m === null || a.date > m ? a.date : m), null)
  const plannedRuns = (plan?.workouts ?? []).filter((w) => w.kind !== 'strength' && w.date >= week && w.date < end && w.status === 'planned' && w.adjustment?.decision !== 'applied' && !w.edit?.rest)
  const lastPlanned = plannedRuns.reduce<string | null>((m, w) => (m === null || w.date > m ? w.date : m), null)
  const runDataComplete = lastRun !== null && (lastPlanned ? lastRun >= lastPlanned : inWeek.length > 0 || prev[0] === 0)

  // ---- strength
  // target strength hanya bila program punya jadwal di minggu itu
  const planned = (plan?.workouts ?? []).some((w) => w.date >= week && w.date < end)
  const strength = { done: input.strength.filter((s) => s.finishedAt !== null && s.date >= week && s.date < end).length, target: plan && planned ? plan.settings.strengthPerWeek : null }

  // ---- pemulihan
  const cis = input.checkins.filter((x) => x.date >= week && x.date < end)
  const pmap = new Map<string, { label: string; max: number; days: number }>()
  for (const ci of cis)
    for (const p of ci.pain) {
      if (p.score <= 0) continue
      const k = `${p.area}:${p.side ?? '-'}`
      const e = pmap.get(k) ?? { label: painLabel(p), max: 0, days: 0 }
      e.max = Math.max(e.max, p.score)
      e.days++
      pmap.set(k, e)
    }
  const pains = [...pmap.values()]
  const nums = (f: (x: Checkin) => number | null) => cis.map(f).filter((v): v is number => v !== null)
  const recovery: WeeklyRecovery = {
    days: cis.length,
    enough: cis.length >= 3,
    sleepAvg: cis.length >= 3 ? avg(nums((x) => x.sleepHours)) : null,
    fatigueAvg: cis.length >= 3 ? avg(nums((x) => x.fatigue)) : null,
    sorenessAvg: cis.length >= 3 ? avg(nums((x) => x.soreness)) : null,
    pains: pains.sort((a, b) => b.max - a.max || b.days - a.days),
  }

  // ---- catatan penting (maks. 3, dari aturan yang sudah ada)
  const notes: Insight[] = []
  const flags = painFlags(input.checkins, sunday)
  for (const f of flags.slice(0, 1))
    notes.push({ id: `w-pain-${f.key}`, tone: 'warn', title: `Nyeri ${f.label.toLowerCase()} ${f.max3 >= 5 ? `sampai ${f.max3}/10` : `berulang (${f.days} dari 5 hari)`}`, text: 'Dari check-in akhir minggu.', confidence: 'high', advice: null, to: ['training', 'journal'] })
  if (runDataComplete && baseKm !== null && baseKm >= 10 && run.changePct !== null && run.changePct >= 30)
    notes.push({ id: 'w-volume', tone: 'warn', title: `Volume naik ${run.changePct}% dari rata-rata 3 minggu`, text: `${fmt(km)} km vs ${fmt(baseKm)} km.`, confidence: 'medium', advice: null, to: ['runs', 'progress', 'volume'] })
  const longest30 = runs.filter((a) => a.date >= shift(week, -30) && a.date < week).reduce((m, a) => Math.max(m, a.distanceKm ?? 0), 0)
  if (runDataComplete && run.longestKm !== null && longest30 >= 5 && run.longestKm > longest30 * 1.1)
    notes.push({ id: 'w-long', tone: 'warn', title: `Lari terjauh ${fmt(run.longestKm)} km (> 10% di atas 30 hari sebelumnya)`, text: `Sebelumnya terjauh ${fmt(longest30)} km.`, confidence: 'medium', advice: null, to: ['runs', 'progress', 'habit'] })
  const keyMissed = keySessions.filter((s) => s.status === 'missed').length
  if (runDataComplete && keyMissed > 0)
    notes.push({ id: 'w-key', tone: 'info', title: `${keyMissed} sesi kunci tidak tercatat`, text: 'Sesi kunci yang terlewat tidak perlu dikejar minggu ini.', confidence: 'high', advice: null, to: ['training', 'plan'] })
  if (input.shoes?.length) notes.push(...shoeInsights(shoeTotals(input.shoes, input.activities)))

  // ---- fokus minggu berikutnya
  const next = end
  const nextEnd = shift(next, 7)
  // audit 0.11.4: rencana efektif, sama dengan Jadwal
  const nw = effectiveAll(plan?.workouts ?? []).filter((w) => w.date >= next && w.date < nextEnd)
  const nextRuns = nw.filter((w) => w.kind !== 'strength')
  // 15P tahap 2: catatan penilaian ada untuk tiap minggu — yang ditampilkan hanya bila volume benar-benar dikurangi
  const hold = plan?.holds.find((h) => h.week === next && holdInEffect(h)) ?? null
  const fatigueHigh = recovery.enough && ((recovery.fatigueAvg ?? 0) >= 3.5 || (recovery.sorenessAvg ?? 0) >= 3.5)
  const sleepLow = recovery.enough && recovery.sleepAvg !== null && recovery.sleepAvg < 6
  const advice = flags.length
    ? 'Mulai minggu dengan easy run atau istirahat; check-in dulu sebelum sesi berat dan jangan lari menahan nyeri.'
    : notes.some((n) => n.id === 'w-volume' || n.id === 'w-long')
      ? 'Tahan km minggu ini — jangan menambah lagi sebelum badan beradaptasi.'
      : fatigueHigh || sleepLow
        ? 'Utamakan tidur & pemulihan; jalankan sesi berat setelah badan terasa segar.'
        : nextRuns.length
          ? 'Jalankan sesuai jadwal.'
          : 'Tidak ada jadwal program — jaga volume mirip minggu lalu dengan mayoritas lari santai.'
  const focus: WeeklyFocus = {
    week: next,
    plannedKm: plan ? r1(nextRuns.reduce((s, w) => s + (w.distanceKm ?? 0), 0)) : null,
    keySessions: nextRuns.filter((w) => w.key).map((w) => ({ date: w.date, title: w.title, km: w.distanceKm })),
    hold: hold ? hold.reason : null,
    advice,
  }

  return { week, end, runDataComplete, run, strength, recovery, notes: notes.slice(0, 3), focus }
}

const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 })


/** Senin minggu lalu (yang dirangkum di Beranda). */
export function lastWeekOf(today: string): string {
  const t = dms(today)
  const monday = t - ((new Date(t).getUTCDay() + 6) % 7) * DAY
  return new Date(monday - 7 * DAY).toISOString().slice(0, 10)
}

/** Senin–Rabu: kartu ringkasan minggu lalu tampil di Beranda. */
export function showWeeklyOnHome(today: string): boolean {
  return (new Date(dms(today)).getUTCDay() + 6) % 7 <= 2
}
