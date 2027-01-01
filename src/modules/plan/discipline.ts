/**
 * 12C — skor disiplin mingguan (0–100). Aturannya sederhana dan bisa dijelaskan:
 *  50% sesi selesai (sesi kunci bobot 2×)
 *  25% sesuai resep (easy/long terlalu cepat, atau jarak < 70% → setengah)
 *  15% ketepatan hari (dipindah dengan cara apa pun, atau dijalani di hari sebelah → setengah)
 *  10% strength + check-in
 * Disesuaikan jadi istirahat lewat check-in = dihitung selesai. Sesi yang diubah jadi istirahat (sakit, sibuk, liburan,
 * manual) tidak dihitung sama sekali. Lari tambahan netral, tetapi volume > 110% diberi peringatan.
 */
import type { Activity, Checkin, PlanWorkout } from '../storage/types'
import { addDays, runKm } from './generate'
import { effectiveAll } from './effective'
import { effectiveStatus, type WorkoutMatch } from './track'
import { healthSkip } from './skip'

export type DisciplineLabel = 'Sangat disiplin' | 'Disiplin' | 'Cukup' | 'Perlu dibenahi'

export interface DisciplineParts {
  /** 0–1 per komponen */
  sessions: number
  prescription: number
  accuracy: number
  extras: number
}

export interface WeekDiscipline {
  week: string
  /** null = belum ada sesi yang bisa dinilai */
  score: number | null
  label: DisciplineLabel | null
  parts: DisciplineParts
  /** jumlah sesi yang dinilai & yang selesai */
  counted: number
  done: number
  plannedKm: number
  actualKm: number
  /** volume lari > 110% rencana */
  overVolume: boolean
  /** minggu sudah selesai (bukan minggu berjalan) */
  complete: boolean
}

export const DISCIPLINE_WEIGHTS = { sessions: 50, prescription: 25, accuracy: 15, extras: 10 } as const

export function disciplineLabel(score: number): DisciplineLabel {
  if (score >= 85) return 'Sangat disiplin'
  if (score >= 70) return 'Disiplin'
  if (score >= 50) return 'Cukup'
  return 'Perlu dibenahi'
}

/** Sesi dihitung? Sesi yang diubah jadi istirahat (12A) tidak dinilai; lomba & sesi dilewati karena sakit/cedera juga tidak. */
const countable = (w: PlanWorkout) => !w.edit?.rest && w.kind !== 'race' && !healthSkip(w)

/** Resep lari terpenuhi? 1 = sesuai, 0,5 = terlalu cepat untuk sesi santai atau jarak < 70%. */
function prescriptionOf(w: PlanWorkout, runs: readonly Activity[]): number {
  if (w.kind === 'strength' || !runs.length) return 1
  const km = runs.reduce((s, a) => s + (a.distanceKm ?? 0), 0)
  const sec = runs.reduce((s, a) => s + (a.movingSec ?? 0), 0)
  let v = 1
  if (w.distanceKm && km > 0 && km < w.distanceKm * 0.7) v -= 0.5
  const easyish = w.kind === 'easy' || w.kind === 'long' || w.kind === 'strides'
  if (easyish && w.paceSec && km > 0 && sec > 0 && sec / km < w.paceSec[0] - 15) v -= 0.5
  return Math.max(0, v)
}

export interface DisciplineInput {
  workouts: readonly PlanWorkout[]
  activities: readonly Activity[]
  matches: Map<string, WorkoutMatch>
  checkins: readonly Pick<Checkin, 'date'>[]
  today: string
}

/** Skor satu minggu (week = Senin, yyyy-mm-dd). Minggu berjalan hanya menilai sesi sampai kemarin + yang sudah selesai. */
export function weekDiscipline(week: string, x: DisciplineInput): WeekDiscipline {
  const end = addDays(week, 7)
  const complete = end <= x.today
  // 15P: resep dinilai terhadap sesi efektif (saran yang dipakai), bukan rencana awal
  const ws = effectiveAll(x.workouts.filter((w) => w.week === week))
  const status = (w: PlanWorkout) => effectiveStatus(w, x.matches.get(w.id), x.today)
  // minggu berjalan: sesi hari ini/ke depan yang belum selesai belum dinilai
  const judged = ws.filter(countable).filter((w) => complete || w.date < x.today || status(w) === 'done')
  const weight = (w: PlanWorkout) => (w.key ? 2 : 1)
  const isDone = (w: PlanWorkout) => {
    const s = status(w)
    return s === 'done' || s === 'adjusted'
  }
  const total = judged.reduce((s, w) => s + weight(w), 0)
  const doneW = judged.filter(isDone).reduce((s, w) => s + weight(w), 0)
  const doneList = judged.filter((w) => status(w) === 'done')
  // 0.11.38: lari sesi ini — termasuk yang dijalani di hari sebelah; lari yang dipakai sesi lain tidak ikut dihitung
  const usedBy = new Set([...x.matches.values()].flatMap((m) => (m.activityId ? [m.activityId] : [])))
  const runsOf = (w: PlanWorkout) => {
    const m = x.matches.get(w.id)
    if (!m) return []
    return x.activities.filter((a) => (m.runDate ? a.id === m.activityId : a.date === w.date && !usedBy.has(a.id)))
  }
  const onDay = (w: PlanWorkout) => !x.matches.get(w.id)?.runDate && (!w.edit || w.edit.original.date === w.date)
  const prescription = doneList.length ? doneList.reduce((s, w) => s + prescriptionOf(w, runsOf(w)), 0) / doneList.length : 1
  const accuracy = doneList.length ? doneList.reduce((s, w) => s + (onDay(w) ? 1 : 0.5), 0) / doneList.length : 1
  const strs = judged.filter((w) => w.kind === 'strength')
  const strPart = strs.length ? strs.filter(isDone).length / strs.length : 1
  const days = complete ? 7 : Math.max(1, Math.round((Date.parse(`${x.today}T00:00:00Z`) - Date.parse(`${week}T00:00:00Z`)) / 86_400_000) + 1)
  const ciDays = new Set(x.checkins.filter((c) => c.date >= week && c.date < end && c.date <= x.today).map((c) => c.date)).size
  const ciPart = Math.min(1, ciDays / Math.max(1, Math.min(3, Math.ceil((days * 3) / 7))))
  const extras = (strPart + ciPart) / 2
  const parts: DisciplineParts = { sessions: total ? doneW / total : 1, prescription, accuracy, extras }
  const plannedKm = runKm(ws)
  const actualKm = Math.round(x.activities.filter((a) => a.date >= week && a.date < end).reduce((s, a) => s + (a.distanceKm ?? 0), 0) * 10) / 10
  const score = total
    ? Math.round(parts.sessions * DISCIPLINE_WEIGHTS.sessions + parts.prescription * DISCIPLINE_WEIGHTS.prescription + parts.accuracy * DISCIPLINE_WEIGHTS.accuracy + parts.extras * DISCIPLINE_WEIGHTS.extras)
    : null
  return {
    week,
    score,
    label: score === null ? null : disciplineLabel(score),
    parts,
    counted: judged.length,
    done: judged.filter(isDone).length,
    plannedKm,
    actualKm,
    overVolume: plannedKm > 0 && actualKm > plannedKm * 1.1,
    complete,
  }
}

export interface DisciplineSummary {
  weeks: WeekDiscipline[]
  /** minggu berjalan (atau null bila program belum mulai / sudah selesai) */
  current: WeekDiscipline | null
  /** minggu lalu yang sudah selesai */
  last: WeekDiscipline | null
  /** 4 minggu terakhir yang punya skor (lama → baru) */
  trend: WeekDiscipline[]
  /** rata-rata tertimbang jumlah sesi sepanjang program (null = belum ada) */
  total: number | null
}

/** Semua minggu program sampai minggu berjalan. */
export function disciplineSummary(x: DisciplineInput): DisciplineSummary {
  const weeks = [...new Set(x.workouts.map((w) => w.week))].sort().filter((w) => w <= x.today)
  const all = weeks.map((w) => weekDiscipline(w, x))
  const scored = all.filter((w) => w.score !== null)
  const cur = all.find((w) => !w.complete) ?? null
  const last = [...all].reverse().find((w) => w.complete && w.score !== null) ?? null
  const n = scored.reduce((s, w) => s + w.counted, 0)
  const total = n ? Math.round(scored.reduce((s, w) => s + w.score! * w.counted, 0) / n) : null
  return { weeks: all, current: cur, last, trend: scored.slice(-4), total }
}

/** Kalimat penjelasan komponen terlemah (untuk review mingguan). */
export function disciplineTip(d: WeekDiscipline): string {
  if (d.score === null) return 'Belum ada sesi yang dinilai.'
  const p = d.parts
  const gaps: [number, string][] = [
    [(1 - p.sessions) * DISCIPLINE_WEIGHTS.sessions, 'Fokus menyelesaikan sesi — terutama sesi kunci (bobot 2×). Kalau tidak sempat, ubah jadi istirahat lewat Ubah supaya tidak dihitung terlewat.'],
    [(1 - p.prescription) * DISCIPLINE_WEIGHTS.prescription, 'Sesi santai masih terlalu cepat atau terlalu pendek — santai berarti masih bisa ngobrol.'],
    [(1 - p.accuracy) * DISCIPLINE_WEIGHTS.accuracy, 'Beberapa sesi dipindah hari. Boleh, tapi usahakan sesuai jadwal agar jeda sesi berat tetap aman.'],
    [(1 - p.extras) * DISCIPLINE_WEIGHTS.extras, 'Tambah strength yang terjadwal & check-in pagi (±3×/minggu).'],
  ]
  const worst = gaps.sort((a, b) => b[0] - a[0])[0]!
  if (worst[0] < 2) return d.overVolume ? 'Mantap. Volume lari > 110% rencana — jangan menambah terus, risiko cedera naik.' : 'Mantap — pertahankan.'
  return worst[1]
}
