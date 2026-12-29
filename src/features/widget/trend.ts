import { rhrCheckins } from '../../modules/checkin'
import { bestSegments, predict } from '../../modules/insights'
import { cadenceOf } from '../../modules/plan/actual'
import { getActivePlan } from '../../modules/plan'
import { EMPTY_PHYSIO, estimateHrVo2, estimateVdot, paceAt, PHYSIO_KEY, watchValueAt, zoneContext, type PhysioSettings } from '../../modules/physio'
import { getDb, getSetting } from '../../modules/storage'
import { analyzeStream, buildMonthly, comparable, paceOf } from '../../modules/streams'
import { confFromN, trendPeriods, type TrendConf, type TrendGrain, type TrendMetric, type TrendPoint } from '../../modules/widget'
import { runTypes } from '../home/runTypes'
import { DAY_MS as DAY, addDays as shiftDay } from '../../lib/dates'
import { allStreams } from '../../modules/streams/repo'

const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

export interface TrendData {
  points: TrendPoint[]
  /** garis/pita patokan pada grafik */
  ref: { kind: 'line' | 'band'; from: number; to?: number; label: string } | null
  /** pace band HR di pace easy (dtk/km) */
  paceBand: [number, number] | null
}

/**
 * 11O: deret satu angka kartu Progres. Estimasi bergulir (VO2max, VDOT, LT, prediksi 5K) dihitung "per akhir
 * periode" dengan fungsi yang sama dengan kartu; HR, cadence, dan HR di pace easy dihitung dari lari dalam periode itu.
 */
export async function loadTrend(metric: TrendMetric, grain: TrendGrain, today: string): Promise<TrendData> {
  const db = getDb()
  const [all, streams, active, physioRaw, checkins] = await Promise.all([db.activities.toArray(), allStreams(db), getActivePlan(db), getSetting<PhysioSettings>(db, PHYSIO_KEY, EMPTY_PHYSIO), rhrCheckins(db, today)])
  const activities = all.filter((a) => a.date <= today)
  const physio = { ...EMPTY_PHYSIO, ...physioRaw }
  const { types } = runTypes(activities, streams, active, Date.now())
  const plainTypes = new Map([...types].map(([k, v]) => [k, v.type]))
  const zctx = zoneContext(physio, activities, streams, (id) => plainTypes.get(id) ?? null, today, checkins)
  const periods = trendPeriods(grain, today)
  const first = periods[0]!.from
  const runs = activities.filter((a) => (a.distanceKm ?? 0) > 0)
  const inP = (from: string, to: string) => runs.filter((a) => a.date >= from && a.date <= to)
  const point = (i: number, value: number | null, conf: TrendConf | null, n: number | null = null): TrendPoint => ({ ...periods[i]!, value, conf: value === null ? null : conf, n })

  if (metric === 'hr') {
    return { ref: null, paceBand: null, points: periods.map((p, i) => {
      const hs = inP(p.from, p.to).filter((a) => a.avgHr).map((a) => a.avgHr!)
      return point(i, hs.length ? Math.round(hs.reduce((s, h) => s + h, 0) / hs.length) : null, confFromN(hs.length), hs.length)
    }) }
  }
  if (metric === 'cad') {
    const streamOf = new Map(streams.map((s) => [s.activityId, s]))
    return { ref: { kind: 'band', from: 170, to: 180, label: '170–180' }, paceBand: null, points: periods.map((p, i) => {
      const rs = inP(p.from, p.to)
      const n = rs.filter((a) => streamOf.get(a.id)?.cad).length
      return point(i, cadenceOf(rs.map((a) => streamOf.get(a.id)))?.avg ?? null, confFromN(n), n)
    }) }
  }
  if (metric === 'easy') {
    // pace band sama dengan kartu (laporan bulanan: median pace lari sebanding 3 bulan ±20 dtk)
    const report = buildMonthly({ activities, types: plainTypes, ym: today.slice(0, 7), today, workouts: active?.workouts ?? null })
    const band = report.aerobic.paceBand
    const z3 = zctx.zones?.bounds[1] ?? null
    return { ref: z3 ? { kind: 'line', from: z3, label: `batas Z2 (${z3})` } : null, paceBand: band, points: periods.map((p, i) => {
      const hs = band ? inP(p.from, p.to).filter((a) => comparable(a, plainTypes.get(a.id)) && paceOf(a)! >= band[0] && paceOf(a)! < band[1]).map((a) => a.avgHr!) : []
      const m = median(hs)
      return point(i, m === null ? null : Math.round(m), confFromN(hs.length), hs.length)
    }) }
  }

  // estimasi bergulir: segmen terbaik sejak 6 minggu sebelum periode pertama
  const segments = bestSegments(streams, Date.parse(`${first}T00:00:00Z`) - 42 * DAY)
  const pin = { activities, types: plainTypes, segments, maxHr: physio.maxHr }
  if (metric === 'vo2') {
    const from = shiftDay(first, -42)
    const byId = new Map(activities.map((a) => [a.id, a]))
    const an = streams.flatMap((s) => {
      const a = byId.get(s.activityId)
      return a && s.hr && a.date >= from ? [{ activity: a, type: plainTypes.get(a.id) ?? null, an: analyzeStream(s) }] : []
    })
    return { ref: null, paceBand: null, points: periods.map((p, i) => {
      const e = estimateHrVo2(an, zctx.maxHr, zctx.restHr.value, p.to)
      return point(i, e.value, e.confidence, e.runs)
    }) }
  }
  if (metric === 'p5') {
    const target = active?.plan.races.filter((r) => r.date >= today && r.distanceKm === 5 && r.targetSec).sort((a, b) => a.date.localeCompare(b.date))[0]?.targetSec ?? null
    return { ref: target ? { kind: 'line', from: target, label: 'target' } : null, paceBand: null, points: periods.map((p, i) => {
      const r = predict({ ...pin, asOf: p.to, distanceKm: 5 })
      return point(i, r.timeSec, r.confidence)
    }) }
  }
  // 15N: pace ambang ikut sumber LTHR — riwayat angka jam bila LTHR jam yang dipakai & ada pace ambang jam
  if (metric === 'lt' && zctx.lthr?.source === 'zepp' && watchValueAt(physio, 'ltPace', today) !== null)
    return { ref: null, paceBand: null, points: periods.map((p, i) => point(i, watchValueAt(physio, 'ltPace', p.to), 'medium')) }
  // vdot / lt
  return { ref: null, paceBand: null, points: periods.map((p, i) => {
    const v = estimateVdot({ ...pin, asOf: p.to })
    return point(i, v ? (metric === 'vdot' ? Math.round(v.value * 10) / 10 : paceAt(v.value, 0.89)) : null, v?.confidence ?? null)
  }) }
}
