/**
 * 0.11.7 — pace latihan yang memperhitungkan panas.
 * Suhu diisi sendiri (satu ketuk, tanpa API cuaca/lokasi), hanya berlaku hari itu: pace program, dasar pace & prediksi tidak berubah.
 * Persen bawaan = patokan umum rencana lomba (`HEAT_PCT`); angka pribadi dari lari easy/long sendiri menggantikannya
 * hanya setelah pengguna menekan "Pakai".
 */
import { HEAT_LABEL, HEAT_PCT, type HeatLevel } from '../race/race'
import type { Activity, RunType } from '../storage/types'
import { heatForEffect } from './auto'

export { HEAT_LABEL, HEAT_PCT, type HeatLevel }
export const HEAT_LEVELS: readonly HeatLevel[] = [0, 1, 2, 3]
/** Suhu saat lari: tingkat suhu, atau hujan (suhu tidak dicatat, tidak ikut hitungan pengaruh panas). */
export type RunHeat = HeatLevel | 'rain'
export const RUN_HEATS: readonly RunHeat[] = [0, 1, 2, 3, 'rain']
export const RUN_HEAT_LABEL: Record<string, string> = { ...HEAT_LABEL, rain: 'Hujan' }
export const validRunHeat = (v: unknown): v is RunHeat => v === 'rain' || (typeof v === 'number' && (HEAT_LEVELS as readonly number[]).includes(v))
const validLevel = (v: unknown): v is HeatLevel => typeof v === 'number' && (HEAT_LEVELS as readonly number[]).includes(v)

/** Pilihan suhu pagi per tanggal (hanya 14 hari terakhir disimpan; tidak ikut cadangan — berlaku hari itu saja). */
export const DAILY_HEAT_KEY = 'dailyHeat'
export type DailyHeat = Record<string, HeatLevel>
export const validDailyHeat = (v: unknown): v is DailyHeat =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([k, x]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && validLevel(x))
export function withDailyHeat(cur: unknown, date: string, level: HeatLevel | null): DailyHeat {
  const from = new Date(Date.parse(`${date}T00:00:00Z`) - 14 * 86_400_000).toISOString().slice(0, 10)
  const base = validDailyHeat(cur) ? cur : {}
  const out: DailyHeat = Object.fromEntries(Object.entries(base).filter(([k]) => k >= from && k !== date))
  if (level !== null) out[date] = level
  return out
}

/** Angka pribadi yang dipakai (hanya kelompok 27–29°C & ≥ 30°C). Ikut cadangan. */
export const HEAT_PERSONAL_KEY = 'heatPersonal'
export type HeatPersonal = Partial<Record<'2' | '3', number>>
export const HEAT_PCT_MAX = 0.15
export const validHeatPersonal = (v: unknown): v is HeatPersonal =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([k, x]) => (k === '2' || k === '3') && typeof x === 'number' && x > 0 && x <= HEAT_PCT_MAX)

/** Kelonggaran (fraksi) untuk satu tingkat suhu: angka pribadi bila dipakai, selain itu patokan umum. */
export function heatPct(level: HeatLevel, personal: HeatPersonal | null | undefined): { pct: number; source: 'personal' | 'general' } {
  const p = level === 2 || level === 3 ? personal?.[String(level) as '2' | '3'] : undefined
  return p !== undefined ? { pct: p, source: 'personal' } : { pct: HEAT_PCT[level], source: 'general' }
}

/** Rentang pace [cepat, lambat] setelah dilonggarkan. */
export const heatPace = (range: readonly [number, number] | readonly number[], pct: number): [number, number] => {
  const lo = Math.min(...range)
  const hi = Math.max(...range)
  return [Math.round(lo * (1 + pct)), Math.round(hi * (1 + pct))]
}

/** "+3%" / "+2,9%" */
export const pctText = (pct: number) => `+${(Math.round(pct * 1000) / 10).toLocaleString('id-ID')}%`

// ---------- Pengaruh panas dari data sendiri ----------

export type HeatGroupKey = 'base' | '2' | '3'
export const HEAT_GROUP_LABEL: Record<HeatGroupKey, string> = { base: '≤ 26°C', '2': '27–29°C', '3': '≥ 30°C' }
export const HEAT_MIN_RUNS = 5
const HEAT_HIGH_RUNS = 10
const STEADY = new Set<RunType>(['easy', 'long'])

export interface HeatGroup {
  n: number
  /** median pace (dtk/km) dalam pita HR, null bila belum ada lari */
  pace: number | null
}
export interface HeatCompare extends HeatGroup {
  /** selisih vs ≤ 26°C (null bila salah satu kelompok < 5 lari) */
  pct: number | null
  sec: number | null
  confidence: 'medium' | 'high' | null
}
export interface HeatEffect {
  /** pita HR rata-rata [bawah, atas] — median semua lari bertanda suhu ± 5 bpm */
  band: [number, number] | null
  base: HeatGroup
  groups: { '2': HeatCompare; '3': HeatCompare }
  /** lari easy/long bertanda suhu dalam 12 minggu (sebelum pita HR) */
  tagged: number
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

/**
 * Pengaruh panas: lari easy/long 12 minggu dengan suhu tercatat & HR rata-rata, dalam pita HR yang sama (median ± 5 bpm).
 * Median pace per kelompok suhu dibandingkan dengan ≤ 26°C. Sedang: ≥ 5 lari per kelompok; Tinggi: ≥ 10.
 * Kurang dari itu tidak dihitung ("—").
 */
export function heatEffect(activities: readonly Activity[], types: ReadonlyMap<string, RunType>, today: string): HeatEffect {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 84 * 86_400_000).toISOString().slice(0, 10)
  const runs = activities.flatMap((a) => {
    const t = types.get(a.id)
    const sec = a.movingSec ?? a.elapsedSec
    // 0.11.21: suhu manual atau dari cuaca Strava; sensor jam tidak ikut (bisa lebih tinggi dari suhu udara)
    const heat = heatForEffect(a)
    if (a.sport !== 'run' || a.date < from || a.date > today || !t || !STEADY.has(t) || !validLevel(heat) || !a.avgHr || !sec || !a.distanceKm || a.distanceKm < 3) return []
    return [{ heat, hr: a.avgHr, pace: sec / a.distanceKm }]
  })
  const empty: HeatCompare = { n: 0, pace: null, pct: null, sec: null, confidence: null }
  if (!runs.length) return { band: null, base: { n: 0, pace: null }, groups: { '2': empty, '3': empty }, tagged: 0 }
  const mid = Math.round(median(runs.map((r) => r.hr)))
  const band: [number, number] = [mid - 5, mid + 5]
  const inBand = runs.filter((r) => r.hr >= band[0] && r.hr <= band[1])
  const groupOf = (keep: (h: HeatLevel) => boolean): HeatGroup => {
    const ps = inBand.filter((r) => keep(r.heat)).map((r) => r.pace)
    return { n: ps.length, pace: ps.length ? Math.round(median(ps)) : null }
  }
  const base = groupOf((h) => h <= 1)
  const cmp = (lvl: 2 | 3): HeatCompare => {
    const g = groupOf((h) => h === lvl)
    if (g.n < HEAT_MIN_RUNS || base.n < HEAT_MIN_RUNS || g.pace === null || base.pace === null) return { ...g, pct: null, sec: null, confidence: null }
    return { ...g, pct: Math.round((g.pace / base.pace - 1) * 1000) / 1000, sec: g.pace - base.pace, confidence: g.n >= HEAT_HIGH_RUNS && base.n >= HEAT_HIGH_RUNS ? 'high' : 'medium' }
  }
  return { band, base, groups: { '2': cmp(2), '3': cmp(3) }, tagged: runs.length }
}

/** Angka pribadi boleh ditawarkan: keyakinan Sedang/Tinggi dan kelonggaran masuk akal (0 < pct ≤ 15%). */
export const canUsePersonal = (c: HeatCompare) => c.confidence !== null && c.pct !== null && c.pct > 0 && c.pct <= HEAT_PCT_MAX
