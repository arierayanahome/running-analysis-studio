/**
 * Paket B — Rekap tahunan. Murni dari data di HP; tanpa skor total, angka yang tidak diketahui = null ("—").
 * Rekor = segmen GPS tercepat atau hasil lomba (sumber selalu disebut). Kebugaran hanya bila keyakinannya bukan rendah.
 */
import type { Confidence } from '../streams/monthly'

export const REKAP_SEEN_KEY = 'rekapSeen'
export type BestKey = '1k' | '5k' | '10k' | 'half'
export const BEST_LABEL: Record<BestKey, string> = { '1k': '1K', '5k': '5K', '10k': '10K', half: '21K' }
const BEST_KM: Record<BestKey, number> = { '1k': 1, '5k': 5, '10k': 10, half: 21.0975 }
const SEG_LABEL: Record<string, BestKey> = { '1 km': '1k', '5 km': '5k', '10 km': '10k', Half: 'half' }

export interface RekapRun {
  id: string
  date: string
  distanceKm: number | null
  movingSec: number | null
  elapsedSec: number | null
  elevationGainM: number | null
}
export interface RekapSegment { label: string; timeSec: number; date: string }
export interface RekapRaceIn { name: string; date: string; distanceKm: number; targetSec: number | null; timeSec: number | null }
export interface RekapInput {
  year: string
  today: string
  runs: readonly RekapRun[]
  segments: readonly RekapSegment[]
  races: readonly RekapRaceIn[]
  fitness: { vdotStart: number | null; vdotEnd: number | null; vdotConfidence: Confidence | null; p5Start: number | null; p5End: number | null; p5Confidence: Confidence | null }
  strength: readonly { date: string; finished: boolean }[]
  cross: readonly { date: string; durationSec: number | null }[]
  shoes: readonly { name: string; km: number }[]
  checkins: readonly { date: string; sleepHours?: number | null; rhr?: number | null }[]
}

export interface RekapBest { key: BestKey; label: string; timeSec: number; date: string; source: 'gps' | 'race' }
export interface Rekap {
  year: string
  partial: boolean
  until: string
  total: { km: number; runs: number; days: number; movingSec: number | null; elevationM: number | null; longest: { km: number; date: string } | null }
  months: { ym: string; km: number; runs: number }[]
  bestMonth: { ym: string; km: number } | null
  consistency: { weeks: number; weeksActive: number; weeks3: number; weekStreak: number; dayStreak: number }
  bests: RekapBest[]
  races: { name: string; date: string; distanceKm: number; targetSec: number | null; timeSec: number | null; vsTargetSec: number | null }[]
  fitness: { vdot: { start: number | null; end: number | null; confidence: Confidence | null }; p5: { start: number | null; end: number | null; confidence: Confidence | null } }
  vsLast: { km: number; runs: number } | null
  shoes: { name: string; km: number }[]
  other: { strength: number; cross: number; crossMin: number | null }
  health: { days: number; sleepHours: number | null; rhr: number | null }
}

const DAY = 86_400_000
const dms = (d: string) => Date.parse(`${d}T00:00:00Z`)
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const monday = (d: string) => iso(dms(d) - ((new Date(dms(d)).getUTCDay() + 6) % 7) * DAY)
const r1 = (v: number) => Math.round(v * 10) / 10
const km = (r: RekapRun) => (r.distanceKm && r.distanceKm > 0 ? r.distanceKm : 0)
const avg = (xs: readonly (number | null | undefined)[], dp = 0) => {
  const v = xs.filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0)
  if (!v.length) return null
  const a = v.reduce((s, x) => s + x, 0) / v.length
  return Math.round(a * 10 ** dp) / 10 ** dp
}

/** Tahun yang punya lari, terbaru dulu (tahun berjalan selalu ada). */
export function rekapYears(runs: readonly Pick<RekapRun, 'date'>[], today: string): string[] {
  return [...new Set([today.slice(0, 4), ...runs.filter((r) => r.date <= today).map((r) => r.date.slice(0, 4))])].sort().reverse()
}

/** Chip Beranda: 20 Des – 31 Jan, untuk tahun yang direkap (Des → tahun ini, Jan → tahun lalu). */
export function rekapChipYear(today: string, seen: unknown): string | null {
  const md = today.slice(5)
  const y = md >= '12-20' ? today.slice(0, 4) : md <= '01-31' ? String(Number(today.slice(0, 4)) - 1) : null
  if (!y) return null
  return Array.isArray(seen) && seen.includes(y) ? null : y
}

function longestRun(sorted: readonly string[], step: (a: string, b: string) => boolean): number {
  let best = 0
  let cur = 0
  sorted.forEach((d, i) => {
    cur = i > 0 && step(sorted[i - 1]!, d) ? cur + 1 : 1
    best = Math.max(best, cur)
  })
  return best
}

const bestKeyOfRace = (d: number): BestKey | null => (Object.keys(BEST_KM) as BestKey[]).find((k) => k !== '1k' && Math.abs(BEST_KM[k] - d) <= (k === 'half' ? 0.5 : 0.25)) ?? null

export function buildRekap(x: RekapInput): Rekap {
  const { year: y, today } = x
  const end = `${y}-12-31`
  const until = today < end ? today : end
  const inY = (d: string) => d.startsWith(y) && d <= until
  const runs = x.runs.filter((r) => inY(r.date) && km(r) > 0)
  const days = [...new Set(runs.map((r) => r.date))].sort()
  const sum = (f: (r: RekapRun) => number | null) => {
    const v = runs.map(f).filter((n): n is number => typeof n === 'number' && n > 0)
    return v.length ? v.reduce((s, n) => s + n, 0) : null
  }
  const longest = runs.reduce<RekapRun | null>((m, r) => (!m || km(r) > km(m) ? r : m), null)
  const months = Array.from({ length: 12 }, (_, i) => {
    const ym = `${y}-${String(i + 1).padStart(2, '0')}`
    const rs = runs.filter((r) => r.date.startsWith(ym))
    return { ym, km: r1(rs.reduce((s, r) => s + km(r), 0)), runs: rs.length }
  })
  const top = months.reduce((m, c) => (c.km > m.km ? c : m), months[0]!)

  // minggu Senin yang bersinggungan dengan tahun ini s.d. `until`
  const weekRuns = new Map<string, number>()
  runs.forEach((r) => weekRuns.set(monday(r.date), (weekRuns.get(monday(r.date)) ?? 0) + 1))
  const weeks = Math.floor((dms(monday(until)) - dms(monday(`${y}-01-01`))) / (7 * DAY)) + 1
  const activeWeeks = [...weekRuns.keys()].sort()

  // rekor: segmen GPS & hasil lomba, ambil yang tercepat per jarak
  const bests = new Map<BestKey, RekapBest>()
  const offer = (b: RekapBest) => {
    const cur = bests.get(b.key)
    if (!cur || b.timeSec < cur.timeSec) bests.set(b.key, b)
  }
  x.segments.filter((s) => inY(s.date) && SEG_LABEL[s.label] && s.timeSec > 0).forEach((s) => { const k = SEG_LABEL[s.label]!; offer({ key: k, label: BEST_LABEL[k], timeSec: Math.round(s.timeSec), date: s.date, source: 'gps' }) })
  const races = x.races
    .filter((r) => inY(r.date))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => ({ ...r, vsTargetSec: r.timeSec !== null && r.targetSec ? Math.round(r.timeSec - r.targetSec) : null }))
  races.forEach((r) => { const k = bestKeyOfRace(r.distanceKm); if (k && r.timeSec) offer({ key: k, label: BEST_LABEL[k], timeSec: Math.round(r.timeSec), date: r.date, source: 'race' }) })

  // pembanding tahun lalu s.d. tanggal yang sama
  const py = String(Number(y) - 1)
  const md = until.slice(5)
  const prev = x.runs.filter((r) => r.date.startsWith(py) && r.date.slice(5) <= md && km(r) > 0)
  const ck = x.checkins.filter((c) => inY(c.date))
  const cross = x.cross.filter((c) => inY(c.date))
  const crossSec = cross.reduce((s, c) => s + (c.durationSec ?? 0), 0)

  return {
    year: y,
    partial: until < end,
    until,
    total: {
      km: r1(runs.reduce((s, r) => s + km(r), 0)),
      runs: runs.length,
      days: days.length,
      movingSec: sum((r) => r.movingSec),
      elevationM: (() => { const e = sum((r) => r.elevationGainM); return e === null ? null : Math.round(e) })(),
      longest: longest ? { km: r1(km(longest)), date: longest.date } : null,
    },
    months,
    bestMonth: top.km > 0 ? { ym: top.ym, km: top.km } : null,
    consistency: {
      weeks,
      weeksActive: activeWeeks.length,
      weeks3: [...weekRuns.values()].filter((n) => n >= 3).length,
      weekStreak: longestRun(activeWeeks, (a, b) => dms(b) - dms(a) === 7 * DAY),
      dayStreak: longestRun(days, (a, b) => dms(b) - dms(a) === DAY),
    },
    bests: (['1k', '5k', '10k', 'half'] as const).map((k) => bests.get(k)).filter((b): b is RekapBest => !!b),
    races,
    fitness: {
      vdot: { start: x.fitness.vdotStart, end: x.fitness.vdotEnd, confidence: x.fitness.vdotConfidence },
      p5: { start: x.fitness.p5Start, end: x.fitness.p5End, confidence: x.fitness.p5Confidence },
    },
    vsLast: prev.length ? { km: r1(prev.reduce((s, r) => s + km(r), 0)), runs: prev.length } : null,
    shoes: x.shoes.filter((s) => s.km > 0).map((s) => ({ name: s.name, km: r1(s.km) })).sort((a, b) => b.km - a.km),
    other: { strength: x.strength.filter((s) => s.finished && inY(s.date)).length, cross: cross.length, crossMin: crossSec > 0 ? Math.round(crossSec / 60) : null },
    health: { days: ck.length, sleepHours: avg(ck.map((c) => c.sleepHours), 1), rhr: avg(ck.map((c) => c.rhr)) },
  }
}
