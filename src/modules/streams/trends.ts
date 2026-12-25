/**
 * "Farm data": tren antar sesi dari rekaman detail. Hanya menampilkan data & perbandingan faktual;
 * kesimpulan arah hanya bila cukup banyak sesi yang sebanding, dan selalu dengan catatan faktor lain.
 */
import type { Activity, ActivityStream } from '../storage/types'
import { analyzeStream, type StreamAnalysis } from './analyze'
import { classifyRun, STEADY_TYPES } from './classify'
import type { RunType } from '../storage/types'
import { DAY_MS as DAY } from '../../lib/dates'

export interface RunPoint {
  activityId: string
  date: string
  name: string
  distanceKm: number
  paceSec: number | null
  hr: number | null
  /** Efisiensi aerobik: meter per menit per denyut (lebih tinggi = lebih cepat di HR yang sama) */
  ef: number | null
  /** Jenis lari: dikonfirmasi pengguna, atau saran otomatis */
  runType: RunType
  runTypeConfirmed: boolean
  /** true = lari dengan usaha rata (cocok dibandingkan untuk EF) */
  comparable: boolean
  decouplingPct: number | null
  best1k: number | null
  best5k: number | null
}

export interface StreamTrends {
  runs: RunPoint[]
  efNote: string
  /** Perubahan median EF 3 lari sebanding terakhir vs 3 pertama (%) — null bila belum cukup */
  efChangePct: number | null
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

/** type: jenis efektif (dikonfirmasi atau saran). Fartlek/interval/tempo/progresif/lari-jalan tidak dibandingkan untuk EF. */
export function runPoint(a: Activity, an: StreamAnalysis, type: RunType = a.runType?.type ?? 'easy'): RunPoint {
  const speedMpm = an.movingSec > 0 ? an.distanceM / (an.movingSec / 60) : 0
  const comparable =
    STEADY_TYPES.has(type) && an.distanceM >= 3000 && an.hr !== null && an.hr.coveragePct >= 80 && an.paceCvPct !== null && an.paceCvPct <= 10 && (an.confidence === 'high' || an.confidence === 'medium')
  return {
    activityId: a.id,
    date: a.date,
    name: a.name,
    distanceKm: Math.round(an.distanceM / 100) / 10,
    paceSec: an.avgPaceSec,
    hr: an.hr?.avg ?? null,
    ef: an.hr && speedMpm > 0 ? Math.round((speedMpm / an.hr.avg) * 100) / 100 : null,
    runType: type,
    runTypeConfirmed: a.runType !== undefined,
    comparable,
    decouplingPct: an.decoupling?.pct ?? null,
    best1k: an.best.find((b) => b.distM === 1000)?.timeSec ?? null,
    best5k: an.best.find((b) => b.distM === 5000)?.timeSec ?? null,
  }
}

export function streamTrends(pairs: readonly { activity: Activity; stream: ActivityStream }[]): StreamTrends {
  const runs = pairs.map((p) => runPoint(p.activity, analyzeStream(p.stream), p.activity.runType?.type ?? classifyRun(p.stream, null).type)).sort((a, b) => a.date.localeCompare(b.date))
  const comp = runs.filter((r) => r.comparable && r.ef !== null)
  const span = comp.length ? (Date.parse(comp.at(-1)!.date) - Date.parse(comp[0]!.date)) / DAY : 0
  if (comp.length < 6 || span < 28)
    return {
      runs,
      efChangePct: null,
      efNote: `Butuh ≥ 6 lari sebanding (≥ 3 km, usaha rata — bukan fartlek/interval/tempo/progresif — dan HR lengkap) dalam rentang ≥ 4 minggu untuk melihat arah. Saat ini: ${comp.length} lari${comp.length ? `, rentang ${Math.round(span)} hari` : ''}.`,
    }
  const first = median(comp.slice(0, 3).map((r) => r.ef!))
  const last = median(comp.slice(-3).map((r) => r.ef!))
  const pct = Math.round(((last - first) / first) * 1000) / 10
  return {
    runs,
    efChangePct: pct,
    efNote: `Median efisiensi 3 lari sebanding terakhir ${pct > 0 ? 'lebih tinggi' : pct < 0 ? 'lebih rendah' : 'sama dengan'} ${Math.abs(pct)}% dibanding 3 pertama. Suhu, rute, tidur, dan kelelahan ikut memengaruhi — lihat sebagai gambaran, bukan kesimpulan.`,
  }
}
