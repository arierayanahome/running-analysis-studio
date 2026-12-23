/**
 * v0.10.52: saran program pencegahan dari pola nyeri di check-in harian.
 *
 * Muncul hanya untuk nyeri yang BERULANG tapi sedang tidak akut: nyeri akut tetap ditangani saran istirahat/periksa
 * (insight nyeri & ajakan catat cedera), dan penguatan tidak disarankan saat masih nyeri. Bukan diagnosis.
 */
import { painFlags, PAIN_LABEL, SIDE_LABEL } from '../checkin/checkin'
import type { Insight } from '../insights/home'
import type { Checkin, Injury, PainArea, Side, StrengthSession } from '../storage/types'
import { preventionFor } from '../strength/templates'
import { isActive, type InjurySuggestion } from './injury'

/** Jendela pengamatan & ambang: area yang sama dilaporkan nyeri ≥ 4 hari dalam 28 hari terakhir. */
export const PREVENT_WINDOW = 28
export const PREVENT_MIN_DAYS = 4
/** Program yang sudah dikerjakan dalam 14 hari terakhir tidak disarankan lagi. */
export const PREVENT_DONE_DAYS = 14

const DAY = 86_400_000
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)

export interface PreventionHint {
  area: PainArea
  /** sisi bila selalu sama; null = tengah atau kedua sisi */
  side: Side | null
  days: number
  maxScore: number
  templateId: string
  templateName: string
  minutes: number
}

export function preventionHint(input: {
  checkins: readonly Checkin[]
  injuries: readonly Injury[]
  suggestions: readonly InjurySuggestion[]
  strength: readonly StrengthSession[]
  today: string
}): PreventionHint | null {
  const { checkins, injuries, suggestions, strength, today } = input
  const from = shift(today, -(PREVENT_WINDOW - 1))
  const acute = new Set(painFlags(checkins, today).map((f) => f.key.split(':')[0]))
  const doneFrom = shift(today, -(PREVENT_DONE_DAYS - 1))
  const done = new Set(strength.filter((s) => s.finishedAt !== null && s.date >= doneFrom && s.templateId).map((s) => s.templateId!))
  const stats = new Map<PainArea, { days: number; max: number; sides: Set<Side | null> }>()
  for (const c of checkins) {
    if (c.date < from || c.date > today) continue
    const seen = new Set<PainArea>()
    for (const p of c.pain) {
      if (p.score <= 0 || p.area === 'other') continue
      const e = stats.get(p.area) ?? { days: 0, max: 0, sides: new Set() }
      if (!seen.has(p.area)) e.days++
      seen.add(p.area)
      e.max = Math.max(e.max, p.score)
      e.sides.add(p.side)
      stats.set(p.area, e)
    }
  }
  const cands: PreventionHint[] = []
  for (const [area, e] of stats) {
    if (e.days < PREVENT_MIN_DAYS || acute.has(area)) continue
    if (injuries.some((i) => i.area === area && isActive(i))) continue
    if (suggestions.some((s) => s.area === area)) continue
    const t = preventionFor(area).find((x) => !done.has(x.id))
    if (!t) continue
    const side = e.sides.size === 1 ? [...e.sides][0]! : null
    cands.push({ area, side, days: e.days, maxScore: e.max, templateId: t.id, templateName: t.name, minutes: t.minutes })
  }
  return cands.sort((a, b) => b.days - a.days || b.maxScore - a.maxScore)[0] ?? null
}

export const hintLabel = (h: Pick<PreventionHint, 'area' | 'side'>) => `${PAIN_LABEL[h.area].toLowerCase()}${h.side ? ` ${SIDE_LABEL[h.side]}` : ''}`

export function preventionInsight(h: PreventionHint | null): Insight | null {
  if (!h) return null
  return {
    id: `prevent-${h.area}`,
    tone: 'info',
    title: `Nyeri ${hintLabel(h)} berulang: ${h.days} dari ${PREVENT_WINDOW} hari`,
    text: `Dari check-in yang kamu isi (skor tertinggi ${h.maxScore}/10). Sekarang sedang tidak akut. Ini bukan diagnosis.`,
    confidence: 'medium',
    advice: `Program "${h.templateName}" (±${h.minutes} menit, 2× seminggu) melatih otot di sekitar area ini. Ini pencegahan, bukan pengobatan — lakukan saat tidak nyeri, dan periksakan ke dokter/fisio bila nyeri terus kembali. Ketuk untuk membuka programnya.`,
    to: ['training', 'strength', 'prevent', h.templateId],
  }
}
