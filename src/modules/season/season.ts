import type { PredictionPoint } from '../insights/predict'
import { findRaceActivity, type RacePlans } from '../race/race'
import type { Activity, PlanPhase, PlanRace, PlanWorkout } from '../storage/types'

const DAY = 86_400_000
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`)
const addD = (iso: string, n: number) => new Date(toMs(iso) + n * DAY).toISOString().slice(0, 10)
const days = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY)

// ---------- Fase ----------

export interface PhaseBlock {
  phase: PlanPhase
  /** Senin minggu pertama */
  start: string
  /** Minggu hari terakhir */
  end: string
  weeks: number
}

/** Kelompokkan minggu program berurutan yang fasenya sama. Fase minggu = fase terbanyak di minggu itu. */
export function phaseBlocks(workouts: readonly Pick<PlanWorkout, 'week' | 'phase'>[]): PhaseBlock[] {
  const byWeek = new Map<string, Map<PlanPhase, number>>()
  for (const w of workouts) {
    const m = byWeek.get(w.week) ?? new Map<PlanPhase, number>()
    m.set(w.phase, (m.get(w.phase) ?? 0) + 1)
    byWeek.set(w.week, m)
  }
  const out: PhaseBlock[] = []
  for (const week of [...byWeek.keys()].sort()) {
    const counts = [...byWeek.get(week)!.entries()].sort((a, b) => b[1] - a[1])
    const phase = counts[0]![0]
    const last = out.at(-1)
    if (last && last.phase === phase && days(last.end, week) === 1) {
      last.end = addD(week, 6)
      last.weeks++
    } else out.push({ phase, start: week, end: addD(week, 6), weeks: 1 })
  }
  return out
}

// ---------- Lomba ----------

export interface SeasonRace {
  race: PlanRace
  fun: boolean
  status: 'done' | 'today' | 'upcoming'
  /** + = hari lagi, − = sudah lewat */
  daysLeft: number
  activity: Activity | null
  /** waktu total (elapsed) bila ada, selain itu waktu bergerak */
  timeSec: number | null
  /** + = lebih lambat dari target */
  vsTargetSec: number | null
}

export function seasonRaces(races: readonly PlanRace[], activities: readonly Activity[], plans: RacePlans, today: string): SeasonRace[] {
  return [...races]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((race) => {
      const d = days(today, race.date)
      const status = d > 0 ? 'upcoming' : d === 0 ? 'today' : 'done'
      const picked = plans[race.id]?.activityId
      const activity = status === 'upcoming' ? null : picked ? (activities.find((a) => a.id === picked) ?? null) : findRaceActivity(race, activities)
      const timeSec = activity ? (activity.elapsedSec ?? activity.movingSec ?? null) : null
      return { race, fun: race.goal === 'fun', status, daysLeft: d, activity, timeSec, vsTargetSec: timeSec !== null && race.targetSec ? timeSec - race.targetSec : null }
    })
}

export interface SeasonSummary {
  total: number
  done: number
  /** lomba PB yang sudah lewat */
  pbDone: number
  /** lomba PB lewat yang hasilnya ada & punya target */
  pbJudged: number
  /** … dan waktunya ≤ target */
  pbHit: number
  /** lomba lewat yang belum ada hasil (lari belum di-import) */
  missing: number
  funDone: number
}

export function seasonSummary(rs: readonly SeasonRace[]): SeasonSummary {
  const done = rs.filter((r) => r.status === 'done')
  const pb = done.filter((r) => !r.fun)
  const judged = pb.filter((r) => r.vsTargetSec !== null)
  return {
    total: rs.length,
    done: done.length,
    pbDone: pb.length,
    pbJudged: judged.length,
    pbHit: judged.filter((r) => r.vsTargetSec! <= 0).length,
    missing: done.filter((r) => r.timeSec === null).length,
    funDone: done.filter((r) => r.fun).length,
  }
}

// ---------- Progres menuju target PB ----------

/** Bulan yyyy-mm dari `from` sampai `to` (inklusif). */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = []
  let [y, m] = from.slice(0, 7).split('-').map(Number) as [number, number]
  const end = to.slice(0, 7)
  for (let i = 0; i < 60; i++) {
    const ym = `${y}-${String(m).padStart(2, '0')}`
    if (ym > end) break
    out.push(ym)
    m++
    if (m > 12) {
      m = 1
      y++
    }
  }
  return out
}

export const TREND_MIN_POINTS = 3

export interface PbTrend {
  /** titik dengan keyakinan sedang/tinggi */
  reliable: PredictionPoint[]
  direction: 'faster' | 'slower' | 'flat' | null
  /** perubahan prediksi (dtk) titik andal pertama → terakhir; − = lebih cepat */
  changeSec: number | null
  /** prediksi andal terakhir − target; − = sudah lebih cepat dari target */
  gapSec: number | null
  text: string
}

/** Arah prediksi menuju target. Arah hanya disebut bila ≥ 3 bulan andal dan perubahannya melewati ambang (±1%, min 15 dtk). */
export function pbTrend(points: readonly PredictionPoint[], targetSec: number | null): PbTrend {
  const reliable = points.filter((p) => p.timeSec !== null && p.confidence !== 'low')
  const last = reliable.at(-1)
  const gapSec = last && targetSec ? last.timeSec! - targetSec : null
  if (reliable.length < TREND_MIN_POINTS)
    return { reliable, direction: null, changeSec: null, gapSec, text: `Belum cukup data untuk melihat arah (butuh ≥ ${TREND_MIN_POINTS} bulan dengan prediksi cukup yakin, ada ${reliable.length}).` }
  const changeSec = last!.timeSec! - reliable[0]!.timeSec!
  const thr = Math.max(15, Math.round(last!.timeSec! * 0.01))
  const direction = changeSec <= -thr ? 'faster' : changeSec >= thr ? 'slower' : 'flat'
  const tgt = targetSec ? (gapSec! <= 0 ? ' Prediksi terakhir sudah di bawah target.' : direction === 'faster' ? ' Makin dekat ke target.' : direction === 'slower' ? ' Makin jauh dari target.' : '') : ''
  const text =
    direction === 'faster'
      ? `Prediksi membaik ±${Math.abs(changeSec)} dtk dalam ${reliable.length} bulan.${tgt}`
      : direction === 'slower'
        ? `Prediksi melambat ±${changeSec} dtk dalam ${reliable.length} bulan — bisa karena sedikit lari keras, bukan berarti kemampuan turun.${tgt}`
        : `Prediksi relatif stabil (±${Math.abs(changeSec)} dtk, di bawah ambang ${thr} dtk).${tgt}`
  return { reliable, direction, changeSec, gapSec, text }
}
