/** 0.11.50: contoh pertanyaan Tanya AI mengikuti kondisi saat ini (dulu selalu 4 yang sama). */
import type { Activity, PlanRace, PlanWorkout } from '../storage/types'
import { addDays, daysBetween } from '../../lib/dates'
import type { ChatRun } from './settings'

export interface Suggestion {
  text: string
  /** pertanyaan tentang satu lari: data larinya ikut dikirim */
  run?: ChatRun
}

export const SUGGEST_COUNT = 4
const NEW_RUNNER = 10
const BREAK_DAYS = 7
const RACE_SOON = 14

/** Penanda lari di obrolan: tanggal & jarak saja — nama aktivitas tidak dikirim ke AI. */
export function runLabel(a: Pick<Activity, 'date' | 'distanceKm'>): string {
  const date = new Date(`${a.date}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  return `lari ${date}${a.distanceKm ? ` · ${a.distanceKm.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km` : ''}`
}

export const runRef = (a: Pick<Activity, 'id' | 'date' | 'distanceKm'>): ChatRun => ({ id: a.id, label: runLabel(a) })

/** Pertanyaan saat membahas satu lari. */
export function runSuggestions(run: ChatRun, has: { hr: boolean; stream: boolean; planned: boolean }): Suggestion[] {
  const t = ['Gimana hasil lari ini?']
  if (has.stream) t.push('Pace-nya rata atau kedodoran di akhir?')
  if (has.hr) t.push('HR-nya wajar nggak?')
  if (has.planned) t.push('Sesuai rencana nggak?')
  t.push('Dibanding lari sebelumnya gimana?', 'Sesi berikutnya enaknya apa?')
  return t.slice(0, SUGGEST_COUNT).map((text) => ({ text, run }))
}

export interface SuggestInput {
  today: string
  activities: readonly Pick<Activity, 'id' | 'date' | 'distanceKm' | 'startTime'>[]
  /** sesi efektif (setelah penyesuaian) */
  workouts: readonly Pick<PlanWorkout, 'date' | 'kind' | 'status'>[]
  races: readonly Pick<PlanRace, 'date'>[]
}

export function suggestions(i: SuggestInput): Suggestion[] {
  const out: Suggestion[] = []
  const runs = i.activities.filter((a) => a.date <= i.today)
  const last = runs.reduce<(typeof runs)[number] | null>((m, a) => (!m || a.startTime > m.startTime ? a : m), null)
  const gap = last ? daysBetween(last.date, i.today) : null
  if (last && gap !== null && gap <= 1) out.push({ text: gap === 0 ? 'Gimana lari tadi?' : 'Gimana lari kemarin?', run: runRef(last) })
  const race = i.races.map((r) => r.date).filter((d) => d >= i.today).sort()[0]
  const toRace = race ? daysBetween(i.today, race) : null
  if (toRace !== null && toRace <= RACE_SOON) out.push({ text: toRace === 0 ? 'Strategi pace buat lomba hari ini?' : `Strategi pace buat lomba ${toRace} hari lagi?` })
  if (gap !== null && gap >= BREAK_DAYS) out.push({ text: `Udah ${gap} hari nggak lari, mulai lagi dari mana?` })
  const open = i.workouts.filter((w) => w.status !== 'done' && w.status !== 'skipped')
  const tomorrow = open.find((w) => w.date === addDays(i.today, 1) && (w.kind === 'quality' || w.kind === 'long'))
  if (tomorrow) out.push({ text: tomorrow.kind === 'long' ? 'Siap long run besok?' : 'Siap latihan keras besok?' })
  if (!runs.length) out.push({ text: 'Baru mau mulai lari, langkah pertamanya apa?' })
  else if (runs.length < NEW_RUNNER) out.push({ text: 'Masih baru lari, seminggu idealnya berapa kali?' })
  if (gap !== null && gap < BREAK_DAYS) out.push({ text: 'Minggu ini terlalu berat nggak?' })
  if (toRace !== null && toRace > RACE_SOON) out.push({ text: 'Target lomba terdekat realistis?' })
  if (runs.length >= NEW_RUNNER) out.push({ text: 'Ringkas progres 4 minggu terakhir' })
  out.push({ text: 'Sesi apa yang pas buat besok?' }, { text: 'Cara tahu pace lari santai yang pas?' }, { text: 'Pemanasan sebelum lari ngapain aja?' })
  return out.slice(0, SUGGEST_COUNT)
}
