/**
 * Tren progres antar sesi (Phase 7 tahap 5C). Membandingkan HANYA bagian lari yang sebanding:
 * - pace di rentang HR yang sama   (lebih cepat = aerobik membaik)
 * - HR di rentang pace yang sama   (lebih rendah = lebih efisien)
 * - cadence di rentang pace yang sama (deskriptif, tidak ada "lebih baik")
 * - decoupling lari rata ≥ 30 menit (lebih kecil = daya tahan membaik)
 * - segmen tercepat 1K/5K (catatan rekor; tergantung jenis lari)
 * Arah tren hanya bila ≥ 6 titik dalam ≥ 28 hari; selalu dengan catatan faktor lain.
 */
import type { Activity, ActivityStream, RunType } from '../storage/types'
import { analyzeStream, type StreamAnalysis } from './analyze'
import { STEADY_TYPES, streamBins, WALK_CAD, type Bin } from './classify'
import { DAY_MS as DAY } from '../../lib/dates'

export interface ProgressRun {
  activityId: string
  date: string
  name: string
  type: RunType
  analysis: StreamAnalysis
  /** potongan 10 dtk yang dipakai: bagian lari (bukan jalan), setelah 5 menit pertama */
  bins: (Bin & { speed: number })[]
}

export interface ProgressPoint {
  activityId: string
  date: string
  name: string
  value: number
  /** menit data yang mendukung titik ini */
  minutes: number
}

export type TrendDirection = 'better' | 'worse' | 'flat' | 'up' | 'down'
export interface Trend {
  direction: TrendDirection | null
  changePct: number | null
  note: string
}

const WARMUP_SEC = 300
const MIN_MINUTES = 5

/** Siapkan data per lari sekali (bins & analisa) — dipakai semua deret. */
export function progressRuns(pairs: readonly { activity: Activity; stream: ActivityStream; type: RunType }[]): ProgressRun[] {
  return pairs
    .map(({ activity, stream, type }) => {
      const raw = streamBins(stream)
      const sm = raw.map((_, i) => {
        let dm = 0
        let dt = 0
        for (let j = Math.max(0, i - 1); j <= Math.min(raw.length - 1, i + 1); j++) {
          dm += raw[j]!.dm
          dt += raw[j]!.dt
        }
        return dm / dt
      })
      let mt = 0
      const bins: ProgressRun['bins'] = []
      raw.forEach((b, i) => {
        mt += b.dt
        if (mt <= WARMUP_SEC) return
        const walking = b.cad !== null ? b.cad < WALK_CAD : sm[i]! < 1.2
        if (!walking) bins.push({ ...b, speed: sm[i]! })
      })
      return { activityId: activity.id, date: activity.date, name: activity.name, type, analysis: analyzeStream(stream), bins }
    })
    .sort((a, b) => a.date.localeCompare(b.date))
}

const point = (r: ProgressRun, value: number, sec: number): ProgressPoint => ({ activityId: r.activityId, date: r.date, name: r.name, value, minutes: Math.round(sec / 6) / 10 })

/** Pace (detik/km) saat HR di [lo, hi). Hanya lari rata (HR tertinggal pada dorongan). */
export function paceAtHr(runs: readonly ProgressRun[], band: readonly [number, number]): ProgressPoint[] {
  return runs.flatMap((r) => {
    if (!STEADY_TYPES.has(r.type)) return []
    const sel = r.bins.filter((b) => b.hr !== null && b.hr >= band[0] && b.hr < band[1])
    const dt = sel.reduce((t, b) => t + b.dt, 0)
    const dm = sel.reduce((t, b) => t + b.dm, 0)
    return dt / 60 >= MIN_MINUTES && dm > 0 ? [point(r, Math.round((dt / dm) * 1000), dt)] : []
  })
}

function atPace(runs: readonly ProgressRun[], band: readonly [number, number], ch: 'hr' | 'cad', steadyOnly: boolean): ProgressPoint[] {
  return runs.flatMap((r) => {
    if (steadyOnly && !STEADY_TYPES.has(r.type)) return []
    const sel = r.bins.filter((b) => {
      const p = 1000 / b.speed
      return p >= band[0] && p < band[1] && b[ch] !== null
    })
    const dt = sel.reduce((t, b) => t + b.dt, 0)
    if (dt / 60 < MIN_MINUTES) return []
    return [point(r, Math.round(sel.reduce((t, b) => t + b[ch]! * b.dt, 0) / dt), dt)]
  })
}
/** HR rata-rata saat pace di [cepat, lambat) (detik/km). Hanya lari rata. */
export const hrAtPace = (runs: readonly ProgressRun[], band: readonly [number, number]) => atPace(runs, band, 'hr', true)
/** Cadence rata-rata saat pace di [cepat, lambat]. Semua jenis (cadence tidak tertinggal seperti HR). */
export const cadAtPace = (runs: readonly ProgressRun[], band: readonly [number, number]) => atPace(runs, band, 'cad', false)

/** Decoupling pace:HR (%) lari rata yang memenuhi syarat (≥ 30 menit, HR ≥ 80%). */
export function decouplingSeries(runs: readonly ProgressRun[]): ProgressPoint[] {
  return runs.flatMap((r) => (STEADY_TYPES.has(r.type) && r.analysis.decoupling ? [point(r, r.analysis.decoupling.pct, r.analysis.movingSec)] : []))
}

/** Segmen tercepat per lari (detik) untuk jarak 1000 / 5000 m. */
export function bestSeries(runs: readonly ProgressRun[], distM: 1000 | 5000): ProgressPoint[] {
  return runs.flatMap((r) => {
    const b = r.analysis.best.find((x) => x.distM === distM)
    return b ? [point(r, b.timeSec, b.timeSec)] : []
  })
}
/** Titik yang memecahkan rekor sebelumnya (urut tanggal). */
export function recordsOf(points: readonly ProgressPoint[]): ProgressPoint[] {
  let best = Infinity
  return points.filter((p) => (p.value < best ? ((best = p.value), true) : false))
}

/** Rentang yang paling banyak datanya: HR 10 bpm (kelipatan 5), pace 30 dtk (kelipatan 15). Urut dari terbanyak. */
export function bandOptions(runs: readonly ProgressRun[], kind: 'hr' | 'pace', max = 3): [number, number][] {
  const minutes = new Map<number, number>()
  for (const r of runs) {
    if (kind === 'hr' && !STEADY_TYPES.has(r.type)) continue
    for (const b of r.bins) {
      const v = kind === 'hr' ? b.hr : 1000 / b.speed
      if (v === null || !Number.isFinite(v)) continue
      const step = kind === 'hr' ? 5 : 15
      const width = kind === 'hr' ? 10 : 30
      // setiap nilai masuk ke 2 jendela yang tumpang tindih
      for (let lo = Math.floor((v - width) / step + 1) * step; lo <= v; lo += step) minutes.set(lo, (minutes.get(lo) ?? 0) + b.dt / 60)
    }
  }
  const width = kind === 'hr' ? 10 : 30
  const ranked = [...minutes.entries()].sort((a, b) => b[1] - a[1])
  const out: [number, number][] = []
  for (const [lo] of ranked) {
    if (out.some(([a]) => Math.abs(a - lo) < width)) continue
    out.push([lo, lo + width])
    if (out.length >= max) break
  }
  return out.sort((a, b) => a[0] - b[0])
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

/**
 * Arah: median 3 titik terakhir vs 3 pertama. lowerBetter: true (pace, HR, decoupling), null = deskriptif (cadence).
 * flatPct: perubahan di bawah ini dianggap "relatif sama".
 */
export function trendOf(points: readonly ProgressPoint[], lowerBetter: boolean | null, unit: { label: string; flatPct?: number; absolute?: boolean; /** kata untuk [nilai turun, nilai naik] */ words?: [string, string] }): Trend {
  const span = points.length ? (Date.parse(points.at(-1)!.date) - Date.parse(points[0]!.date)) / DAY : 0
  if (points.length < 6 || span < 28)
    return { direction: null, changePct: null, note: `Butuh ≥ 6 lari dalam rentang ≥ 4 minggu untuk melihat arah. Saat ini: ${points.length} lari${points.length > 1 ? `, rentang ${Math.round(span)} hari` : ''}.` }
  const first = median(points.slice(0, 3).map((p) => p.value))
  const last = median(points.slice(-3).map((p) => p.value))
  const change = unit.absolute ? last - first : ((last - first) / Math.abs(first)) * 100
  const changePct = Math.round(change * 10) / 10
  const flat = Math.abs(changePct) < (unit.flatPct ?? 2)
  const direction: TrendDirection = flat ? 'flat' : lowerBetter === null ? (changePct > 0 ? 'up' : 'down') : (changePct < 0) === lowerBetter ? 'better' : 'worse'
  const amount = unit.absolute ? `${Math.abs(changePct).toLocaleString('id-ID')} ${unit.label}` : `${Math.abs(changePct).toLocaleString('id-ID')}%`
  const [down, up] = unit.words ?? ['turun', 'naik']
  const txt = flat ? `relatif sama (${amount})` : `${changePct > 0 ? up : down} ${amount}`
  return {
    direction,
    changePct,
    note: `Median 3 lari terakhir ${txt} dibanding 3 pertama. Suhu, rute, tidur, kelelahan & akurasi sensor ikut memengaruhi — gambaran, bukan kesimpulan.`,
  }
}
