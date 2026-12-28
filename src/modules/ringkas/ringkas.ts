/**
 * Paket A — tampilan Ringkas (Beranda) dari data yang sudah ada. Tidak ada perhitungan baru:
 * status hari dari `effectiveStatus`/`matchWorkouts`, minggu & fase dari jadwal program, km dari lari tercatat.
 * Tanpa program aktif: tidak ada target (cincin) dan tidak ada status "terlewat".
 */
import { effectiveStatus, type WorkoutMatch } from '../plan/track'
import { effectiveAll, isRestLike } from '../plan/effective'
import { PHASE_LABEL } from '../plan/defaults'
import { runKm } from '../plan/generate'
import { sameRace, type CalendarRace } from '../race/calendar'
import { weekStart } from '../training/fitness'
import type { Activity, PlanRace, PlanWorkout } from '../storage/types'
import { addDays, daysBetween } from '../../lib/dates'

export const HOME_VIEW_KEY = 'homeView'
export const PLAN_VIEW_KEY = 'planView'
export type ViewMode = 'full' | 'compact'
export const validView = (v: unknown): v is ViewMode => v === 'full' || v === 'compact'

const r1 = (v: number) => Math.round(v * 10) / 10
const isRunWorkout = (w: PlanWorkout) => w.kind !== 'strength' && !isRestLike(w)

// ---------- chip lomba ----------

export interface RaceChipItem {
  id: string
  name: string
  date: string
  distanceKm: number
  daysLeft: number
  targetSec: number | null
  fun: boolean
  /** null = tidak diketahui (lomba program tanpa entri Jadwal lomba) */
  registered: boolean | null
  source: 'plan' | 'calendar'
}

/** Semua lomba mendatang dari program + Jadwal lomba, tanpa dobel, terdekat dulu. */
export function raceChips(planRaces: readonly PlanRace[], calendar: readonly CalendarRace[], today: string, max = 8): RaceChipItem[] {
  const out: RaceChipItem[] = []
  for (const r of planRaces) {
    if (r.date < today) continue
    const c = calendar.find((x) => sameRace(r, x))
    out.push({ id: r.id, name: r.name, date: r.date, distanceKm: r.distanceKm, daysLeft: daysBetween(today, r.date), targetSec: r.targetSec, fun: r.goal === 'fun', registered: c ? c.registered : null, source: 'plan' })
  }
  for (const c of calendar) {
    if (c.date < today || planRaces.some((r) => sameRace(r, c))) continue
    out.push({ id: c.id, name: c.name, date: c.date, distanceKm: c.distanceKm, daysLeft: daysBetween(today, c.date), targetSec: c.targetSec ?? null, fun: !c.targetSec, registered: c.registered, source: 'calendar' })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(0, max)
}

// ---------- strip minggu ----------

export type DayStatus = 'done' | 'planned' | 'missed' | 'skipped' | 'rest' | 'none'
export interface StripDay {
  date: string
  status: DayStatus
  today: boolean
}

export interface WeekHeader {
  weekNo: number
  totalWeeks: number
  phaseLabel: string | null
  /** indeks minggu ini (0-based) di antara semua minggu program; -1 bila di luar program */
  current: number
  /** lomba utama berikutnya (Kejar PB dulu, else lomba apa pun) */
  race: { name: string; daysLeft: number } | null
}

export interface RingkasWeek {
  header: WeekHeader | null
  days: StripDay[]
  km: number
  plannedKm: number | null
  runs: number
  sessionsDone: number | null
  sessionsPlanned: number | null
  /** 15J: rencana yang seharusnya sudah dijalani (sesi lari sebelum hari ini, tidak dilewati/diistirahatkan) */
  dueKm: number | null
  dueSessions: number | null
}

export interface RingkasInput {
  today: string
  activities: readonly Pick<Activity, 'id' | 'date' | 'distanceKm'>[]
  /** null = tanpa program aktif */
  workouts: readonly PlanWorkout[] | null
  matches: ReadonlyMap<string, WorkoutMatch>
  planRaces: readonly PlanRace[]
}

/** Status satu hari: lari tercatat > dilewati > terlewat > rencana > istirahat. */
function dayStatus(date: string, x: RingkasInput): DayStatus {
  const ran = x.activities.some((a) => a.date === date)
  const ws = (x.workouts ?? []).filter((w) => w.date === date && isRunWorkout(w))
  if (!x.workouts) return ran ? 'done' : 'none'
  const st = ws.map((w) => effectiveStatus(w, x.matches.get(w.id), x.today))
  if (ran || st.includes('done')) return 'done'
  if (st.includes('skipped')) return 'skipped'
  if (st.includes('missed')) return 'missed'
  if (st.includes('planned')) return 'planned'
  return 'rest'
}

export function ringkasWeek(x: RingkasInput): RingkasWeek {
  const mon = weekStart(x.today)
  const dates = Array.from({ length: 7 }, (_, i) => addDays(mon, i))
  const days = dates.map((date) => ({ date, status: dayStatus(date, x), today: date === x.today }))
  const weekRuns = x.activities.filter((a) => a.date >= mon && a.date <= x.today && a.date <= dates[6]!)
  const km = r1(weekRuns.reduce((s, a) => s + (a.distanceKm ?? 0), 0))
  if (!x.workouts) return { header: null, days, km, plannedKm: null, runs: weekRuns.filter((a) => (a.distanceKm ?? 0) > 0).length, sessionsDone: null, sessionsPlanned: null, dueKm: null, dueSessions: null }
  const weeks = [...new Set(x.workouts.map((w) => w.week))].sort()
  const current = weeks.indexOf(mon)
  // audit 0.11.4: sesi efektif (saran yang dipakai) — sama dengan kolom "Rencana" Jadwal (weekSummaries)
  const weekAll = effectiveAll(x.workouts.filter((w) => w.week === mon))
  const thisWeek = weekAll.filter(isRunWorkout)
  const phase = x.workouts.find((w) => w.week === mon && w.kind !== 'strength')?.phase ?? null
  const up = x.planRaces.filter((r) => r.date >= x.today).sort((a, b) => a.date.localeCompare(b.date))
  const main = up.find((r) => r.goal !== 'fun') ?? up[0] ?? null
  const sessionsDone = thisWeek.filter((w) => effectiveStatus(w, x.matches.get(w.id), x.today) === 'done').length
  const due = thisWeek.filter((w) => w.date < x.today && ['done', 'missed'].includes(effectiveStatus(w, x.matches.get(w.id), x.today)))
  return {
    header: {
      weekNo: current >= 0 ? current + 1 : weeks.filter((w) => w < mon).length,
      totalWeeks: weeks.length,
      phaseLabel: phase ? PHASE_LABEL[phase] : null,
      current,
      race: main ? { name: main.name, daysLeft: daysBetween(x.today, main.date) } : null,
    },
    days,
    km,
    // sama dengan kolom "Rencana" di Jadwal (runKm), supaya Ringkas = Lengkap
    plannedKm: runKm(weekAll),
    runs: weekRuns.filter((a) => (a.distanceKm ?? 0) > 0).length,
    sessionsDone,
    sessionsPlanned: thisWeek.length,
    dueKm: runKm(due),
    dueSessions: due.length,
  }
}

// ---------- badge Jadwal ringkas ----------

export type RowBadge = { kind: 'done' | 'today' | 'missed' | 'skipped' | 'moved' | 'edited' | 'rest' | 'planned'; label: string }

/** Badge baris Jadwal ringkas + catatan pindah ("Dipindah dari Jumat"). */
export function rowBadge(w: PlanWorkout, match: WorkoutMatch | undefined, today: string, dayName: (iso: string) => string, skipLabel: (r: string) => string): { badge: RowBadge; note: string | null } {
  const st = effectiveStatus(w, match, today)
  const from = w.edit?.original && w.edit.original.date !== w.date ? w.edit.original.date : null
  const note = from ? `Dipindah dari ${dayName(from)}` : null
  if (st === 'done') return { badge: { kind: 'done', label: 'Selesai' }, note }
  if (st === 'skipped') return { badge: { kind: 'skipped', label: w.skip ? `Dilewati · ${skipLabel(w.skip.reason)}` : 'Dilewati' }, note }
  if (st === 'missed') return { badge: { kind: 'missed', label: 'Belum tercatat' }, note }
  if (st === 'adjusted') return { badge: { kind: 'rest', label: 'Istirahat' }, note }
  if (w.date === today) return { badge: { kind: 'today', label: 'Hari ini' }, note }
  if (from) return { badge: { kind: 'moved', label: 'Dipindah' }, note }
  if (w.edit) return { badge: { kind: 'edited', label: 'Diubah' }, note }
  return { badge: { kind: 'planned', label: '' }, note }
}

// ---------- 15J: warna cincin Ringkas ----------
export type RingTone = 'ok' | 'warn' | 'bad' | 'idle'

/**
 * Hijau ≥ 100% · kuning 50–99% · di bawah 50%: merah hanya bila tertinggal dari rencana s.d. kemarin
 * (v < due), selain itu abu-abu (awal minggu belum telat).
 */
export function ringTone(v: number, max: number, due: number): RingTone {
  if (max <= 0) return 'idle'
  if (v >= max) return 'ok'
  if (v >= max * 0.5) return 'warn'
  return v + 0.05 < due ? 'bad' : 'idle'
}

/** Skor disiplin: ≥ 80 hijau · 50–79 kuning · < 50 merah · belum ada skor abu-abu. */
export const disciplineTone = (score: number | null): RingTone => (score === null ? 'idle' : score >= 80 ? 'ok' : score >= 50 ? 'warn' : 'bad')
