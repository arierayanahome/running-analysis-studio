/**
 * Bandingkan 2 lari berdampingan (Phase 7 tahap 5D). A = lari lebih lama, B = lebih baru; selisih = B − A.
 * Hanya fakta & selisih — tanpa skor. Bila jenis/jarak/tanjakan berbeda, ditampilkan catatan bahwa
 * perbandingan kurang setara.
 */
import type { Activity, ActivityStream, RunType } from '../storage/types'
import { analyzeStream, seriesAt, type StreamAnalysis } from './analyze'
import { RUN_TYPE_LABEL, STEADY_TYPES } from './classify'
import { bandOptions, hrAtPace, paceAtHr, progressRuns } from './progress'

export interface CompareSide {
  activity: Activity
  type: RunType
  an: StreamAnalysis
}

export interface OverlayPoint {
  km: number
  paceA: number | null
  paceB: number | null
  hrA: number | null
  hrB: number | null
  cadA: number | null
  cadB: number | null
}

export interface SplitPair {
  km: number
  /** label: '3' atau '5+150 m' untuk km terakhir yang tidak penuh */
  label: string
  paceA: number | null
  paceB: number | null
  hrA: number | null
  hrB: number | null
}

export interface RunComparison {
  a: CompareSide
  b: CompareSide
  overlay: OverlayPoint[]
  splits: SplitPair[]
  /** pace di rentang HR yang sama (keduanya lari rata) */
  sameHr: { band: [number, number]; paceA: number; paceB: number } | null
  /** HR di rentang pace yang sama (keduanya lari rata) */
  samePace: { band: [number, number]; hrA: number; hrB: number } | null
  caveats: string[]
}

export function compareRuns(x: { activity: Activity; stream: ActivityStream; type: RunType }, y: { activity: Activity; stream: ActivityStream; type: RunType }): RunComparison {
  const [p, q] = x.activity.startTime <= y.activity.startTime ? [x, y] : [y, x]
  const a: CompareSide = { activity: p.activity, type: p.type, an: analyzeStream(p.stream) }
  const b: CompareSide = { activity: q.activity, type: q.type, an: analyzeStream(q.stream) }

  // grafik tumpuk: potongan jarak yang sama untuk keduanya
  const maxD = Math.max(a.an.distanceM, b.an.distanceM)
  const bin = maxD <= 5000 ? 100 : maxD <= 15000 ? 250 : 500
  const sa = seriesAt(p.stream, bin)
  const sb = seriesAt(q.stream, bin)
  const overlay: OverlayPoint[] = Array.from({ length: Math.max(sa.length, sb.length) }, (_, i) => ({
    km: sa[i]?.km ?? sb[i]!.km,
    paceA: sa[i]?.pace ?? null,
    paceB: sb[i]?.pace ?? null,
    hrA: sa[i]?.hr ?? null,
    hrB: sb[i]?.hr ?? null,
    cadA: sa[i]?.cad ?? null,
    cadB: sb[i]?.cad ?? null,
  }))
  const splits: SplitPair[] = Array.from({ length: Math.max(a.an.splits.length, b.an.splits.length) }, (_, i) => ({
    km: i + 1,
    label: (() => {
      const d = Math.min(a.an.splits[i]?.distM ?? 1000, b.an.splits[i]?.distM ?? 1000)
      return d < 999 ? `${i}+${Math.round(d)} m` : String(i + 1)
    })(),
    paceA: a.an.splits[i]?.paceSec ?? null,
    paceB: b.an.splits[i]?.paceSec ?? null,
    hrA: a.an.splits[i]?.hr ?? null,
    hrB: b.an.splits[i]?.hr ?? null,
  }))

  // di HR / pace yang sama — hanya bila keduanya lari rata
  let sameHr: RunComparison['sameHr'] = null
  let samePace: RunComparison['samePace'] = null
  if (STEADY_TYPES.has(a.type) && STEADY_TYPES.has(b.type)) {
    const runs = progressRuns([p, q])
    for (const band of bandOptions(runs, 'hr', 5)) {
      const pts = paceAtHr(runs, band)
      if (pts.length === 2) {
        sameHr = { band, paceA: pts[0]!.value, paceB: pts[1]!.value }
        break
      }
    }
    for (const band of bandOptions(runs, 'pace', 5)) {
      const pts = hrAtPace(runs, band)
      if (pts.length === 2) {
        samePace = { band, hrA: pts[0]!.value, hrB: pts[1]!.value }
        break
      }
    }
  }

  const caveats: string[] = []
  if (a.type !== b.type) caveats.push(`Jenis lari berbeda (${RUN_TYPE_LABEL[a.type]} vs ${RUN_TYPE_LABEL[b.type]}) — selisih pace/HR terutama mencerminkan jenis sesi, bukan perubahan kebugaran.`)
  const dd = Math.abs(a.an.distanceM - b.an.distanceM) / Math.max(a.an.distanceM, b.an.distanceM)
  if (dd > 0.2) caveats.push(`Jarak berbeda ${Math.round(dd * 100)}% — lari lebih panjang wajar lebih lambat/HR lebih tinggi di akhir.`)
  if (a.an.ele && b.an.ele && Math.abs(a.an.ele.gain - b.an.ele.gain) > 30) caveats.push(`Total tanjakan berbeda ${Math.abs(a.an.ele.gain - b.an.ele.gain)} m.`)
  if (!a.an.hr || !b.an.hr) caveats.push('Salah satu lari tanpa data HR — perbandingan HR tidak tersedia.')
  if (a.an.confidence === 'low' || b.an.confidence === 'low' || a.an.confidence === 'insufficient' || b.an.confidence === 'insufficient') caveats.push('Kualitas rekaman salah satu lari rendah — gunakan angka dengan hati-hati.')
  if ((STEADY_TYPES.has(a.type) && STEADY_TYPES.has(b.type)) && !sameHr && a.an.hr && b.an.hr) caveats.push('Tidak ada rentang HR yang cukup (≥ 5 menit) di kedua lari untuk membandingkan pace di HR yang sama.')
  caveats.push('Suhu, waktu tidur, kelelahan & akurasi sensor ikut memengaruhi — perbandingan dua lari adalah gambaran, bukan kesimpulan.')

  return { a, b, overlay, splits, sameHr, samePace, caveats }
}
