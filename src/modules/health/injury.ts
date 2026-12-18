import { CENTER_AREAS, PAIN_AREAS, painLabel } from '../checkin/checkin'
import type { Checkin, Injury, PainArea, Side } from '../storage/types'

export const INJURY_LIMITS = { label: 80, notes: 2000 } as const
/** Grafik nyeri: sampai 14 hari setelah pulih. */
export const AFTER_DAYS = 14
/** Saran mencatat cedera: nyeri ≥ 4 di area yang sama, 3 check-in hari berturut-turut. */
export const SUGGEST_SCORE = 4
export const SUGGEST_DAYS = 3

const DAY = 86_400_000
const DATE = /^\d{4}-\d{2}-\d{2}$/
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`)
const addDays = (d: string, n: number) => new Date(ms(d) + n * DAY).toISOString().slice(0, 10)

export const injuryName = (i: Pick<Injury, 'area' | 'side'>) => painLabel(i)
export const isActive = (i: Pick<Injury, 'recoveredDate'>) => i.recoveredDate === null
/** Hari ke-N sejak mulai (hari mulai = hari ke-1); untuk yang sudah pulih: lama cedera. */
export const injuryDay = (i: Pick<Injury, 'startDate' | 'recoveredDate'>, today: string) => Math.round((ms(i.recoveredDate ?? today) - ms(i.startDate)) / DAY) + 1

export const sortInjuries = (xs: readonly Injury[]) =>
  [...xs].sort((a, b) => Number(isActive(b)) - Number(isActive(a)) || b.startDate.localeCompare(a.startDate) || b.createdAt - a.createdAt)

const sameSpot = (a: { area: PainArea; side: Side | null }, b: { area: PainArea; side: Side | null }) => a.area === b.area && a.side === b.side

export interface PainPoint {
  date: string
  /** skor 0–10 dari check-in; 0 bila check-in hari itu tidak melaporkan nyeri di area ini */
  score: number
  reported: boolean
}

/** Skor nyeri harian area+sisi cedera, dari check-in sejak mulai s/d pulih + 14 hari (atau hari ini). Hari tanpa check-in tidak diisi. */
export function painSeries(inj: Pick<Injury, 'area' | 'side' | 'startDate' | 'recoveredDate'>, checkins: readonly Checkin[], today: string): PainPoint[] {
  const end = inj.recoveredDate ? [addDays(inj.recoveredDate, AFTER_DAYS), today].sort()[0]! : today
  return checkins
    .filter((c) => c.date >= inj.startDate && c.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((c) => {
      const p = c.pain.find((x) => sameSpot(x, inj))
      return { date: c.date, score: p?.score ?? 0, reported: !!p }
    })
}

export interface PainSummary {
  n: number
  first: PainPoint | null
  last: PainPoint | null
  max: PainPoint | null
}
export function painSummary(pts: readonly PainPoint[]): PainSummary {
  const max = pts.reduce<PainPoint | null>((m, p) => (m === null || p.score > m.score ? p : m), null)
  return { n: pts.length, first: pts[0] ?? null, last: pts.at(-1) ?? null, max }
}

export interface InjurySuggestion {
  area: PainArea
  side: Side | null
  since: string
  scores: number[]
}

/**
 * Ajakan mencatat (bukan diagnosis): 3 check-in hari berturut-turut (berakhir ≤ 1 hari lalu) dengan nyeri ≥ 4
 * di area+sisi yang sama, dan belum ada cedera aktif di sana.
 */
export function injurySuggestions(checkins: readonly Checkin[], injuries: readonly Injury[], today: string): InjurySuggestion[] {
  const by = new Map(checkins.map((c) => [c.date, c]))
  const last = [today, addDays(today, -1)].find((d) => by.has(d))
  if (!last) return []
  const days = Array.from({ length: SUGGEST_DAYS }, (_, i) => addDays(last, i - SUGGEST_DAYS + 1))
  const cs = days.map((d) => by.get(d))
  if (cs.some((c) => !c)) return []
  const out: InjurySuggestion[] = []
  for (const p of cs.at(-1)!.pain) {
    if (p.score < SUGGEST_SCORE) continue
    const scores = cs.map((c) => c!.pain.find((x) => sameSpot(x, p))?.score ?? 0)
    if (scores.some((s) => s < SUGGEST_SCORE)) continue
    // sudah tercatat: cedera aktif, atau yang baru pulih setelah rentang nyeri ini dimulai
    if (injuries.some((i) => sameSpot(i, p) && (isActive(i) || i.recoveredDate! >= days[0]!))) continue
    out.push({ area: p.area, side: p.side, since: days[0]!, scores })
  }
  return out
}

export type InjuryInput = Pick<Injury, 'area' | 'side' | 'label' | 'startDate' | 'recoveredDate' | 'notes'>

export function injuryDraftError(x: InjuryInput, today: string): string | null {
  if (!PAIN_AREAS.includes(x.area)) return 'Pilih area cedera.'
  if (CENTER_AREAS.includes(x.area) ? x.side !== null : x.side !== 'L' && x.side !== 'R') return 'Pilih sisi kiri atau kanan.'
  if (!DATE.test(x.startDate)) return 'Tanggal mulai wajib diisi.'
  if (x.startDate > today) return 'Tanggal mulai tidak boleh di masa depan.'
  if (x.recoveredDate !== null) {
    if (!DATE.test(x.recoveredDate)) return 'Tanggal pulih tidak valid.'
    if (x.recoveredDate > today) return 'Tanggal pulih tidak boleh di masa depan.'
    if (x.recoveredDate < x.startDate) return 'Tanggal pulih tidak boleh sebelum tanggal mulai.'
  }
  if (x.label.length > INJURY_LIMITS.label) return `Keterangan maksimal ${INJURY_LIMITS.label} karakter.`
  if (x.notes.length > INJURY_LIMITS.notes) return `Catatan maksimal ${INJURY_LIMITS.notes} karakter.`
  return null
}

export function validInjuryRow(v: unknown): v is Injury {
  const r = v as Injury
  return (
    !!r &&
    typeof r === 'object' &&
    typeof r.id === 'string' &&
    r.id.length > 0 &&
    r.id.length <= 64 &&
    typeof r.label === 'string' &&
    typeof r.notes === 'string' &&
    (r.side === null || r.side === 'L' || r.side === 'R') &&
    (r.recoveredDate === null || typeof r.recoveredDate === 'string') &&
    typeof r.startDate === 'string' &&
    typeof r.createdAt === 'number' &&
    typeof r.updatedAt === 'number' &&
    injuryDraftError(r, '9999-12-31') === null
  )
}
