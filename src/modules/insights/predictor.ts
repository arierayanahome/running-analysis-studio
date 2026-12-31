/**
 * Paket K: race predictor musim lomba — memakai mesin prediksi yang sama (predict, Riegel dari usaha tercepat),
 * tanpa rumus baru. Isi: daftar lomba mendatang (program + Jadwal lomba, tanpa duplikat), selisih prediksi vs
 * target, pace yang dibutuhkan, dan petunjuk data saat keyakinan belum tinggi. Keyakinan rendah → tidak dibandingkan.
 */
import { vdotOf } from '../physio/physio'
import type { CalendarRace } from '../race/calendar'
import { sameRace } from '../race/calendar'
import type { PlanRace } from '../storage/types'
import { targetPosition, type Prediction } from './predict'

export interface SeasonRace {
  id: string
  name: string
  date: string
  distanceKm: number
  targetSec: number | null
  /** lomba santai (fun run) */
  fun: boolean
  source: 'plan' | 'calendar'
}

export const SEASON_MAX = 8

/** Lomba mendatang dari program & Jadwal lomba; lomba yang sama (tanggal & jarak) hanya sekali, data program didahulukan. */
export function seasonRaces(plan: readonly PlanRace[], calendar: readonly CalendarRace[], today: string): SeasonRace[] {
  const out: SeasonRace[] = plan
    .filter((r) => r.date >= today)
    .map((r) => ({ id: r.id, name: r.name, date: r.date, distanceKm: r.distanceKm, targetSec: r.targetSec ?? null, fun: r.goal === 'fun', source: 'plan' as const }))
  for (const c of calendar) {
    if (c.date < today) continue
    const same = out.find((r) => sameRace(r, c))
    if (same) {
      if (same.targetSec === null && c.targetSec) same.targetSec = c.targetSec
      continue
    }
    out.push({ id: c.id, name: c.name, date: c.date, distanceKm: c.distanceKm, targetSec: c.targetSec ?? null, fun: false, source: 'calendar' })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name)).slice(0, SEASON_MAX)
}

export type GapStatus = 'ahead' | 'close' | 'behind' | 'unsure' | 'none'
export interface TargetGap {
  status: GapStatus
  /** target − prediksi (detik): positif = prediksi lebih cepat dari target */
  gapSec: number | null
  /** pace target & pace prediksi (dtk/km) */
  needPace: number | null
  nowPace: number | null
  /** VDOT setara prediksi & target */
  vdotNow: number | null
  vdotNeed: number | null
}

/** Prediksi vs target. Tanpa target → 'none'; keyakinan rendah / tanpa prediksi → 'unsure' (tidak dibandingkan). */
export function targetGap(p: Prediction, targetSec: number | null): TargetGap {
  const empty = { gapSec: null, needPace: null, nowPace: null, vdotNow: null, vdotNeed: null }
  if (!targetSec) return { status: 'none', ...empty }
  if (p.timeSec === null || p.confidence === 'low') return { status: 'unsure', ...empty }
  const D = p.distanceKm
  const gapSec = Math.round(targetSec - p.timeSec)
  // audit program 31 Des: aturan sama dengan Beranda/Progres (targetPosition) — target di dalam rentang prediksi = mepet
  const pos = targetPosition(p, targetSec)
  const status: GapStatus = pos === 'behind' ? 'behind' : pos === 'ahead' ? 'ahead' : 'close'
  const r1 = (v: number) => Math.round(v * 10) / 10
  return { status, gapSec, needPace: Math.round(targetSec / D), nowPace: Math.round(p.timeSec / D), vdotNow: r1(vdotOf(D * 1000, p.timeSec)), vdotNeed: r1(vdotOf(D * 1000, targetSec)) }
}

/**
 * Data apa yang membuat prediksi lebih yakin (bukan resep latihan). null bila keyakinan sudah tinggi
 * atau belum ada prediksi sama sekali (pesan "belum ada lari" sudah ditampilkan).
 */
export function confidenceTip(p: Prediction, longestKm: number | null): string | null {
  if (p.confidence === 'high' || !p.basis) return null
  const D = p.distanceKm
  const km = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })
  const parts: string[] = []
  if (D >= 21 && (longestKm ?? 0) < 16) parts.push(`lari ≥ 16 km (terpanjang 6 minggu terakhir ${longestKm ? `${km(longestKm)} km` : 'belum ada'})`)
  if (p.basis.level !== 'hard') parts.push(D >= 21 ? 'satu lari keras 10K' : `satu lari keras / time trial ${D <= 6 ? '3–5 km' : '5–10 km'}`)
  else if (!(D / p.basis.km >= 0.5 && D / p.basis.km <= 2.1)) parts.push(`lari keras yang jaraknya lebih dekat ke ${km(D)} km`)
  if (!parts.length) return null
  return `Prediksi ${km(D)} km masih keyakinan ${p.confidence === 'medium' ? 'sedang' : 'rendah'}. Makin yakin setelah ada ${parts.join(', atau ')} dalam 6 minggu terakhir.`
}

/** Lari terpanjang (km) dalam 6 minggu sampai asOf. */
export function longestRecentKm(acts: readonly { date: string; distanceKm: number | null }[], asOf: string, fromDate: string): number | null {
  const ks = acts.filter((a) => a.date >= fromDate && a.date <= asOf && a.distanceKm).map((a) => a.distanceKm!)
  return ks.length ? Math.max(...ks) : null
}
