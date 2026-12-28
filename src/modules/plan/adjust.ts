/**
 * Saran penyesuaian latihan hari ini dari check-in pemulihan (Phase 9 tahap 7C).
 *
 * Aturan (transparan, tanpa skor kesiapan gabungan):
 * - Nyeri ≥ 5/10 (3 hari terakhir) atau area sama berulang ≥ 3 dari 5 hari, dan hari ini masih terasa → sesi lari jadi istirahat
 *   / latihan tanpa benturan.
 * - Lelah ≥ 4, pegal ≥ 4, atau tidur < 6 jam hari ini, dan sesinya berat → quality jadi easy pendek (60%), long run dipotong 30%.
 * - Masa pemulihan setelah lomba (8F): quality/long run jadi easy pendek, tanpa perlu check-in.
 * - 15P: angka pagi tidak biasa (≥ 2 dari tidur/HRV/RHR vs 7 hari, aturan Kesiapan pagi, keyakinan bukan rendah) atau beban
 *   7 hari > 1,5× rata-rata 4 minggu (keyakinan bukan rendah) → sesi berat diringankan sama seperti lelah/tidur kurang.
 *   Satu angka tidak biasa → hanya catatan (sama dengan Kesiapan pagi: "perhatikan rasa badan").
 * - Easy run / strides / strength / lomba tidak diubah; di luar pemulihan, tanpa check-in & tanpa lonjakan beban tidak ada saran.
 * Saran hanya saran: pengguna memilih "Pakai saran" atau "Tetap sesuai rencana". Rencana awal tidak ditimpa.
 */
import { painFlags } from '../checkin/checkin'
import { ACWR_HIGH } from '../load/load'
import type { ReadinessSummary } from '../readiness/readiness'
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
  /** asal saran: masa pemulihan lomba (tanpa check-in), check-in hari ini, atau (15P) angka pagi/beban */
  source?: 'recovery' | 'checkin' | 'signals'
}

const RUN_KINDS = new Set<PlanWorkout['kind']>(['easy', 'long', 'quality', 'strides'])
const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 })

/** Konteks pemulihan setelah lomba (8F): sesi berat di dalam masa pemulihan disarankan jadi easy, tanpa perlu check-in. */
export interface RecoveryContext {
  raceName: string
  day: number
  windowDays: number
}

/** Masa pemulihan: sesi berat jadi easy pendek (60%). `day` = H+n pada tanggal sesi. */
function recoveryAdjust(w: PlanWorkout, recovery: RecoveryContext, day: number): AdjustSuggestion {
  const km = Math.max(3, round05((w.distanceKm ?? 6) * 0.6))
  return {
    to: 'easy',
    km,
    title: `Easy run · ${fmt(km)} km`,
    reason: `Pemulihan ${recovery.raceName} (H+${day} dari ±${recovery.windowDays} hari)`,
    text: `Ganti ${w.title.toLowerCase()} dengan easy run santai. Sesi berat kembali setelah masa pemulihan dan tanpa nyeri.`,
    note: null,
    source: 'recovery',
  }
}

/**
 * Paket R: sesi berat yang AKAN datang (mis. besok) tapi masih di dalam masa pemulihan — saran sama dengan hari-H,
 * supaya Beranda tidak menampilkan "Besok: long run" yang bertentangan dengan kartu pemulihan. `daysAhead` ≥ 1.
 */
export function upcomingRecoveryAdjust(w: PlanWorkout, recovery: RecoveryContext | null, daysAhead: number): AdjustSuggestion | null {
  if (!recovery || daysAhead < 1 || w.status !== 'planned' || w.adjustment || w.edit) return null
  if (w.kind !== 'quality' && w.kind !== 'long') return null
  const day = recovery.day + daysAhead
  return day <= recovery.windowDays ? recoveryAdjust(w, recovery, day) : null
}

/** 15P: sinyal tambahan — Kesiapan pagi (readinessSummary hari ini) & rasio beban 7 hari vs 4 minggu (null = tidak dipakai). */
export interface AdjustSignals {
  readiness?: ReadinessSummary | null
  loadRatio?: number | null
}

/** 15P: alasan dari angka pagi (≥ 2 tidak biasa, keyakinan bukan rendah) dan lonjakan beban. */
export function signalReasons(s: AdjustSignals | undefined): string[] {
  const out: string[] = []
  const r = s?.readiness
  if (r?.hasMorning && r.status && r.status.confidence !== 'low') {
    const odd = r.metrics.filter((m) => m.unusual)
    if (odd.length >= 2) out.push(...odd.map(oddText))
  }
  if (s?.loadRatio != null && s.loadRatio > ACWR_HIGH) out.push(`beban 7 hari ${fmt(s.loadRatio)}× rata-rata 4 minggu`)
  return out
}
const oddText = (m: ReadinessSummary['metrics'][number]): string => {
  if (m.key === 'hrv') return `HRV ${fmt(m.value ?? 0)} ms (${m.deltaPct !== null ? `${fmt(m.deltaPct).replace('-', '−')}%` : 'turun'})`
  if (m.key === 'rhr') return `RHR ${fmt(m.value ?? 0)} bpm (+${fmt(m.delta ?? 0)})`
  return `tidur ${fmt(m.value ?? 0)} jam`
}

export function suggestAdjustment(w: PlanWorkout, checkins: readonly Checkin[], today: string, recovery?: RecoveryContext | null, signals?: AdjustSignals): AdjustSuggestion | null {
  if (w.date !== today || !RUN_KINDS.has(w.kind) || w.status !== 'planned') return null
  const c = checkins.find((x) => x.date === today)
  const inRecovery = recovery && recovery.day <= recovery.windowDays && (w.kind === 'quality' || w.kind === 'long')
  const sig = w.kind === 'quality' || w.kind === 'long' ? signalReasons(signals) : []
  if (!c && !inRecovery && !sig.length) return null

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

  if (inRecovery) return recoveryAdjust(w, recovery, recovery.day)

  const tired: string[] = []
  if (c && (c.fatigue ?? 0) >= 4) tired.push(`Lelah ${c.fatigue}/5`)
  if (c && (c.soreness ?? 0) >= 4) tired.push(`pegal ${c.soreness}/5`)
  if (c && c.sleepHours !== null && c.sleepHours < 6) tired.push(`tidur ${fmt(c.sleepHours)} jam`)
  const feel = tired.length
  for (const x of sig) if (!(x.startsWith('tidur') && tired.some((t) => t.startsWith('tidur')))) tired.push(x)
  if (!tired.length) return null
  const reason = tired.join(' · ').replace(/^./, (x) => x.toUpperCase())
  const source: AdjustSuggestion['source'] = tired.length > feel ? 'signals' : 'checkin'
  if (w.kind === 'quality') {
    const km = Math.max(3, round05((w.distanceKm ?? 6) * 0.6))
    return { to: 'easy', km, title: `Easy run · ${fmt(km)} km`, reason, text: `Ganti ${w.title.toLowerCase()} dengan easy run pendek (napas santai, bisa ngobrol). Sesi berat bisa digeser ke hari setelah badan pulih.`, note: null, source }
  }
  if (w.kind === 'long' && w.distanceKm) {
    const km = Math.max(3, round05(w.distanceKm * 0.7))
    return { to: 'shorten', km, title: `Long run dipendekkan · ${fmt(km)} km`, reason, text: `Potong jarak sekitar 30% dan jaga pace tetap santai.`, note: null, source }
  }
  return null
}

/** Tampilan sesi setelah keputusan "Pakai saran". */
export function adjustedLabel(a: WorkoutAdjustment): string {
  if (a.to === 'rest') return 'Istirahat / latihan tanpa benturan'
  if (a.to === 'easy') return `Easy run${a.km !== null ? ` · ${fmt(a.km)} km` : ''}`
  return `Long run dipendekkan${a.km !== null ? ` · ${fmt(a.km)} km` : ''}`
}
