/**
 * Rekap mingguan/bulanan (Phase 7 tahap 5B): rencana vs aktual per sesi, lari tambahan,
 * volume, dan porsi intensitas MENURUT JENIS LARI (bukan zona HR). Hanya catatan faktual —
 * tidak ada skor dan tidak ada rekomendasi.
 */
import type { Activity, PlanWorkout, RunType } from '../storage/types'
import { effectiveAll, isRestLike } from '../plan/effective'
import { matchWorkouts } from '../plan/track'
import { comparePlan, type PlanVerdict } from './classify'

export type TypeSource = 'confirmed' | 'suggested'
export type Intensity = 'easy' | 'moderate' | 'hard'

export const INTENSITY_OF: Record<RunType, Intensity | null> = {
  recovery: 'easy',
  easy: 'easy',
  long: 'easy',
  'run-walk': 'easy',
  moderate: 'moderate',
  progression: 'moderate',
  tempo: 'hard',
  fartlek: 'hard',
  interval: 'hard',
  race: 'hard',
  other: null,
}
export const INTENSITY_LABEL: Record<Intensity, string> = { easy: 'Santai', moderate: 'Sedang', hard: 'Keras' }

export interface RecapRun {
  activityId: string
  date: string
  name: string
  km: number
  type: RunType | null
  source: TypeSource | null
}

export type SessionStatus = PlanVerdict | 'done-unknown' | 'missed' | 'skipped' | 'adjusted' | 'upcoming'

export interface RecapSession {
  workout: PlanWorkout
  status: SessionStatus
  runs: RecapRun[]
  /** jenis aktual yang dipakai untuk perbandingan (yang paling berat di tanggal itu) */
  actual: RunType | null
  actualSource: TypeSource | null
}

export interface RecapMix {
  easyKm: number
  moderateKm: number
  hardKm: number
  unknownKm: number
  /** % santai dari km yang jenisnya diketahui; null bila tidak ada ATAU (10M) km berjenis < MIX_MIN_KNOWN dari total */
  easyPct: number | null
  /** 10M: lari berjenis / semua lari (untuk keterangan "dari N/M lari") */
  typedRuns: number
  totalRuns: number
}

/** 10M: porsi santai hanya ditampilkan bila ≥ 50% km periode itu jenisnya diketahui — 1 dari 3 lari tidak mewakili minggu itu */
export const MIX_MIN_KNOWN = 0.5

export interface Recap {
  from: string
  /** eksklusif */
  to: string
  runs: RecapRun[]
  sessions: RecapSession[]
  /** lari yang tidak dipakai sesi terencana mana pun (termasuk sesi ±1 hari) */
  extras: RecapRun[]
  actualKm: number
  plannedKm: number | null
  mix: RecapMix
  plannedEasyPct: number | null
  counts: { planned: number; done: number; match: number; harder: number; easier: number; different: number; unknown: number; missed: number; skipped: number; adjusted: number; upcoming: number }
  /** lari yang jenisnya masih saran (belum dikonfirmasi) */
  suggestedOnly: number
  /** lari tanpa jenis (tanpa rekaman & belum dipilih) */
  untyped: number
  /** kalimat ringkas faktual */
  headline: string
}

const r1 = (v: number) => Math.round(v * 10) / 10
const RANK: Record<Intensity, number> = { easy: 0, moderate: 1, hard: 2 }

function mixOf(runs: readonly { km: number; type: RunType | null }[]): RecapMix {
  const m = { easyKm: 0, moderateKm: 0, hardKm: 0, unknownKm: 0 }
  for (const r of runs) {
    const i = r.type ? INTENSITY_OF[r.type] : null
    if (i === 'easy') m.easyKm += r.km
    else if (i === 'moderate') m.moderateKm += r.km
    else if (i === 'hard') m.hardKm += r.km
    else m.unknownKm += r.km
  }
  const known = m.easyKm + m.moderateKm + m.hardKm
  const total = known + m.unknownKm
  const enough = known > 0 && known / total >= MIX_MIN_KNOWN
  // audit 15L: porsi dihitung per km; lari tanpa jarak tidak ikut jumlah "x/y lari"
  const withKm = runs.filter((r) => r.km > 0)
  const typedRuns = withKm.filter((r) => r.type && INTENSITY_OF[r.type]).length
  return { easyKm: r1(m.easyKm), moderateKm: r1(m.moderateKm), hardKm: r1(m.hardKm), unknownKm: r1(m.unknownKm), easyPct: enough ? Math.round((m.easyKm / known) * 100) : null, typedRuns, totalRuns: withKm.length }
}

/** Jenis yang direncanakan → intensitas (untuk porsi rencana). */
function plannedIntensity(w: PlanWorkout): Intensity {
  return w.kind === 'quality' || w.kind === 'race' ? 'hard' : 'easy'
}

export function buildRecap(input: {
  from: string
  to: string
  today: string
  /** 0.11.37: semua lari s.d. hari ini, bukan hanya periode ini — pencocokan lintas hari harus sama dengan Jadwal */
  activities: readonly Activity[]
  /** jenis efektif per activityId: dikonfirmasi atau saran */
  types: ReadonlyMap<string, { type: RunType; source: TypeSource }>
  /** sesi program aktif (boleh null = tanpa program) */
  workouts: readonly PlanWorkout[] | null
}): Recap {
  const { from, to, today } = input
  const toRun = (a: Activity): RecapRun => {
    const t = input.types.get(a.id) ?? null
    return { activityId: a.id, date: a.date, name: a.name, km: r1(a.distanceKm ?? 0), type: t?.type ?? null, source: t?.source ?? null }
  }
  const runs: RecapRun[] = input.activities
    .filter((a) => a.date >= from && a.date < to)
    .sort((a, b) => a.startTime - b.startTime)
    .map(toRun)
  // 0.11.37: lari yang dipakai sesi di hari sebelah (aturan yang sama dengan Jadwal)
  const byId = new Map(input.activities.map((a) => [a.id, a]))
  const moved = new Map<string, RecapRun>()
  for (const [id, m] of matchWorkouts(input.workouts ?? [], input.activities, [])) if (m.activityId) moved.set(id, toRun(byId.get(m.activityId)!))
  const movedRuns = new Set([...moved.values()].map((r) => r.activityId))
  const byDate = new Map<string, RecapRun[]>()
  for (const r of runs) if (!movedRuns.has(r.activityId)) byDate.set(r.date, [...(byDate.get(r.date) ?? []), r])

  // 0.11.53: jarak asli untuk penjumlahan; `RecapRun.km` sudah dibulatkan, hanya untuk ditampilkan per lari
  const rawKm = (r: RecapRun) => byId.get(r.activityId)?.distanceKm ?? 0

  const ws = (input.workouts ?? []).filter((w) => w.kind !== 'strength' && w.date >= from && w.date < to).sort((a, b) => a.date.localeCompare(b.date))
  const usedDates = new Set<string>()
  const sessions: RecapSession[] = ws.map((w) => {
    // 0.11.53: sesi yang dilewati / dijadikan istirahat tidak jadi "dijalani" karena ada lari di hari itu (sama dengan
    // effectiveStatus di Ringkas & Jadwal); larinya = lari tambahan
    if (w.status === 'skipped' || isRestLike(w)) return { workout: w, status: w.status === 'skipped' ? 'skipped' : 'adjusted', runs: [], actual: null, actualSource: null }
    const other = moved.get(w.id)
    const rs = other ? [other] : usedDates.has(w.date) ? [] : (byDate.get(w.date) ?? [])
    if (rs.length && !other) usedDates.add(w.date)
    if (!rs.length) {
      const status: SessionStatus = w.date < today ? (w.status === 'done' ? 'done-unknown' : 'missed') : w.status === 'done' ? 'done-unknown' : 'upcoming'
      return { workout: w, status, runs: [], actual: null, actualSource: null }
    }
    const typed = rs.filter((r) => r.type !== null)
    if (!typed.length) return { workout: w, status: 'done-unknown', runs: rs, actual: null, actualSource: null }
    // jenis paling berat di tanggal itu yang dibandingkan
    const top = [...typed].sort((a, b) => (RANK[INTENSITY_OF[b.type!] ?? 'easy'] ?? 0) - (RANK[INTENSITY_OF[a.type!] ?? 'easy'] ?? 0))[0]!
    // sesi yang disesuaikan jadi easy dibandingkan dengan versi easy-nya
    const cmp = w.adjustment?.decision === 'applied' && w.adjustment.to === 'easy' ? { ...w, kind: 'easy' as const, title: 'Easy run' } : w
    return { workout: w, status: comparePlan(cmp, top.type!), runs: rs, actual: top.type, actualSource: top.source }
  })
  const extras = input.workouts ? runs.filter((r) => !movedRuns.has(r.activityId) && !usedDates.has(r.date)) : []

  const c = { planned: sessions.filter((s) => !isRestLike(s.workout)).length, done: 0, match: 0, harder: 0, easier: 0, different: 0, unknown: 0, missed: 0, skipped: 0, adjusted: 0, upcoming: 0 }
  for (const s of sessions) {
    if (s.status === 'match' || s.status === 'harder' || s.status === 'easier' || s.status === 'different') {
      c.done++
      c[s.status]++
    } else if (s.status === 'done-unknown') {
      c.done++
      c.unknown++
    } else c[s.status]++
  }

  const actualKm = r1(runs.reduce((t, r) => t + rawKm(r), 0))
  // 0.11.37: rencana setelah "Pakai saran", sama dengan Jadwal
  const eff = effectiveAll(ws)
  const pk = eff.reduce((t, w) => t + (w.distanceKm ?? 0), 0)
  const plannedKm = input.workouts ? r1(pk) : null
  const pEasy = eff.filter((w) => plannedIntensity(w) === 'easy').reduce((t, w) => t + (w.distanceKm ?? 0), 0)
  const mix = mixOf(runs.map((r) => ({ km: rawKm(r), type: r.type })))

  const parts: string[] = []
  if (c.planned) {
    const due = c.planned - c.upcoming
    parts.push(`${c.done} dari ${due} sesi terencana dijalani`)
    if (c.harder) parts.push(`${c.harder} lebih berat`)
    if (c.easier) parts.push(`${c.easier} lebih ringan`)
    if (c.different) parts.push(`${c.different} beda jenis`)
    if (c.missed) parts.push(`${c.missed} terlewat`)
  } else parts.push(`${runs.filter((r) => r.km > 0).length} lari`)
  if (c.adjusted) parts.push(`${c.adjusted} diistirahatkan (kondisi badan)`)
  if (extras.length) parts.push(`${extras.length} lari tambahan`)
  if (mix.easyPct !== null) parts.push(`porsi santai ${mix.easyPct}%${pk > 0 ? ` (rencana ${Math.round((pEasy / pk) * 100)}%)` : ''}`)

  return {
    from,
    to,
    runs,
    sessions,
    extras,
    actualKm,
    plannedKm,
    mix,
    plannedEasyPct: pk > 0 ? Math.round((pEasy / pk) * 100) : null,
    counts: c,
    suggestedOnly: runs.filter((r) => r.source === 'suggested').length,
    untyped: runs.filter((r) => r.type === null).length,
    headline: parts.join(' · '),
  }
}

export const STATUS_LABEL: Record<SessionStatus, string> = {
  match: 'Sesuai',
  harder: 'Lebih berat',
  easier: 'Lebih ringan',
  different: 'Beda jenis',
  'done-unknown': 'Dijalani (jenis belum diketahui)',
  missed: 'Terlewat',
  skipped: 'Dilewati',
  adjusted: 'Disesuaikan',
  upcoming: 'Akan datang',
}
