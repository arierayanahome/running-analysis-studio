/**
 * 10Q: hasil lari hari ini (dari rekaman/ringkasan aktivitas) dibanding rencana sesi.
 * Hanya angka & perbandingan — bukan penilaian bagus/buruk. Nilai yang tidak ada → null ("—").
 */
import type { Activity } from '../storage/types'

export interface ActualRun {
  id: string
  name: string
  km: number | null
  sec: number | null
  paceSec: number | null
  avgHr: number | null
}
export interface DayActual {
  runs: ActualRun[]
  km: number | null
  sec: number | null
  paceSec: number | null
  /** rata-rata HR tertimbang waktu dari lari yang punya HR */
  avgHr: number | null
}

const RUN = new Set<Activity['sport']>(['run', 'trail-run', 'virtual-run'])
/** toleransi pace terhadap rentang target (dtk/km) */
export const PACE_TOL = 5

/** Lari pada tanggal `date` (urut jam mulai). null bila tidak ada. */
export function dayActual(activities: readonly Activity[], date: string): DayActual | null {
  const list = activities.filter((a) => a.date === date && RUN.has(a.sport)).sort((a, b) => a.startTime - b.startTime)
  if (!list.length) return null
  const runs = list.map((a): ActualRun => {
    const sec = a.movingSec ?? a.elapsedSec ?? null
    const km = a.distanceKm && a.distanceKm > 0 ? a.distanceKm : null
    return { id: a.id, name: a.name || 'Lari', km, sec, paceSec: km && sec ? sec / km : null, avgHr: a.avgHr ?? null }
  })
  const kmList = runs.filter((r) => r.km !== null)
  const km = kmList.length ? kmList.reduce((t, r) => t + r.km!, 0) : null
  const secList = runs.filter((r) => r.sec !== null)
  const sec = secList.length ? secList.reduce((t, r) => t + r.sec!, 0) : null
  // pace total hanya dari lari yang punya jarak & waktu
  const both = runs.filter((r) => r.km !== null && r.sec !== null)
  const paceSec = both.length ? both.reduce((t, r) => t + r.sec!, 0) / both.reduce((t, r) => t + r.km!, 0) : null
  const hr = runs.filter((r) => r.avgHr !== null && r.sec !== null)
  const avgHr = hr.length ? Math.round(hr.reduce((t, r) => t + r.avgHr! * r.sec!, 0) / hr.reduce((t, r) => t + r.sec!, 0)) : runs.find((r) => r.avgHr !== null)?.avgHr ?? null
  return { runs, km, sec, paceSec, avgHr }
}

export type PaceVs = 'in' | 'fast' | 'slow'
/** Pace aktual vs rentang target [cepat, lambat] ± toleransi. null bila salah satu tidak ada. */
export function paceVsTarget(pace: number | null, target: [number, number] | null): PaceVs | null {
  if (pace === null || !target) return null
  const lo = Math.min(...target) - PACE_TOL
  const hi = Math.max(...target) + PACE_TOL
  return pace < lo ? 'fast' : pace > hi ? 'slow' : 'in'
}
export const PACE_VS_LABEL: Record<PaceVs, string> = { in: 'masuk target', fast: 'lebih cepat dari target', slow: 'lebih lambat dari target' }

/** Selisih jarak aktual − target (km, 1 desimal). */
export function kmDiff(km: number | null, target: number | null): number | null {
  if (km === null || target === null) return null
  return Math.round((km - target) * 10) / 10
}

// ---------- 10R: geometri bar (persen 0–100) ----------

const clampPct = (v: number) => Math.max(0, Math.min(100, Math.round(v * 10) / 10))

/** Jarak: isi = aktual, garis = rencana; skala = maks(aktual, rencana). */
export function distBar(km: number, plan: number): { fill: number; tick: number; pct: number } {
  const max = Math.max(km, plan)
  return { fill: clampPct((km / max) * 100), tick: clampPct((plan / max) * 100), pct: Math.round((km / plan) * 100) }
}

/** Pace: pita = rentang target, titik = pace aktual. Kiri = lebih cepat. `diff` dtk/km (− lebih cepat, + lebih lambat, 0 di dalam pita ± toleransi). */
export function paceBar(pace: number, target: [number, number]): { bandLeft: number; bandWidth: number; dot: number; diff: number } {
  const fast = Math.min(...target)
  const slow = Math.max(...target)
  const pad = Math.max(30, (slow - fast) * 0.8)
  const lo = Math.min(fast, pace) - pad
  const hi = Math.max(slow, pace) + pad
  const at = (p: number) => clampPct(((p - lo) / (hi - lo)) * 100)
  const vs = paceVsTarget(pace, target)
  const diff = vs === 'fast' ? Math.round(pace - fast) : vs === 'slow' ? Math.round(pace - slow) : 0
  return { bandLeft: at(fast), bandWidth: clampPct(at(slow) - at(fast)), dot: at(pace), diff }
}
export const paceDiffText = (diff: number) => (diff === 0 ? 'masuk target' : `${Math.abs(diff)} dtk ${diff < 0 ? 'lebih cepat' : 'lebih lambat'}`)

/** HR: posisi penanda di bar 5 zona sama lebar; di dalam zona linear antar-batas. `bounds` = batas bawah Z2..Z5. */
export function hrPos(hr: number, bounds: readonly [number, number, number, number]): number {
  const [b2, b3, b4, b5] = bounds
  const edges = [b2 - (b3 - b2), b2, b3, b4, b5, b5 + (b5 - b4)]
  for (let i = 0; i < 5; i++) {
    const a = edges[i]!
    const b = edges[i + 1]!
    if (hr < b || i === 4) return clampPct((i + Math.min(1, Math.max(0, (hr - a) / (b - a)))) * 20)
  }
  return 100
}
