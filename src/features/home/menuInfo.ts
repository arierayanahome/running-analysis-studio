import { buildTrainingMap } from '../../modules/trainingmap'
import type { ReadinessSummary } from '../../modules/readiness'
import { groupInsights, type Insight } from '../../modules/insights'
import type { Activity } from '../../modules/storage/types'
import type { WidgetSummary } from '../../modules/widget'

/** Paket Q: baris kecil di menu header. Semua dari data nyata; null = disembunyikan. */
const n1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const n0 = (v: number) => Math.round(v).toLocaleString('id-ID')
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const monthShort = (ym: string) => MON[Number(ym.slice(5, 7)) - 1] ?? ym

/** "Tidur 7,2 jam · HRV 48 ms" — angka pagi apa adanya (tanpa skor). */
export function readinessLine(r: ReadinessSummary): string | null {
  if (!r.hasMorning) return 'Isi angka pagi dari jam / Zepp'
  const get = (k: string) => r.metrics.find((m) => m.key === k)?.value ?? null
  const parts: string[] = []
  const sleep = get('sleep')
  if (sleep !== null) parts.push(`Tidur ${n1(sleep)} jam`)
  const hrv = get('hrv')
  const rhr = get('rhr')
  if (hrv !== null) parts.push(`HRV ${n0(hrv)} ms`)
  else if (rhr !== null) parts.push(`RHR ${n0(rhr)}`)
  return parts.length ? parts.join(' · ') : null
}

/** "1 perlu perhatian"; tanpa peringatan → null (angka di badge sudah cukup). */
/** 15A: baris menu — judul yang perlu perhatian; selain itu jumlah info; tanpa lari: kapan muncul. */
export function insightLine(insights: readonly Insight[], hasRuns: boolean): string | null {
  const g = groupInsights(insights)
  if (g.attention.length) return g.attention.map((i) => i.title).join(' · ')
  if (g.info.length) return `${g.info.length} info`
  if (!hasRuns) return NEEDS_RUNS
  return null
}

export const NEEDS_RUNS = 'Muncul setelah import lari'

/** "Des 84 km · +12% vs Nov" — pembanding: bulan lalu s.d. tanggal yang sama. */
export function progressLine(s: WidgetSummary | null): string | null {
  const cur = s?.months.at(-1)
  if (!s || !cur || !s.months.some((m) => m.km > 0)) return null
  const head = `${monthShort(cur.ym)} ${n0(cur.km)} km`
  const prev = s.prevToDate ?? null
  const prevYm = s.months.at(-2)?.ym
  if (!prev || prev <= 0 || !prevYm) return head
  const pct = Math.round(((cur.km - prev) / prev) * 100)
  return `${head} · ${pct > 0 ? '+' : pct < 0 ? '−' : '±'}${Math.abs(pct)}% vs ${monthShort(prevYm)}`
}

export interface PetaLine {
  title: string
  /** Senin–Minggu minggu ini: true = ada lari, false = tidak, null = belum lewat */
  week: (boolean | null)[]
  weekCount: number
}

/** "12 minggu · 34 hari lari" + titik 7 hari minggu ini. null bila belum ada lari sama sekali di 12 minggu. */
export function petaLine(activities: readonly Pick<Activity, 'date' | 'distanceKm'>[], today: string): PetaLine | null {
  const m = buildTrainingMap({ activities, today })
  if (m.runDays === 0) return null
  const last = m.weeks.at(-1)!
  const week = last.days.map((d) => (d.future ? null : d.km !== null))
  return { title: `${m.weeks.length} minggu · ${m.runDays} hari lari`, week, weekCount: week.filter((x) => x === true).length }
}
