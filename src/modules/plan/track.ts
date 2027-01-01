/**
 * Pelacakan program: pencocokan dengan lari Strava/strength, ringkasan mingguan, dan penahanan volume otomatis.
 * Volume yang terlewat TIDAK dikejar — minggu berikutnya ditahan, bukan ditambah.
 */
import { weekStart } from '../training/fitness'
import type { Activity, PlanWorkout, StrengthSession, TrainingPlan } from '../storage/types'
import { effectiveAll, effectiveWorkout, isRestLike } from './effective'
import { addDays, runKm, shortenKm } from './generate'

export interface WorkoutMatch {
  by: 'activity' | 'strength'
  km: number | null
  label: string
  /** 15G: lari dari hari lain (±1 hari) yang dipakai untuk sesi ini */
  runDate?: string
  activityId?: string
}

/** Cukup untuk pencocokan (peta latihan memakai bentuk ringkas). */
export type MatchRun = Pick<Activity, 'date' | 'distanceKm'> & Partial<Pick<Activity, 'id' | 'name' | 'runType'>>

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000)
const RUN_CAT: Partial<Record<string, string>> = { easy: 'easy', recovery: 'easy', long: 'long', tempo: 'quality', interval: 'quality', fartlek: 'quality' }
const KIND_CAT: Partial<Record<PlanWorkout['kind'], string>> = { easy: 'easy', strides: 'easy', long: 'long', quality: 'quality' }
/** Sesi lari yang masih bisa dicocokkan dengan lari di hari lain. */
const openRunSession = (w: PlanWorkout) =>
  w.kind !== 'strength' && w.kind !== 'race' && w.status === 'planned' && !w.noAutoMatch && !w.edit?.rest && !(w.adjustment?.decision === 'applied' && w.adjustment.to === 'rest')
/** 0.11.8: sesi berat (tempo/interval) dari hari lain hanya dipenuhi lari berat; jenis yang belum dikonfirmasi tetap boleh. */
const canServe = (a: MatchRun, w: PlanWorkout) =>
  !a.runType || effectiveWorkout(w).kind !== 'quality' || RUN_CAT[a.runType.type] === 'quality'
/** Senin minggu pertama program — lari sebelum tanggal ini bukan bagian program. */
export const firstWeek = (workouts: readonly PlanWorkout[]) => workouts.reduce((m, w) => (w.week < m ? w.week : m), '9999-12-31')
/** Hari yang punya rencana lari sendiri (lari di hari itu milik sesi itu). 0.11.37: baris istirahat bukan rencana lari. */
const runPlanDay = (w: PlanWorkout) => w.kind !== 'strength' && w.status !== 'skipped' && !isRestLike(w)
/** 0.11.37: lari di hari istirahat hanya menggantikan sesi sebelahnya bila jaraknya ≥ 60% sesi itu (lari iseng 3 km ≠ long run). */
const REST_DAY_MIN = 0.6
const longEnough = (a: MatchRun, w: PlanWorkout) => (a.distanceKm ?? 0) >= (effectiveWorkout(w).distanceKm ?? 0) * REST_DAY_MIN

export type EffectiveStatus = 'done' | 'skipped' | 'adjusted' | 'missed' | 'planned'

/**
 * Workout ↔ aktivitas di tanggal yang sama (lari ↔ lari, strength ↔ sesi strength selesai).
 * 15G: lalu lintas hari — lari di hari TANPA rencana lari sendiri dipakai untuk sesi lari ±1 hari yang belum ada larinya
 * (satu lari = satu sesi; jenis yang cocok didahulukan, lalu sesi yang lebih dulu). Bukan lomba/strength,
 * bukan sesi Lewati/istirahat, bukan sesi yang pencocokannya dibatalkan pengguna.
 * 0.11.8: sesi berat hanya dari lari berat (`canServe`); lari sebelum minggu pertama program tidak dipakai.
 * 0.11.37: hari yang dijadikan istirahat diperlakukan seperti hari tanpa rencana; lari yang tidak dipakai sesi sebelahnya tetap di baris istirahat.
 * `from` wajib diisi `firstWeek(semua sesi)` bila `workouts` hanya sebagian program.
 */
export function matchWorkouts(workouts: readonly PlanWorkout[], activities: readonly MatchRun[], strength: readonly StrengthSession[], from = firstWeek(workouts)): Map<string, WorkoutMatch> {
  const runsByDate = new Map<string, MatchRun[]>()
  for (const a of activities) runsByDate.set(a.date, [...(runsByDate.get(a.date) ?? []), a])
  const strByDate = new Map<string, StrengthSession[]>()
  for (const s of strength) if (s.finishedAt !== null) strByDate.set(s.date, [...(strByDate.get(s.date) ?? []), s])
  const out = new Map<string, WorkoutMatch>()
  const sameDay = (w: PlanWorkout, rs: readonly MatchRun[] | undefined) => {
    if (!rs?.length) return
    const km = rs.reduce((t, a) => t + (a.distanceKm ?? 0), 0)
    out.set(w.id, { by: 'activity', km: Math.round(km * 10) / 10, label: rs.length > 1 ? `${rs.length} lari` : rs[0]!.name || 'Lari' })
  }
  for (const w of workouts) {
    if (w.kind === 'strength') {
      const s = strByDate.get(w.date)
      if (s?.length) out.set(w.id, { by: 'strength', km: null, label: s.map((x) => x.name).join(', ') })
    } else if (!isRestLike(w)) sameDay(w, runsByDate.get(w.date))
  }
  // 15G: lintas hari
  const planned = new Set(workouts.filter(runPlanDay).map((w) => w.date))
  const restDays = new Set(workouts.filter((w) => w.kind !== 'strength' && isRestLike(w)).map((w) => w.date))
  const used = new Set<MatchRun>()
  const free = activities.filter((a) => a.date >= from && !planned.has(a.date) && (a.distanceKm ?? 0) > 0).sort((a, b) => a.date.localeCompare(b.date))
  for (const a of free) {
    const cands = workouts.filter((w) => !out.has(w.id) && openRunSession(w) && canServe(a, w) && Math.abs(dayDiff(a.date, w.date)) === 1 && (!restDays.has(a.date) || longEnough(a, w)))
    if (!cands.length) continue
    const cat = a.runType ? RUN_CAT[a.runType.type] : undefined
    cands.sort((x, y) => Number(cat !== undefined && KIND_CAT[y.kind] === cat) - Number(cat !== undefined && KIND_CAT[x.kind] === cat) || x.date.localeCompare(y.date))
    const w = cands[0]!
    out.set(w.id, { by: 'activity', km: a.distanceKm !== null ? Math.round(a.distanceKm * 10) / 10 : null, label: a.name || 'Lari', runDate: a.date, ...(a.id ? { activityId: a.id } : {}) })
    used.add(a)
  }
  for (const w of workouts) if (w.kind !== 'strength' && isRestLike(w)) sameDay(w, runsByDate.get(w.date)?.filter((a) => !used.has(a)))
  return out
}

export function effectiveStatus(w: PlanWorkout, match: WorkoutMatch | undefined, today: string): EffectiveStatus {
  if (w.status === 'skipped') return 'skipped'
  if (w.status === 'done' || match) return 'done'
  // 12A: diubah jadi istirahat (manual / mode minggu) → bukan "terlewat"
  if (w.edit?.rest) return 'adjusted'
  // disesuaikan jadi istirahat karena kondisi badan → bukan "terlewat"
  if (w.adjustment?.decision === 'applied' && w.adjustment.to === 'rest') return 'adjusted'
  return w.date < today ? 'missed' : 'planned'
}

export interface WeekSummary {
  week: string
  phase: PlanWorkout['phase']
  plannedKm: number
  /** Total km semua lari tercatat di minggu itu */
  actualKm: number
  keyPlanned: number
  keyDone: number
  strengthPlanned: number
  strengthDone: number
  /** actual / planned; null bila minggu belum lewat atau tidak ada rencana lari */
  compliance: number | null
}

export function weekSummaries(workouts: readonly PlanWorkout[], activities: readonly Activity[], matches: Map<string, WorkoutMatch>, today: string): WeekSummary[] {
  const weeks = [...new Set(workouts.map((w) => w.week))].sort()
  return weeks.map((week) => {
    // 15P: sesi yang disesuaikan (Pakai saran) dihitung dari versi efektifnya
    const ws = effectiveAll(workouts.filter((w) => w.week === week))
    const end = addDays(week, 7)
    const actualKm = Math.round(activities.filter((a) => a.date >= week && a.date < end).reduce((s, a) => s + (a.distanceKm ?? 0), 0) * 10) / 10
    const plannedKm = runKm(ws)
    const keys = ws.filter((w) => w.key && !isRestLike(w))
    const done = (w: PlanWorkout) => effectiveStatus(w, matches.get(w.id), today) === 'done'
    // 0.11.37: strength yang diistirahatkan tidak dihitung, kecuali tetap dikerjakan
    const strs = ws.filter((w) => w.kind === 'strength' && (!isRestLike(w) || done(w)))
    const phase = ws.find((w) => w.kind !== 'strength')?.phase ?? ws[0]!.phase
    return {
      week,
      phase,
      plannedKm,
      actualKm,
      keyPlanned: keys.length,
      keyDone: keys.filter(done).length,
      strengthPlanned: strs.length,
      strengthDone: strs.filter(done).length,
      compliance: end <= today && plannedKm > 0 ? actualKm / plannedKm : null,
    }
  })
}

export interface HoldResult {
  plan: TrainingPlan
  changed: PlanWorkout[]
}

const LIGHT = new Set(['taper', 'race', 'recovery'])

/**
 * Dievaluasi sekali per minggu (saat aplikasi dibuka): bila minggu lalu < 60% volume tercapai atau ≥ 2 sesi kunci
 * terlewat, volume minggu ini ditahan di level sebelumnya. Kenaikan juga dibatasi max(10%, 3 km) dari level terakhir.
 * "Tercatat" = lari hasil import + workout yang ditandai Selesai secara manual. Bila belum ada data apa pun
 * untuk minggu lalu (arsip Strava belum diperbarui), minggu ini tidak dinilai.
 * Hasil null = tidak ada yang perlu disimpan.
 */
export function evaluateHold(plan: TrainingPlan, workouts: readonly PlanWorkout[], activities: readonly Activity[], strength: readonly StrengthSession[], today: string): HoldResult | null {
  const week = weekStart(today)
  if (plan.evaluatedWeeks.includes(week)) return null
  const mark = (extra: Partial<TrainingPlan> = {}): TrainingPlan => markWeek(plan, week, extra)
  const b = weekBasis(plan, workouts, activities, strength, today)
  if ('skip' in b) return { plan: mark(), changed: [] }
  const { low, base, planned, adjustable, compliance, missedKey } = b
  const cap = low ? base : Math.max(base * 1.1, base + 3)
  if (planned <= cap + 0.5) return { plan: mark(), changed: [] }
  const changed = scaleTo(adjustable, planned, cap)
  const toKm = Math.round((planned - runKm(adjustable) + runKm(changed)) * 10) / 10
  if (!changed.length || toKm >= planned) return { plan: mark(), changed: [] }
  const reason = low ? lowReason(compliance, missedKey) : 'Kenaikan volume dibatasi ±10% dari level minggu sebelumnya.'
  // 15P: jarak asli disimpan supaya penahanan bisa dikembalikan (undoHold)
  const orig = adjustable.map((w) => ({ id: w.id, km: w.distanceKm }))
  return { plan: mark({ holds: [...plan.holds, { week, reason, fromKm: planned, toKm, orig }], updatedAt: plan.updatedAt }), changed }
}

export const markWeek = (plan: TrainingPlan, week: string, extra: Partial<TrainingPlan> = {}): TrainingPlan => ({ ...plan, ...extra, evaluatedWeeks: [...plan.evaluatedWeeks, week].slice(-60) })

export const lowReason = (compliance: number, missedKey: number) =>
  `Minggu lalu tercatat ${Math.round(compliance * 100)}% dari volume rencana${missedKey >= 2 ? ` dan ${missedKey} sesi kunci terlewat` : ''}. Volume minggu ini ditahan di level sebelumnya; volume yang terlewat tidak dikejar.`

/** Sesi minggu ini yang boleh diubah otomatis: lari yang masih direncanakan, hari ini atau sesudahnya, belum disesuaikan/diedit. */
export const adjustableOf = (cur: readonly PlanWorkout[], today: string) =>
  cur.filter((w) => w.kind !== 'strength' && w.kind !== 'race' && w.status === 'planned' && w.date >= today && !w.adjustment && !w.edit)

/** Skala jarak `adjustable` supaya total minggu (planned) turun ke `target`. Kosong bila tidak bisa. */
export function scaleTo(adjustable: readonly PlanWorkout[], planned: number, target: number): PlanWorkout[] {
  const adjKm = runKm(adjustable)
  if (adjKm <= 0) return []
  const factor = Math.max(0, target - (planned - adjKm)) / adjKm
  // sesi berbasis menit (tanpa km) tidak diubah
  return adjustable.map((w) => (w.distanceKm === null ? w : { ...w, distanceKm: shortenKm(w.distanceKm, factor) }))
}

export type WeekBasis =
  | { skip: string }
  | { week: string; prevWeek: string; cur: PlanWorkout[]; prev: PlanWorkout[]; planned: number; base: number; low: boolean; compliance: number; missedKey: number; adjustable: PlanWorkout[] }

/**
 * Dasar penilaian minggu (dipakai penahanan lama & 15P tahap 2): kepatuhan minggu lalu terhadap sesi efektif,
 * level volume sebelumnya (rencana awal) dan sesi yang boleh diubah. `skip` = minggu ini tidak dinilai (alasannya).
 */
export function weekBasis(plan: TrainingPlan, workouts: readonly PlanWorkout[], activities: readonly Activity[], strength: readonly StrengthSession[], today: string): WeekBasis {
  const week = weekStart(today)
  const cur = workouts.filter((w) => w.week === week)
  const prevWeek = addDays(week, -7)
  // 15P: minggu lalu dinilai terhadap sesi efektif — saran yang dipakai (istirahat / easy / dipendekkan) bukan "terlewat"
  const prev = effectiveAll(workouts.filter((w) => w.week === prevWeek))
  const prevRaw = workouts.filter((w) => w.week === prevWeek)
  const prev2 = workouts.filter((w) => w.week === addDays(week, -14))
  const curPhase = cur.find((w) => w.kind !== 'strength')?.phase
  const prevPhase = prev.find((w) => w.kind !== 'strength')?.phase
  if (!cur.length || !prev.length || !curPhase || !prevPhase || plan.startDate > prevWeek) return { skip: 'Minggu pertama program belum punya minggu lalu untuk dinilai.' }
  if (LIGHT.has(curPhase) || LIGHT.has(prevPhase)) return { skip: 'Minggu taper, lomba atau pemulihan tidak dinilai — jadwal mengikuti rencana.' }
  const plannedPrev = runKm(prev)
  if (plannedPrev <= 0) return { skip: 'Minggu lalu tidak ada lari terjadwal.' }
  // Tanpa data minggu lalu (belum import Strava terbaru & tidak ada tanda manual) → tidak bisa dinilai, jangan menahan.
  const manual = prev.filter((w) => w.status !== 'planned')
  const fresh = activities.some((a) => a.date >= prevWeek)
  if (!fresh && !manual.length) return { skip: 'Belum ada lari minggu lalu yang tercatat — impor data terbaru supaya minggu bisa dinilai.' }
  const matches = matchWorkouts(prev, activities, strength, firstWeek(workouts))
  const importedKm = activities.filter((a) => a.date >= prevWeek && a.date < week).reduce((s, a) => s + (a.distanceKm ?? 0), 0)
  const markedKm = runKm(prev.filter((w) => w.status === 'done' && !matches.has(w.id)))
  const missedKey = prev.filter((w) => w.key && w.kind !== 'race' && !isRestLike(w) && effectiveStatus(w, matches.get(w.id), today) !== 'done').length
  const compliance = (importedKm + markedKm) / plannedPrev
  // batas kenaikan memakai rencana awal (progresi program); kepatuhan memakai sesi efektif di atas
  const base = Math.max(runKm(prevRaw), runKm(prev2))
  return { week, prevWeek, cur, prev, planned: runKm(effectiveAll(cur)), base, low: compliance < 0.6 || missedKey >= 2, compliance, missedKey, adjustable: adjustableOf(cur, today) }
}

/**
 * 15P: kembalikan volume yang ditahan — jarak asli dipulihkan untuk sesi yang masih direncanakan dan belum diubah.
 * Penahanan ditandai `undone` (minggu itu tidak dievaluasi ulang). null = tidak ada yang bisa dikembalikan.
 */
export function undoHold(plan: TrainingPlan, workouts: readonly PlanWorkout[], week: string): HoldResult | null {
  const h = plan.holds.find((x) => x.week === week && !x.undone)
  if (!h?.orig?.length) return null
  const byId = new Map(workouts.map((w) => [w.id, w]))
  const changed = h.orig.flatMap((o) => {
    const w = byId.get(o.id)
    return w && w.status === 'planned' && !w.adjustment && !w.edit ? [{ ...w, distanceKm: o.km }] : []
  })
  return { plan: { ...plan, holds: plan.holds.map((x) => (x === h ? { ...x, undone: true as const } : x)) }, changed }
}
