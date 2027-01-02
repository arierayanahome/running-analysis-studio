/**
 * Tanda intensitas di kalender titik (Phase 9D).
 *
 * "Keras" (intensitas) bila salah satu:
 *  - jenis lari tempo/interval/fartlek/lomba (dikonfirmasi = tinggi, saran GPX = sedang)
 *  - rekaman HR: ≥ 20 menit di Z4–Z5, cakupan HR ≥ 60% (tinggi bila zona andal, selain itu sedang)
 *  - HR rata-rata (mis. Strava ZIP) di Z4 ke atas, hanya bila tidak ada rekaman HR yang terbaca (sedang)
 * "Beban besar" bila beban hari itu ≥ 1,5× rata-rata beban hari lari 28 hari sebelumnya
 *  (≥ 4 hari lari pembanding; beban hari itu tidak boleh dari asumsi "santai") — sedang.
 * Lari tanpa data (beban diasumsikan) tidak ditandai. Tidak ada skor, tidak ada rekomendasi.
 * 10L: jenis ringan yang dikonfirmasi pengguna mengalahkan aturan HR lari itu (HR → catatan via hrNoteOf);
 * aturan beban besar tetap berlaku karena soal jumlah, bukan jenis.
 */
import type { RunLoad } from '../load/load'
import { timeInZones, zoneOf, type Zones } from '../physio/physio'
import type { Activity, ActivityStream, RunType } from '../storage/types'
import { INTENSITY_OF, type TypeSource } from '../streams/recap'
import { DAY_MS as DAY, dayMs as dms } from '../../lib/dates'

export const HARD_HR_MIN = 20
export const HR_COVERAGE_MIN = 60
export const BIG_LOAD_RATIO = 1.5
export const BASELINE_DAYS = 28
export const BASELINE_MIN_RUN_DAYS = 4

export type IntensityConf = 'high' | 'medium'
export type IntensityReason =
  | { kind: 'type'; activityId: string; type: RunType; source: TypeSource; confidence: IntensityConf }
  | { kind: 'hr'; activityId: string; min: number; confidence: IntensityConf }
  | { kind: 'avgHr'; activityId: string; avgHr: number; zone: number; confidence: IntensityConf }
  | { kind: 'load'; load: number; avg: number; ratio: number; confidence: IntensityConf }
export type DayMark = 'hard' | 'big'
export interface DayIntensity {
  date: string
  mark: DayMark
  reasons: IntensityReason[]
  confidence: IntensityConf
}

export interface IntensityInput {
  activities: readonly Pick<Activity, 'id' | 'date' | 'avgHr'>[]
  types: ReadonlyMap<string, { type: RunType; source: TypeSource }>
  zones: Zones | null
  maxHr: number | null
  /** zona dari LTHR / HR maks manual */
  reliable: boolean
  streams: ReadonlyMap<string, ActivityStream>
  loads: readonly RunLoad[]
  today: string
}


/** Alasan intensitas untuk satu lari (tanpa aturan beban). */
export function runReasons(a: Pick<Activity, 'id' | 'avgHr'>, input: Pick<IntensityInput, 'types' | 'zones' | 'maxHr' | 'reliable' | 'streams'>): IntensityReason[] {
  const out: IntensityReason[] = []
  const t = input.types.get(a.id)
  if (t && INTENSITY_OF[t.type] === 'hard') out.push({ kind: 'type', activityId: a.id, type: t.type, source: t.source, confidence: t.source === 'confirmed' ? 'high' : 'medium' })
  // 10L: jenis ringan yang DIKONFIRMASI pengguna menang atas aturan HR → HR jadi catatan (hrNoteOf), bukan tanda keras
  if (confirmedLight(t)) return out
  return [...out, ...hrReasons(a, input)]
}

/** Jenis dikonfirmasi pengguna yang santai/sedang (easy, recovery, long, lari-jalan, moderate, progresif). "Lainnya" tidak. */
export function confirmedLight(t: { type: RunType; source: TypeSource } | undefined): boolean {
  const i = t ? INTENSITY_OF[t.type] : null
  return !!t && t.source === 'confirmed' && (i === 'easy' || i === 'moderate')
}

/**
 * 10L: alasan HR yang TIDAK dipakai untuk tanda karena pengguna mengonfirmasi jenis ringan —
 * ditampilkan sebagai catatan saja (bisa karena panas, kurang tidur, atau batas zona belum tepat). null = tidak ada.
 */
export function hrNoteOf(a: Pick<Activity, 'id' | 'avgHr'>, input: Pick<IntensityInput, 'types' | 'zones' | 'maxHr' | 'reliable' | 'streams'>): IntensityReason | null {
  if (!confirmedLight(input.types.get(a.id))) return null
  return hrReasons(a, input)[0] ?? null
}

function hrReasons(a: Pick<Activity, 'id' | 'avgHr'>, input: Pick<IntensityInput, 'zones' | 'maxHr' | 'reliable' | 'streams'>): IntensityReason[] {
  const out: IntensityReason[] = []
  if (!input.zones) return out
  const s = input.streams.get(a.id)
  const zt = s ? timeInZones(s, input.zones, input.maxHr) : null
  if (zt && zt.coveragePct >= HR_COVERAGE_MIN) {
    const min = Math.round((zt.sec[3] + zt.sec[4]) / 60)
    if (min >= HARD_HR_MIN) out.push({ kind: 'hr', activityId: a.id, min, confidence: input.reliable ? 'high' : 'medium' })
  } else if (a.avgHr) {
    const zone = zoneOf(a.avgHr, input.zones)
    if (zone >= 3) out.push({ kind: 'avgHr', activityId: a.id, avgHr: a.avgHr, zone: zone + 1, confidence: 'medium' })
  }
  return out
}

/** Tanda per tanggal (hanya hari ≤ hari ini yang punya lari). */
export function dayIntensities(input: IntensityInput): Map<string, DayIntensity> {
  const byDay = new Map<string, { load: number; measured: boolean }>()
  for (const l of input.loads) {
    const d = byDay.get(l.date) ?? { load: 0, measured: true }
    d.load += l.load
    if (l.method === 'assumed') d.measured = false
    byDay.set(l.date, d)
  }
  const reasons = new Map<string, IntensityReason[]>()
  const push = (date: string, r: IntensityReason) => reasons.set(date, [...(reasons.get(date) ?? []), r])
  for (const a of input.activities) {
    if (a.date > input.today) continue
    runReasons(a, input).forEach((r) => push(a.date, r))
  }
  // 0.11.60: hari diurutkan sekali, jendela pembanding digeser (dulu semua pasangan hari dibandingkan)
  const days = [...byDay].sort(([a], [b]) => (a < b ? -1 : 1))
  let lo = 0
  for (const [i, [date, d]] of days.entries()) {
    if (date > input.today || !d.measured || d.load <= 0) continue
    // tanggal "yyyy-mm-dd" bisa dibandingkan sebagai teks (dulu Date.parse untuk tiap pasangan hari → lambat bila lari banyak)
    const from = new Date(dms(date) - BASELINE_DAYS * DAY).toISOString().slice(0, 10)
    const prev: number[] = []
    while (days[lo]![0] < from) lo++
    for (let j = lo; j < i; j++) prev.push(days[j]![1].load)
    if (prev.length < BASELINE_MIN_RUN_DAYS) continue
    const avg = prev.reduce((s, v) => s + v, 0) / prev.length
    if (avg > 0 && d.load >= BIG_LOAD_RATIO * avg) push(date, { kind: 'load', load: Math.round(d.load), avg: Math.round(avg), ratio: Math.round((d.load / avg) * 10) / 10, confidence: 'medium' })
  }
  const out = new Map<string, DayIntensity>()
  for (const [date, rs] of reasons) {
    const mark: DayMark = rs.some((r) => r.kind !== 'load') ? 'hard' : 'big'
    out.set(date, { date, mark, reasons: rs, confidence: rs.some((r) => r.confidence === 'high') ? 'high' : 'medium' })
  }
  return out
}
