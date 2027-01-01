/**
 * 12C — progres program: minggu ke-X dari N, fase, kepatuhan, km rencana vs aktual, metrik tujuan vs target,
 * dan vonis "on track / perlu penyesuaian" + tawaran coach adaptif (perpanjang program / turunkan target).
 */
import { vdotOf } from '../physio/physio'
import type { Checkin, PlanGoal, PlanWorkout, TrainingPlan } from '../storage/types'
import { weekStart } from '../training/fitness'
import { vdotForPace } from './coach'
import { PHASE_LABEL } from './defaults'
import type { DisciplineSummary } from './discipline'
import { effectiveAll } from './effective'
import { addDays, daysBetween, runKm, type PlanInput } from './generate'
import { clock } from '../../lib/format'

export type Verdict = 'on-track' | 'watch' | 'adjust'
export const VERDICT_LABEL: Record<Verdict, string> = { 'on-track': 'On track', watch: 'Jaga konsistensi', adjust: 'Perlu penyesuaian' }

export interface Offer {
  id: 'extend' | 'lower'
  label: string
  text: string
}

export interface ProgramProgress {
  weekNo: number
  totalWeeks: number
  phase: PlanWorkout['phase'] | null
  phaseLabel: string
  /** sesi selesai / sesi yang sudah lewat (0–1), null bila belum ada */
  adherence: number | null
  /** km per minggu: rencana & aktual (aktual null untuk minggu yang belum mulai) */
  weeks: { week: string; plannedKm: number; actualKm: number | null; current: boolean }[]
  /** kalimat metrik tujuan vs target */
  goalLine: string | null
  verdict: Verdict
  reasons: string[]
  offers: Offer[]
  /** hari ke uji akhir / lomba utama */
  daysLeft: number | null
}

export interface ProgressInput {
  plan: TrainingPlan
  workouts: readonly PlanWorkout[]
  discipline: DisciplineSummary
  today: string
  /** VDOT saat ini (keyakinan sedang/tinggi), null = belum ada */
  vdotNow: number | null
  checkins: readonly Pick<Checkin, 'date' | 'fatigue'>[]
}

const fmtPace = clock // m:ss — total detik dibulatkan dulu (tidak lagi "5:60")

function goalLine(goal: PlanGoal | undefined, plan: TrainingPlan, vdotNow: number | null, today: string): string | null {
  const startVdot = plan.start.ref ? vdotOf(plan.start.ref.distanceKm * 1000, plan.start.ref.timeSec) : null
  const now = vdotNow !== null ? `sekarang ±${vdotNow.toFixed(1)}` : 'VDOT sekarang belum terbaca'
  if (!goal || goal.kind === 'race') {
    const up = plan.races.filter((x) => x.date >= today).sort((a, b) => a.date.localeCompare(b.date))
    // v0.10.56: lomba santai tambahan tidak menggeser lomba utama di ringkasan
    const r = up.find((x) => x.goal !== 'fun') ?? up[0]
    return r ? `${r.name} · ${daysBetween(today, r.date)} hari lagi` : null
  }
  if (goal.kind === 'pace' && goal.targetPaceSec && goal.distanceKm) {
    const need = vdotForPace(goal.targetPaceSec, goal.distanceKm)
    return `Target ${fmtPace(goal.targetPaceSec)}/km di ${goal.distanceKm.toLocaleString('id-ID')} km butuh VDOT ±${need.toFixed(1)} · ${now}`
  }
  if (goal.kind === 'vo2') return `VO2max (VDOT) ${startVdot !== null ? `awal ±${startVdot.toFixed(1)} · ` : ''}${now}`
  if (goal.kind === 'hr' && goal.targetHr) return `Lari santai di HR ≤ ${goal.targetHr} bpm — cek pace di HR itu makin cepat.`
  return 'Konsisten & volume naik bertahap.'
}

/** Progres program aktif. */
export function programProgress(x: ProgressInput): ProgramProgress {
  const weeksAll = [...new Set(x.workouts.map((w) => w.week))].sort()
  const cur = weekStart(x.today)
  const idx = weeksAll.indexOf(cur)
  const weekNo = idx >= 0 ? idx + 1 : weeksAll.filter((w) => w < cur).length
  const phase = x.workouts.find((w) => w.week === cur && w.kind !== 'strength')?.phase ?? null
  const disc = x.discipline.weeks
  const counted = disc.reduce((s, w) => s + w.counted, 0)
  const done = disc.reduce((s, w) => s + w.done, 0)
  const adherence = counted ? done / counted : null
  const weeks = weeksAll.map((week) => {
    const d = disc.find((w) => w.week === week)
    return { week, plannedKm: runKm(effectiveAll(x.workouts.filter((w) => w.week === week))), actualKm: week <= cur ? (d?.actualKm ?? 0) : null, current: week === cur }
  })

  const reasons: string[] = []
  const complete = disc.filter((w) => w.complete && w.score !== null)
  const last2 = complete.slice(-2)
  const lowTwo = last2.length === 2 && last2.every((w) => w.score! < 60)
  const recent = x.checkins.filter((c) => c.date >= addDays(x.today, -6) && c.fatigue !== null).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3)
  const tired = recent.length >= 2 && recent.reduce((s, c) => s + c.fatigue!, 0) / recent.length >= 4
  if (lowTwo) reasons.push('Skor disiplin < 60 dua minggu berturut-turut.')
  if (tired) reasons.push('Check-in beberapa hari terakhir: sangat lelah.')
  const lastScore = x.discipline.last?.score ?? null
  let verdict: Verdict = 'watch'
  if (reasons.length) verdict = 'adjust'
  else if ((adherence === null || adherence >= 0.8) && (lastScore === null || lastScore >= 70)) verdict = 'on-track'
  if (verdict === 'watch') reasons.push(adherence !== null && adherence < 0.8 ? `Sesi selesai ${Math.round(adherence * 100)}% — targetkan ≥ 80%.` : 'Skor disiplin minggu lalu di bawah 70.')
  if (x.discipline.last?.overVolume) reasons.push('Volume minggu lalu > 110% rencana — jangan dikejar terus.')

  const goal = x.plan.goal
  const offers: Offer[] = []
  const end = goal && goal.kind !== 'race' ? goal.endDate : null
  if (verdict === 'adjust' && goal && end && end > x.today) {
    offers.push({ id: 'extend', label: 'Perpanjang 2 minggu', text: `Uji akhir digeser ke ${addDays(end, 14)}; sisa jadwal disusun ulang lebih landai.` })
    if (goal.kind === 'pace' && goal.targetPaceSec) offers.push({ id: 'lower', label: `Target ${fmtPace(lowerPace(goal.targetPaceSec))}/km`, text: 'Target pace sedikit diturunkan (±2%) agar realistis.' })
  }
  const target = end ?? x.plan.races.filter((r) => r.date >= x.today).map((r) => r.date).sort().at(-1) ?? null
  return {
    weekNo: Math.max(1, weekNo),
    totalWeeks: weeksAll.length,
    phase,
    phaseLabel: phase ? PHASE_LABEL[phase] : weekNo >= weeksAll.length ? 'Selesai' : '—',
    adherence,
    weeks,
    goalLine: goalLine(goal, x.plan, x.vdotNow, x.today),
    verdict,
    reasons,
    offers,
    daysLeft: target ? daysBetween(x.today, target) : null,
  }
}

const lowerPace = (sec: number) => Math.round(sec * 1.02)

/** Input susun ulang untuk tawaran coach adaptif (null = tawaran tidak berlaku). */
export function offerInput(offer: Offer['id'], plan: TrainingPlan, today: string): PlanInput | null {
  const g = plan.goal
  if (!g || g.kind === 'race' || !g.endDate) return null
  const goal: PlanGoal =
    offer === 'extend' ? { ...g, endDate: addDays(g.endDate, 14) } : g.targetPaceSec ? { ...g, targetPaceSec: lowerPace(g.targetPaceSec) } : g
  return { today, races: plan.races, settings: plan.settings, start: plan.start, goal }
}

/** Ringkasan satu baris untuk Beranda, mis. "Program minggu 3/10 · on track". */
export const progressLine = (p: Pick<ProgramProgress, 'weekNo' | 'totalWeeks' | 'verdict'>) => `Program minggu ${p.weekNo}/${p.totalWeeks} · ${VERDICT_LABEL[p.verdict].toLowerCase()}`
