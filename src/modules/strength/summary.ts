/** 12C: ringkasan umum sesi strength (menit, jumlah gerakan, total set, rentang repetisi) dari template + dosis. */
import { exerciseById } from './exercises'
import type { Dose, Exercise, SessionTemplate } from './types'

export interface SessionItem {
  exercise: Exercise
  dose: Dose
  /** perkiraan menit gerakan ini (kerja + istirahat) */
  minutes: number
}

export interface StrengthSummary {
  name: string
  minutes: number
  exercises: number
  sets: number
  /** rentang repetisi gerakan berbasis rep (null bila semuanya berbasis detik) */
  reps: [number, number] | null
  /** rentang detik gerakan tahan (null bila tidak ada) */
  seconds: [number, number] | null
  items: SessionItem[]
}

/** Perkiraan menit satu gerakan: tiap set ±3 detik per rep (atau lama tahan), ×2 bila per sisi, + istirahat antar set. */
export function itemMinutes(e: Exercise, d: Dose): number {
  const work = (e.measure === 'seconds' ? (d.range[0] + d.range[1]) / 2 : ((d.range[0] + d.range[1]) / 2) * 3) * (e.unilateral ? 2 : 1)
  const sec = d.sets * work + Math.max(0, d.sets - 1) * d.restSec + 30
  return Math.max(1, Math.round(sec / 60))
}

export function templateSummary(t: SessionTemplate): StrengthSummary {
  const items: SessionItem[] = []
  for (const it of t.items) {
    const e = exerciseById(it.exerciseId)
    if (!e) continue
    const dose: Dose = { ...e.dose, ...it.dose }
    items.push({ exercise: e, dose, minutes: itemMinutes(e, dose) })
  }
  const span = (m: 'reps' | 'seconds'): [number, number] | null => {
    const xs = items.filter((i) => i.exercise.measure === m)
    return xs.length ? [Math.min(...xs.map((i) => i.dose.range[0])), Math.max(...xs.map((i) => i.dose.range[1]))] : null
  }
  return { name: t.name, minutes: t.minutes, exercises: items.length, sets: items.reduce((s, i) => s + i.dose.sets, 0), reps: span('reps'), seconds: span('seconds'), items }
}

const range = ([a, b]: [number, number]) => (a === b ? `${a}` : `${a}–${b}`)

/** "Kaki & pinggul · ±30 menit · 5 gerakan · 15 set · 8–12 repetisi" */
export function summaryLine(s: StrengthSummary, withName = true): string {
  const parts = [withName ? s.name : null, `±${s.minutes} menit`, `${s.exercises} gerakan`, `${s.sets} set`, s.reps ? `${range(s.reps)} repetisi` : s.seconds ? `tahan ${range(s.seconds)} detik` : null]
  return parts.filter(Boolean).join(' · ')
}

/** Rentang dosis satu gerakan, mis. "3 × 8–12 rep (per sisi)". */
export function doseText(e: Exercise, d: Dose): string {
  return `${d.sets} × ${range(d.range)} ${e.measure === 'seconds' ? 'detik' : 'rep'}${e.unilateral ? ' per sisi' : ''}`
}

/** Jumlah set dari catatan dosis program (mis. "Dosis: 2 set × 10" / "Minggu ringan: 2 set"); null bila tidak ada. */
export function planSets(note: string | null | undefined): number | null {
  const m = /(\d)\s*set\b/.exec(note ?? '')
  return m ? Number(m[1]) : null
}

/** Template dengan jumlah set dari program (menit diskalakan, dibulatkan ke 5). Tanpa angka set → template apa adanya. */
export function withPlanSets(t: SessionTemplate, note: string | null | undefined): SessionTemplate {
  const sets = planSets(note)
  if (!sets) return t
  const before = templateSummary(t).sets
  const items = t.items.map((i) => ({ ...i, dose: { ...i.dose, sets } }))
  const after = items.length * sets
  return { ...t, items, minutes: Math.max(10, Math.round((t.minutes * after) / Math.max(1, before) / 5) * 5) }
}
