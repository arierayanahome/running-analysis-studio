/**
 * Halaman Strength (Phase 14O): target mingguan, "terakhir dikerjakan", saran pencegahan dari catatan nyeri,
 * kelompok template (rumah/gym/tanpa alat), cari template, dan petunjuk dari Jadwal. Semua dari data di HP.
 */
import { PAIN_LABEL } from '../checkin/checkin'
import { parseCondition } from '../runcheck/runcheck'
import type { PainArea, PerformanceJournalEntry, PlanWorkout, StrengthSession, TrainingPlan } from '../storage/types'
import { isRestLike } from '../plan/effective'
import { exerciseById } from './exercises'
import type { SessionTemplate } from './types'
import { weekdayOf } from '../../lib/dates'

/** Catatan pencegahan menyarankan 2× seminggu — dipakai bila tidak ada program. */
export const STRENGTH_WEEK_TARGET = 2
/** 0.11.37: target mingguan = setelan program (sama dengan Beranda); null = program tanpa strength. */
export const strengthTarget = (plan: Pick<TrainingPlan, 'settings'> | null): number | null => (plan ? plan.settings.strengthPerWeek || null : STRENGTH_WEEK_TARGET)
/** Jendela catatan nyeri untuk saran program pencegahan. */
export const PAIN_WINDOW_DAYS = 14
/** Minimal berapa kali area dicatat nyeri agar program dipindah ke depan. */
export const PAIN_MIN_HITS = 2

const dayMs = 86_400_000
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`)
const toDate = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** Senin–Minggu minggu ini: hari mana ada sesi strength selesai. */
export function weekStrength(history: readonly StrengthSession[], today: string): { days: boolean[]; count: number; todayIdx: number } {
  const t = toMs(today)
  const todayIdx = weekdayOf(today)
  const monday = t - todayIdx * dayMs
  const days = Array.from({ length: 7 }, () => false)
  for (const s of history) {
    if (s.finishedAt === null) continue
    const i = Math.round((toMs(s.date) - monday) / dayMs)
    if (i >= 0 && i < 7) days[i] = true
  }
  return { days, count: days.filter(Boolean).length, todayIdx }
}

/** Tanggal terakhir tiap template dikerjakan (sesi selesai). */
export function templateLastDone(history: readonly StrengthSession[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const s of history) {
    if (s.finishedAt === null || !s.templateId) continue
    const cur = out.get(s.templateId)
    if (!cur || s.date > cur) out.set(s.templateId, s.date)
  }
  return out
}

export type TemplateFilter = 'all' | 'home' | 'gym' | 'none'
export const TEMPLATE_FILTERS: readonly TemplateFilter[] = ['all', 'home', 'gym', 'none']
export const TEMPLATE_FILTER_LABEL: Record<TemplateFilter, string> = { all: 'Semua', home: 'Rumah', gym: 'Gym', none: 'Tanpa alat' }

export const isGymTemplate = (t: SessionTemplate) => t.id === 'barbell' || t.id.endsWith('-gym')
export const isNoEquipTemplate = (t: SessionTemplate) => t.items.every((i) => (exerciseById(i.exerciseId)?.needs.length ?? 1) === 0)

export function matchesTemplateFilter(t: SessionTemplate, f: TemplateFilter): boolean {
  if (f === 'all') return true
  if (f === 'gym') return isGymTemplate(t)
  if (f === 'home') return !isGymTemplate(t)
  return isNoEquipTemplate(t)
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Cari template berdasarkan nama, deskripsi, atau area yang dituju (mis. "lutut" → Lutut pelari). */
export function searchTemplates(list: readonly SessionTemplate[], term: string): SessionTemplate[] {
  const q = norm(term.trim())
  if (q.length < 2) return []
  return list.filter((t) => norm([t.name, t.description, ...(t.prevent ?? []).map((a) => PAIN_LABEL[a])].join(' ')).includes(q))
}

/** Berapa kali tiap area dicatat "Ada nyeri" di Jurnal dalam 14 hari terakhir (satu hitungan per catatan). */
export function painCounts(journal: readonly PerformanceJournalEntry[], today: string): Map<PainArea, number> {
  const from = toDate(toMs(today) - (PAIN_WINDOW_DAYS - 1) * dayMs)
  const out = new Map<PainArea, number>()
  for (const e of journal) {
    if (!e.date || e.date < from || e.date > today) continue
    const { feel, pain } = parseCondition(e.bodyCondition ?? '')
    if (feel !== 'pain') continue
    for (const a of new Set(pain)) out.set(a, (out.get(a) ?? 0) + 1)
  }
  return out
}

export interface PreventionPick {
  t: SessionTemplate
  /** area yang cocok dengan catatan nyeri (≥ PAIN_MIN_HITS), terbanyak dulu */
  hits: { area: PainArea; count: number }[]
}

/** Program pencegahan diurutkan: yang cocok dengan catatan nyeri dulu (paling sering), sisanya urutan asli. */
export function rankPrevention(list: readonly SessionTemplate[], counts: ReadonlyMap<PainArea, number>): PreventionPick[] {
  const picks = list.map((t, i) => ({
    i,
    t,
    hits: (t.prevent ?? [])
      .map((area) => ({ area, count: counts.get(area) ?? 0 }))
      .filter((h) => h.count >= PAIN_MIN_HITS)
      .sort((a, b) => b.count - a.count),
  }))
  const score = (p: (typeof picks)[number]) => p.hits[0]?.count ?? 0
  return picks.sort((a, b) => score(b) - score(a) || a.i - b.i).map(({ t, hits }) => ({ t, hits }))
}

export const painBadge = (p: PreventionPick) => (p.hits[0] ? `Catatan nyeri: ${PAIN_LABEL[p.hits[0].area]} ${p.hits[0].count}×` : null)

const applied = (w: PlanWorkout) => (w.adjustment?.decision === 'applied' ? w.adjustment.to : null)
const active = (w: PlanWorkout) => w.status !== 'skipped' && !w.skip && !isRestLike(w)

/** Sesi strength di Jadwal hari ini (belum dilewati). */
export function todayStrength(workouts: readonly PlanWorkout[], today: string): PlanWorkout | null {
  return workouts.find((w) => w.date === today && w.kind === 'strength' && active(w)) ?? null
}

/** Catatan bila besok ada sesi kunci (lari keras, long run, lomba). */
export function tomorrowHint(workouts: readonly PlanWorkout[], today: string): string | null {
  const tm = toDate(toMs(today) + dayMs)
  const w = workouts.find((x) => x.date === tm && active(x) && applied(x) !== 'easy' && (x.kind === 'quality' || x.kind === 'long' || x.kind === 'race'))
  if (!w) return null
  const what = w.kind === 'race' ? 'lomba' : w.kind === 'long' ? 'long run' : 'lari keras'
  return `Besok ${what} — pilih sesi ringan atau jaga RPE ±7, jangan sampai habis.`
}

/** Template utama di kartu "Mulai latihan": dari Jadwal hari ini → terakhir dipakai → Pemula tanpa alat. */
export function startTemplateId(history: readonly StrengthSession[], planTemplateId: string | null, exists: (id: string) => boolean): { id: string; why: 'plan' | 'last' | 'first' } {
  if (planTemplateId && exists(planTemplateId)) return { id: planTemplateId, why: 'plan' }
  const last = [...history].filter((s) => s.finishedAt !== null && s.templateId && exists(s.templateId)).sort((a, b) => b.startedAt - a.startedAt)[0]
  if (last?.templateId) return { id: last.templateId, why: 'last' }
  return { id: 'beginner-bw', why: 'first' }
}
