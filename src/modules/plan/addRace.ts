/**
 * v0.10.56: tambah lomba ke program aktif TANPA mengganti target/tujuan & tanpa susun ulang.
 * Lomba tambahan selalu "santai" (tidak membentuk siklus, tanpa taper). Hanya minggu lomba itu yang berubah,
 * dengan aturan yang sama seperti generator (insertFunRaces): lari di hari itu diganti; bila hari itu bukan hari
 * lari, satu easy run terdekat minggu itu dihapus; lomba ≥ 8 km juga menggantikan long run minggu itu.
 * Sesi yang diganti disimpan di `race.added.removed` supaya bisa dikembalikan persis saat lomba dihapus.
 */
import type { PlanRace, PlanWorkout, TrainingPlan } from '../storage/types'
import { addDays, daysBetween, isFunRace, planRaces, raceDraft, type Draft } from './generate'
import { isRestLike } from './effective'
import { weekStart } from '../training/fitness'

export interface AddRaceInput {
  name: string
  date: string
  distanceKm: number
  targetSec: number | null
}
export type AddRacePlan =
  | { ok: true; race: PlanRace; draft: Draft; removed: PlanWorkout[]; warnings: string[] }
  | { ok: false; error: string }

const fmtKm = (v: number) => `${v.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km`
const changeable = (w: PlanWorkout, today: string) => w.status === 'planned' && w.date >= today && w.kind !== 'strength'
/** 0.11.38: baris istirahat bukan lari — tidak bisa mewakili lari yang diganti lomba. */
const realRun = (w: PlanWorkout) => w.kind !== 'strength' && !isRestLike(w)

/** Rentang tanggal yang boleh: hari ini s.d. akhir program, dan sebelum acuan siklus bila program tanpa lomba PB. */
export function addRaceWindow(plan: TrainingPlan, workouts: readonly PlanWorkout[], today: string): { from: string; to: string } | null {
  const last = workouts.reduce<string | null>((m, w) => (m === null || w.date > m ? w.date : m), null)
  if (!last || last < today) return null
  const all = planRaces({ races: plan.races, goal: plan.goal })
  const pb = all.filter((r) => !isFunRace(r))
  const anchor = pb.length ? null : all.map((r) => r.date).sort().at(-1)
  const goalEnd = plan.goal && plan.goal.kind !== 'race' ? plan.goal.endDate : null
  const limits = [last, anchor ? addDays(anchor, -1) : null, goalEnd ? addDays(goalEnd, -1) : null].filter((x): x is string => !!x)
  const to = limits.sort()[0]!
  return to >= today ? { from: today, to } : null
}

export function planAddRace(plan: TrainingPlan, workouts: readonly PlanWorkout[], input: AddRaceInput, today: string, id: string, now: number): AddRacePlan {
  const win = addRaceWindow(plan, workouts, today)
  if (!win) return { ok: false, error: 'Program sudah hampir selesai — tidak ada tanggal yang bisa diisi lomba.' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { ok: false, error: 'Isi tanggal lomba.' }
  if (input.date < win.from || input.date > win.to) return { ok: false, error: `Tanggal harus antara hari ini dan ${win.to} (akhir program).` }
  if (!(input.distanceKm >= 1 && input.distanceKm <= 42.2)) return { ok: false, error: 'Jarak 1–42,2 km.' }
  if (input.targetSec !== null && !(input.targetSec > 0)) return { ok: false, error: 'Target waktu tidak valid.' }
  const all = planRaces({ races: plan.races, goal: plan.goal })
  if (all.some((r) => r.date === input.date) || workouts.some((w) => w.kind === 'race' && w.date === input.date))
    return { ok: false, error: 'Sudah ada lomba di tanggal itu.' }

  const week = weekStart(input.date)
  const inWeek = workouts.filter((w) => w.week === week)
  const removed: PlanWorkout[] = inWeek.filter((w) => w.date === input.date && changeable(w, today))
  const dayBefore = addDays(input.date, -1)
  if (!inWeek.some((w) => w.date === input.date && realRun(w))) {
    const easy = inWeek
      .filter((w) => w.kind === 'easy' && realRun(w) && w.date !== dayBefore && changeable(w, today))
      .sort((a, b) => Math.abs(daysBetween(a.date, input.date)) - Math.abs(daysBetween(b.date, input.date)) || a.date.localeCompare(b.date))[0]
    if (easy) removed.push(easy)
  }
  if (input.distanceKm >= 8) for (const w of inWeek) if (w.kind === 'long' && realRun(w) && changeable(w, today) && !removed.includes(w)) removed.push(w)

  const race: PlanRace = { id, name: input.name.trim() || 'Lomba', date: input.date, distanceKm: input.distanceKm, targetSec: input.targetSec, goal: 'fun', added: { at: now, removed } }
  const phase = inWeek.find((w) => w.kind !== 'strength')?.phase ?? inWeek[0]?.phase ?? 'base'
  const draft = raceDraft(race, { week, phase }, plan)

  const warnings: string[] = []
  const hardBefore = workouts.find((w) => w.date === dayBefore && w.kind === 'quality' && w.status === 'planned')
  if (hardBefore) warnings.push(`Sehari sebelumnya ada sesi berat (${hardBefore.title}) — ringankan atau pindahkan lewat "Ubah" di sesi itu.`)
  for (const r of all.filter((x) => !isFunRace(x))) {
    const d = daysBetween(input.date, r.date)
    if (d > 0 && d <= 10) warnings.push(`${d} hari sebelum ${r.name} — lari santai saja, jangan kejar waktu.`)
    if (d < 0 && d >= -7) warnings.push(`Masih masa pemulihan setelah ${r.name} — jalani sangat santai.`)
  }
  const longest = Math.max(plan.start.longestKm, ...workouts.filter((w) => (w.kind === 'long' || w.kind === 'race') && w.date <= input.date).map((w) => w.distanceKm ?? 0))
  if (input.distanceKm > longest + 0.05) warnings.push(`Lebih jauh dari lari terjauh di program sampai tanggal itu (${fmtKm(longest)}) — pertimbangkan jarak lebih pendek, atau jalani sangat santai (boleh jalan kaki).`)
  return { ok: true, race, draft, removed, warnings }
}

/** Hapus lomba tambahan: sesi pengganti dihapus, sesi yang digantikan (yang belum lewat) dikembalikan persis. */
export function planRemoveRace(plan: TrainingPlan, workouts: readonly PlanWorkout[], raceId: string, today: string): { ok: true; races: PlanRace[]; deleteIds: string[]; restore: PlanWorkout[] } | { ok: false; error: string } {
  const race = plan.races.find((r) => r.id === raceId)
  if (!race?.added) return { ok: false, error: 'Lomba ini bagian dari susunan program — ubah lewat "Ubah / susun ulang".' }
  if (race.date < today) return { ok: false, error: 'Lomba sudah lewat.' }
  const rw = workouts.filter((w) => w.kind === 'race' && w.date === race.date)
  if (rw.some((w) => w.status === 'done')) return { ok: false, error: 'Lomba sudah ditandai selesai.' }
  const ids = new Set(workouts.map((w) => w.id))
  return { ok: true, races: plan.races.filter((r) => r.id !== raceId), deleteIds: rw.map((w) => w.id), restore: race.added.removed.filter((w) => w.date >= today && !ids.has(w.id)) }
}

/** Saat program disusun ulang, lomba tambahan menjadi lomba santai biasa (sesi lama sudah tidak relevan). */
export const stripAdded = (races: readonly PlanRace[]): PlanRace[] => races.map(({ added: _added, ...r }) => r)
