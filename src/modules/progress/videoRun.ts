/**
 * v0.10.97: sambungkan sesi video ke lari tercatat (GPX/Strava) di hari yang sama.
 * Pace/HR/cadence diambil dari rekaman per detik di sekitar menit video (±30 dtk) bila jam video
 * diketahui dan jatuh di dalam lari; selain itu rata-rata seluruh lari (ditandai). Tidak ada tebakan.
 */
import type { Activity, ActivityStream, SessionRun } from '../storage/types'

/** Perbandingan antar sesi hanya bila pace (bila diketahui keduanya) selisih ≤ ini. */
export const PACE_GAP_MAX = 20
const WINDOW_SEC = 30

export interface RunCandidate {
  activity: Activity
  /** jam video jatuh di dalam lari ini */
  covers: boolean
  /** detik sejak awal lari untuk jam video (bisa di luar lari), null bila jam video tidak diketahui */
  atSec: number | null
}

const endOf = (a: Activity) => a.startTime + (a.elapsedSec ?? a.movingSec ?? 0) * 1000

/** Lari di tanggal sesi; yang mencakup jam video diurutkan pertama. */
export function runCandidates(acts: readonly Activity[], date: string, recordedAt: number | null | undefined): RunCandidate[] {
  return acts
    .filter((a) => a.date === date)
    .map((a) => {
      const at = recordedAt ? (recordedAt - a.startTime) / 1000 : null
      return { activity: a, atSec: at, covers: recordedAt != null && recordedAt >= a.startTime && recordedAt <= endOf(a) }
    })
    .sort((x, y) => Number(y.covers) - Number(x.covers) || x.activity.startTime - y.activity.startTime)
}

/** Angka di sekitar `atSec` dari rekaman; null bila jendela tidak berisi titik bergerak yang cukup. */
export function minuteStats(st: ActivityStream, atSec: number): { paceSec: number | null; hr: number | null; cad: number | null } | null {
  const idx: number[] = []
  for (let i = 0; i < st.t.length; i++) if (Math.abs(st.t[i]! - atSec) <= WINDOW_SEC) idx.push(i)
  if (idx.length < 3) return null
  let dist = 0
  let time = 0
  for (let k = 1; k < idx.length; k++) {
    const i = idx[k]!
    const j = idx[k - 1]!
    if (i !== j + 1 || !st.moving[i]) continue
    dist += st.d[i]! - st.d[j]!
    time += st.t[i]! - st.t[j]!
  }
  const avg = (arr: (number | null)[] | null) => {
    const v = arr ? idx.map((i) => arr[i]).filter((x): x is number => x != null && x > 0) : []
    return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null
  }
  if (time < 10 || dist < 20) return null
  return { paceSec: Math.round(time / (dist / 1000)), hr: avg(st.hr), cad: avg(st.cad) }
}

/** Salinan angka lari untuk disimpan di sesi. */
export function runSnapshot(c: RunCandidate, stream: ActivityStream | null, now = Date.now(), atOverride?: number): SessionRun {
  const a = c.activity
  const at = atOverride ?? c.atSec
  const total = (a.elapsedSec ?? a.movingSec ?? 0)
  const m = stream && at !== null && at >= 0 && at <= total ? minuteStats(stream, at) : null
  if (m) return { activityId: a.id, basis: 'minute', atSec: Math.round(at!), ...m, linkedAt: now }
  return {
    activityId: a.id,
    basis: 'average',
    atSec: null,
    paceSec: a.distanceKm && a.movingSec ? Math.round(a.movingSec / a.distanceKm) : null,
    hr: a.avgHr,
    cad: null,
    linkedAt: now,
  }
}

/** Selisih pace (detik/km), null bila salah satu tidak diketahui. */
export function paceGap(a: SessionRun | null | undefined, b: SessionRun | null | undefined): number | null {
  return a?.paceSec != null && b?.paceSec != null ? Math.abs(a.paceSec - b.paceSec) : null
}

/** Cadence video vs jam: selisih %, null bila salah satu tidak ada. ≤ 5% dianggap cocok. */
export function cadenceCheck(video: number | null, watch: number | null): { diffPct: number; ok: boolean } | null {
  if (video === null || watch === null || watch <= 0) return null
  const diffPct = (Math.abs(video - watch) / watch) * 100
  return { diffPct, ok: diffPct <= 5 }
}
