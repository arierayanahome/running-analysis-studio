/**
 * Saran penyesuaian latihan hari ini dari check-in pemulihan (Phase 9 tahap 7C).
 *
 * Aturan (transparan, tanpa skor kesiapan gabungan):
 * - Nyeri ≥ 5/10 (3 hari terakhir) atau area sama berulang ≥ 3 dari 5 hari, dan hari ini masih terasa → sesi lari jadi istirahat
 *   / latihan tanpa benturan.
 * - Lelah ≥ 4, pegal ≥ 4, atau tidur < 6 jam hari ini, dan sesinya berat → quality jadi easy pendek (60%), long run dipotong 30%.
 * - Masa pemulihan setelah lomba (8F): quality/long run jadi easy pendek, tanpa perlu check-in.
 * - Easy run / strides / strength / lomba tidak diubah; di luar pemulihan, tanpa check-in hari ini tidak ada saran.
 * Saran hanya saran: pengguna memilih "Pakai saran" atau "Tetap sesuai rencana". Rencana awal tidak ditimpa.
 */
import { painFlags } from '../checkin/checkin'
import type { Checkin, PlanWorkout, WorkoutAdjustment } from '../storage/types'
import { round05 } from './generate'

export interface AdjustSuggestion {
  to: WorkoutAdjustment['to']
  km: number | null
  title: string
  reason: string
  /** penjelasan singkat apa yang dilakukan */
  text: string
  /** saran tambahan (mis. kapan ke tenaga medis) */
  note: string | null
}

const RUN_KINDS = new Set<PlanWorkout['kind']>(['easy', 'long', 'quality', 'strides'])
const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 })

/** Konteks pemulihan setelah lomba (8F): sesi berat di dalam masa pemulihan disarankan jadi easy, tanpa perlu check-in. */
export interface RecoveryContext {
  raceName: string
  day: number
  windowDays: number
}

export function suggestAdjustment(w: PlanWorkout, checkins: readonly Checkin[], today: string, recovery?: RecoveryContext | null): AdjustSuggestion | null {
  if (w.date !== today || !RUN_KINDS.has(w.kind) || w.status !== 'planned') return null
  const c = checkins.find((x) => x.date === today)
  const inRecovery = recovery && recovery.day <= recovery.windowDays && (w.kind === 'quality' || w.kind === 'long')
  if (!c && !inRecovery) return null

  const pains = c ? painFlags(checkins, today).filter((p) => p.today > 0) : []
  if (pains.length) {
    const p = pains[0]!
    return {
      to: 'rest',
      km: null,
      title: 'Istirahat / latihan tanpa benturan',
      reason: `Nyeri ${p.label.toLowerCase()} ${p.today}/10${p.days >= 3 ? ` (${p.days} dari 5 hari)` : ''}`,
      text: 'Ganti lari hari ini dengan istirahat atau latihan tanpa benturan (sepeda, jalan santai, mobilitas) yang tidak memicu nyeri.',
      note: 'Bila nyeri ≥ 5/10, bengkak, mengubah cara lari, atau tidak membaik dalam 1–2 minggu, periksakan ke dokter atau fisioterapis.',
    }
  }

  if (inRecovery) {
    const km = Math.max(3, round05((w.distanceKm ?? 6) * 0.6))
    return {
      to: 'easy',
      km,
      title: `Easy run · ${fmt(km)} km`,
      reason: `Pemulihan ${recovery.raceName} (H+${recovery.day} dari ±${recovery.windowDays} hari)`,
      text: `Ganti ${w.title.toLowerCase()} dengan easy run santai. Sesi berat kembali setelah masa pemulihan dan tanpa nyeri.`,
      note: null,
    }
  }
  if (!c) return null

  const tired: string[] = []
  if ((c.fatigue ?? 0) >= 4) tired.push(`Lelah ${c.fatigue}/5`)
  if ((c.soreness ?? 0) >= 4) tired.push(`pegal ${c.soreness}/5`)
  if (c.sleepHours !== null && c.sleepHours < 6) tired.push(`tidur ${fmt(c.sleepHours)} jam`)
  if (!tired.length) return null
  const reason = tired.join(' · ').replace(/^./, (x) => x.toUpperCase())
  if (w.kind === 'quality') {
    const km = Math.max(3, round05((w.distanceKm ?? 6) * 0.6))
    return { to: 'easy', km, title: `Easy run · ${fmt(km)} km`, reason, text: `Ganti ${w.title.toLowerCase()} dengan easy run pendek (napas santai, bisa ngobrol). Sesi berat bisa digeser ke hari setelah badan pulih.`, note: null }
  }
  if (w.kind === 'long' && w.distanceKm) {
    const km = Math.max(3, round05(w.distanceKm * 0.7))
    return { to: 'shorten', km, title: `Long run dipendekkan · ${fmt(km)} km`, reason, text: `Potong jarak sekitar 30% dan jaga pace tetap santai.`, note: null }
  }
  return null
}

/** Tampilan sesi setelah keputusan "Pakai saran". */
export function adjustedLabel(a: WorkoutAdjustment): string {
  if (a.to === 'rest') return 'Istirahat / latihan tanpa benturan'
  if (a.to === 'easy') return `Easy run${a.km !== null ? ` · ${fmt(a.km)} km` : ''}`
  return `Long run dipendekkan${a.km !== null ? ` · ${fmt(a.km)} km` : ''}`
}
