/** Logika sesi latihan kekuatan: membuat sesi, isian awal dari latihan terakhir, ringkasan & saran naik level. */
import type { StrengthEntry, StrengthSession, StrengthSet } from '../storage/types'
import { exerciseById } from './exercises'
import type { Dose, Exercise, SessionTemplate } from './types'

const finished = (h: readonly StrengthSession[]) => h.filter((s) => s.finishedAt !== null).sort((a, b) => b.startedAt - a.startedAt)

/** Set yang selesai dari sesi terakhir yang memuat latihan ini (terbaru dulu). */
export function lastPerformance(history: readonly StrengthSession[], exerciseId: string): { date: string; sets: StrengthSet[] } | null {
  for (const s of finished(history)) {
    const e = s.entries.find((x) => x.exerciseId === exerciseId)
    const sets = e?.sets.filter((x) => x.done) ?? []
    if (sets.length) return { date: s.date, sets }
  }
  return null
}

function prefill(ex: Exercise, dose: Dose, last: StrengthSet[] | null): StrengthSet[] {
  const sides: ('L' | 'R' | null)[] = ex.unilateral ? ['L', 'R'] : [null]
  const out: StrengthSet[] = []
  for (let i = 0; i < dose.sets; i++)
    for (const side of sides) {
      const prev = last?.filter((x) => x.side === side)[i] ?? last?.filter((x) => x.side === side).at(-1) ?? null
      const value = prev ? (ex.measure === 'reps' ? prev.reps : prev.seconds) : dose.range[0]
      out.push({
        side,
        reps: ex.measure === 'reps' ? value : null,
        seconds: ex.measure === 'seconds' ? value : null,
        weightKg: ex.loadable ? (prev?.weightKg ?? null) : null,
        done: false,
      })
    }
  return out
}

export function makeEntry(ex: Exercise, dose: Dose, history: readonly StrengthSession[]): StrengthEntry {
  return { exerciseId: ex.id, target: { sets: dose.sets, range: [...dose.range], restSec: dose.restSec }, sets: prefill(ex, dose, lastPerformance(history, ex.id)?.sets ?? null) }
}

export function startSession(opts: { id: string; date: string; now: number; template?: SessionTemplate; exerciseIds?: string[]; history: readonly StrengthSession[] }): StrengthSession {
  const items = opts.template ? opts.template.items : (opts.exerciseIds ?? []).map((exerciseId) => ({ exerciseId, dose: undefined }))
  const entries: StrengthEntry[] = []
  for (const it of items) {
    const ex = exerciseById(it.exerciseId)
    if (ex) entries.push(makeEntry(ex, { ...ex.dose, ...it.dose }, opts.history))
  }
  return { id: opts.id, date: opts.date, startedAt: opts.now, finishedAt: null, templateId: opts.template?.id ?? null, name: opts.template?.name ?? customName(entries), entries, rpe: null, notes: '' }
}

function customName(entries: StrengthEntry[]): string {
  const names = entries.map((e) => exerciseById(e.exerciseId)?.name ?? e.exerciseId)
  return `Kustom: ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` +${names.length - 2}` : ''}`
}

/** Tambah satu set (sepasang kiri/kanan untuk latihan satu sisi), menyalin set terakhir. */
export function addSet(entry: StrengthEntry): StrengthEntry {
  const ex = exerciseById(entry.exerciseId)
  const n = ex?.unilateral ? 2 : 1
  const tail = entry.sets.slice(-n)
  return { ...entry, sets: [...entry.sets, ...tail.map((s) => ({ ...s, done: false }))] }
}

/** Selesaikan: buang set yang tidak dicentang & latihan tanpa set. */
export function finishSession(s: StrengthSession, rpe: number | null, notes: string, now: number): StrengthSession {
  const entries = s.entries.map((e) => ({ ...e, sets: e.sets.filter((x) => x.done) })).filter((e) => e.sets.length)
  return { ...s, entries, rpe, notes: notes.trim().slice(0, 1000), finishedAt: now }
}

export const doneSets = (s: StrengthSession) => s.entries.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0)

const fmt = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })

/** Ringkas set, mis. "10 · 10 · 9 @ 8 kg" atau "K 30 s · 30 s / K 25 s". */
export function summarizeSets(ex: Exercise, sets: readonly StrengthSet[]): string {
  const part = (xs: readonly StrengthSet[]) => {
    const vals = xs.map((x) => (ex.measure === 'reps' ? x.reps : x.seconds)).map((v) => (v === null ? '?' : `${v}${ex.measure === 'seconds' ? ' s' : ''}`))
    const kg = [...new Set(xs.map((x) => x.weightKg).filter((w): w is number => w !== null && w > 0))]
    return `${vals.join(' · ')}${kg.length ? ` @ ${kg.map(fmt).join('/')} kg` : ''}`
  }
  if (!ex.unilateral) return part(sets)
  return `Ki ${part(sets.filter((x) => x.side === 'L'))} | Ka ${part(sets.filter((x) => x.side === 'R'))}`
}

export interface ExercisePoint {
  date: string
  sessionId: string
  /** beban terberat (kg) — null bila tanpa beban */
  bestKg: number | null
  /** total rep atau detik semua set */
  total: number
  sets: number
}

export function exerciseHistory(history: readonly StrengthSession[], exerciseId: string): ExercisePoint[] {
  const ex = exerciseById(exerciseId)
  return finished(history)
    .reverse()
    .flatMap((s) => {
      const sets = s.entries.find((e) => e.exerciseId === exerciseId)?.sets.filter((x) => x.done) ?? []
      if (!sets.length) return []
      const kgs = sets.map((x) => x.weightKg ?? 0).filter((w) => w > 0)
      const total = sets.reduce((n, x) => n + ((ex?.measure === 'seconds' ? x.seconds : x.reps) ?? 0), 0)
      return [{ date: s.date, sessionId: s.id, bestKg: kgs.length ? Math.max(...kgs) : null, total, sets: sets.length }]
    })
}

/**
 * Saran naik level — hanya dari catatan pengguna sendiri dan bersifat opsional.
 * Syarat: 2 sesi terakhir berturut-turut berisi latihan ini, jumlah set ≥ target, SEMUA set mencapai
 * batas atas target, dan RPE sesi tercatat ≤ 7. Bila RPE tidak diisi → tidak ada saran (data kurang).
 */
export function progressionHint(history: readonly StrengthSession[], ex: Exercise, target: StrengthEntry['target']): string | null {
  const recent = finished(history).filter((s) => s.entries.some((e) => e.exerciseId === ex.id)).slice(0, 2)
  if (recent.length < 2) return null
  const sides = ex.unilateral ? 2 : 1
  const ok = recent.every((s) => {
    if (s.rpe === null || s.rpe > 7) return false
    const sets = s.entries.find((e) => e.exerciseId === ex.id)!.sets.filter((x) => x.done)
    return sets.length >= target.sets * sides && sets.every((x) => ((ex.measure === 'reps' ? x.reps : x.seconds) ?? 0) >= target.range[1])
  })
  if (!ok) return null
  if (ex.loadable) return `Dua sesi terakhir semua set mencapai ${target.range[1]}${ex.measure === 'seconds' ? ' detik' : ' rep'} dengan RPE ≤ 7. Bila terasa nyaman, pertimbangkan menambah beban sedikit (mis. 1–2 kg) atau: ${ex.harder}`
  return `Dua sesi terakhir semua set mencapai ${target.range[1]}${ex.measure === 'seconds' ? ' detik' : ' rep'} dengan RPE ≤ 7. Bila terasa nyaman, pertimbangkan versi lebih berat: ${ex.harder}`
}
