/**
 * Battle mode historis (Phase 9F): bandingkan riwayat lari dua profil (saya / profil dari ZIP Strava orang lain).
 * Hanya angka dari activities.csv (tanggal, jarak, waktu) — tanpa rute, HR, atau nama aktivitas.
 * Pemenang hanya per metrik; TIDAK ada skor total / pemenang keseluruhan.
 */
import type { Activity, BattleRun } from '../storage/types'

export type BattleMode = 'year' | '12m' | 'all' | 'start'
export const MODE_LABEL: Record<BattleMode, string> = { year: 'Tahun ini', '12m': '12 bulan', all: 'Semua', start: 'Sejak mulai' }
/** Rentang jarak "lari utuh" yang dihitung sebagai usaha 5K / 10K (CSV tidak punya segmen). */
export const EFFORT_BAND: Record<'5k' | '10k', [number, number]> = { '5k': [4.8, 5.5], '10k': [9.5, 11] }
export const MAX_PROFILES = 8
export const NAME_MAX = 30

const DAY = 86_400_000
const dms = (d: string) => Date.parse(`${d}T00:00:00Z`)
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const addD = (d: string, n: number) => iso(dms(d) + n * DAY)
const mondayOf = (d: string) => addD(d, -((new Date(dms(d)).getUTCDay() + 6) % 7))
const r1 = (v: number) => Math.round(v * 10) / 10

export function cleanProfileName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}
export function validateProfileName(raw: string, existing: readonly string[]): string | null {
  const n = cleanProfileName(raw)
  if (!n) return 'Isi nama panggilan.'
  if (n.length > NAME_MAX) return `Nama maksimal ${NAME_MAX} karakter.`
  if (/^saya$/i.test(n)) return '"Saya" dipakai untuk data Anda sendiri.'
  if (existing.some((e) => e.toLowerCase() === n.toLowerCase())) return 'Nama ini sudah dipakai profil lain.'
  return null
}

/** Ambil hanya angka yang dibutuhkan dari aktivitas (lari dengan jarak > 0). */
export function toBattleRuns(acts: readonly Pick<Activity, 'date' | 'distanceKm' | 'movingSec' | 'elapsedSec'>[], today: string): BattleRun[] {
  return acts
    .filter((a) => a.distanceKm !== null && a.distanceKm > 0 && a.date <= today)
    .map((a) => ({ date: a.date, distanceKm: a.distanceKm!, movingSec: a.movingSec, elapsedSec: a.elapsedSec }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

export interface Window {
  from: string
  to: string
}

/**
 * Jendela per profil. "Sejak mulai": hari ke-1 = lari pertama masing-masing, panjang = yang lebih pendek dari keduanya
 * (adil: sama-sama N hari pertama). Mode kalender: rentang tanggal yang sama untuk keduanya.
 */
export function battleWindows(mode: BattleMode, a: readonly BattleRun[], b: readonly BattleRun[], today: string): { a: Window | null; b: Window | null; days: number | null } {
  if (mode === 'start') {
    if (!a.length || !b.length) return { a: null, b: null, days: null }
    const spanA = Math.round((dms(today) - dms(a[0]!.date)) / DAY) + 1
    const spanB = Math.round((dms(today) - dms(b[0]!.date)) / DAY) + 1
    const n = Math.max(1, Math.min(spanA, spanB))
    return { a: { from: a[0]!.date, to: addD(a[0]!.date, n - 1) }, b: { from: b[0]!.date, to: addD(b[0]!.date, n - 1) }, days: n }
  }
  let from: string
  if (mode === 'year') from = `${today.slice(0, 4)}-01-01`
  else if (mode === '12m') from = addD(today, -364)
  else {
    const firsts = [a[0]?.date, b[0]?.date].filter((x): x is string => !!x)
    from = firsts.length ? firsts.reduce((m, d) => (d < m ? d : m)) : today
  }
  const w = { from, to: today }
  return { a: w, b: w, days: Math.round((dms(today) - dms(from)) / DAY) + 1 }
}

export interface Effort {
  /** detik dinormalisasi ke 5 / 10 km */
  sec: number
  date: string
  distanceKm: number
}
export interface BattleStats {
  km: number
  runs: number
  activeDays: number
  longestKm: number | null
  weekAvgKm: number
  /** % minggu (Senin–Minggu) dalam jendela yang punya ≥ 1 lari */
  consistencyPct: number
  /** minggu beruntun terpanjang dengan ≥ 1 lari */
  streakWeeks: number
  best5k: Effort | null
  best10k: Effort | null
}

function bestEffort(runs: readonly BattleRun[], key: '5k' | '10k'): Effort | null {
  const [lo, hi] = EFFORT_BAND[key]
  const target = key === '5k' ? 5 : 10
  let best: Effort | null = null
  for (const r of runs) {
    const t = r.movingSec ?? r.elapsedSec
    if (!t || r.distanceKm < lo || r.distanceKm > hi) continue
    const sec = Math.round((t * target) / r.distanceKm)
    if (!best || sec < best.sec) best = { sec, date: r.date, distanceKm: r.distanceKm }
  }
  return best
}

export function battleStats(all: readonly BattleRun[], w: Window): BattleStats {
  const runs = all.filter((r) => r.date >= w.from && r.date <= w.to)
  const km = r1(runs.reduce((s, r) => s + r.distanceKm, 0))
  const weeks: string[] = []
  for (let m = mondayOf(w.from); m <= w.to; m = addD(m, 7)) weeks.push(m)
  const hit = new Set(runs.map((r) => mondayOf(r.date)))
  let streak = 0
  let cur = 0
  for (const wk of weeks) {
    cur = hit.has(wk) ? cur + 1 : 0
    streak = Math.max(streak, cur)
  }
  const days = Math.round((dms(w.to) - dms(w.from)) / DAY) + 1
  return {
    km,
    runs: runs.length,
    activeDays: new Set(runs.map((r) => r.date)).size,
    longestKm: runs.length ? r1(Math.max(...runs.map((r) => r.distanceKm))) : null,
    weekAvgKm: r1((km / days) * 7),
    consistencyPct: weeks.length ? Math.round((hit.size / weeks.length) * 100) : 0,
    streakWeeks: streak,
    best5k: bestEffort(runs, '5k'),
    best10k: bestEffort(runs, '10k'),
  }
}

export type MetricKey = 'km' | 'runs' | 'activeDays' | 'longestKm' | 'weekAvgKm' | 'consistencyPct' | 'streakWeeks' | 'best5k' | 'best10k'
export interface MetricRow {
  key: MetricKey
  label: string
  a: number | null
  b: number | null
  /** 'a' | 'b' | null (seri / tidak bisa dibandingkan) */
  lead: 'a' | 'b' | null
  lowerBetter: boolean
}
const METRICS: { key: MetricKey; label: string; lowerBetter?: boolean; get: (s: BattleStats) => number | null }[] = [
  { key: 'km', label: 'Total km', get: (s) => s.km },
  { key: 'runs', label: 'Jumlah lari', get: (s) => s.runs },
  { key: 'activeDays', label: 'Hari aktif', get: (s) => s.activeDays },
  { key: 'longestKm', label: 'Lari terjauh', get: (s) => s.longestKm },
  { key: 'weekAvgKm', label: 'Rata-rata km/minggu', get: (s) => s.weekAvgKm },
  { key: 'consistencyPct', label: 'Minggu ada lari', get: (s) => s.consistencyPct },
  { key: 'streakWeeks', label: 'Minggu beruntun', get: (s) => s.streakWeeks },
  { key: 'best5k', label: '5K tercepat', lowerBetter: true, get: (s) => s.best5k?.sec ?? null },
  { key: 'best10k', label: '10K tercepat', lowerBetter: true, get: (s) => s.best10k?.sec ?? null },
]

/** Baris papan per metrik. Pemenang hanya per baris, bila kedua nilai ada dan tidak seri; tanpa lari = tanpa pemenang. */
export function metricRows(a: BattleStats, b: BattleStats): MetricRow[] {
  return METRICS.map((m) => {
    const va = a.runs ? m.get(a) : null
    const vb = b.runs ? m.get(b) : null
    let lead: 'a' | 'b' | null = null
    if (va !== null && vb !== null && va !== vb) lead = (m.lowerBetter ? va < vb : va > vb) ? 'a' : 'b'
    return { key: m.key, label: m.label, a: va, b: vb, lead, lowerBetter: !!m.lowerBetter }
  })
}

/**
 * Volume per bulan untuk grafik. Mode kalender: per bulan kalender (yyyy-mm). Mode "sejak mulai": per blok 30 hari ("Bln 1").
 */
export function monthlySeries(a: readonly BattleRun[], b: readonly BattleRun[], wa: Window, wb: Window, aligned: boolean): { label: string; a: number; b: number }[] {
  if (aligned) {
    const n = Math.max(1, Math.ceil((Math.round((dms(wa.to) - dms(wa.from)) / DAY) + 1) / 30))
    const bucket = (runs: readonly BattleRun[], w: Window) => {
      const out = Array<number>(n).fill(0)
      for (const r of runs) {
        if (r.date < w.from || r.date > w.to) continue
        out[Math.min(n - 1, Math.floor((dms(r.date) - dms(w.from)) / DAY / 30))]! += r.distanceKm
      }
      return out
    }
    const ba = bucket(a, wa)
    const bb = bucket(b, wb)
    return ba.map((v, i) => ({ label: `Bln ${i + 1}`, a: r1(v), b: r1(bb[i]!) }))
  }
  const months: string[] = []
  for (let m = wa.from.slice(0, 7); m <= wa.to.slice(0, 7); ) {
    months.push(m)
    const [y, mo] = m.split('-').map(Number) as [number, number]
    m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`
  }
  const sum = (runs: readonly BattleRun[], ym: string) => r1(runs.filter((r) => r.date.startsWith(ym) && r.date >= wa.from && r.date <= wa.to).reduce((s, r) => s + r.distanceKm, 0))
  return months.map((ym) => ({ label: ym, a: sum(a, ym), b: sum(b, ym) }))
}
