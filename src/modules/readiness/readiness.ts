/**
 * Ringkasan kesiapan pagi (Phase 9A).
 *
 * Kejujuran data:
 * - TIDAK ada skor gabungan. Tiap angka berdiri sendiri, dibandingkan dengan rata-rata 7 hari SEBELUMNYA milik pengguna sendiri.
 * - Tren baru ditampilkan bila metrik itu punya ≥ 5 nilai dalam 7 hari sebelumnya.
 * - "Fatigue level" & "Fitness level" Zepp hanya ditampilkan apa adanya + arah perubahan; tidak ditafsirkan baik/buruk.
 * - Kalimat status hanya dari aturan sederhana yang terbuka (lihat RULES). Bukan diagnosis.
 */
import type { Checkin } from '../storage/types'
import type { Confidence } from '../streams/monthly'

export const BASELINE_DAYS = 7
export const BASELINE_MIN = 5
/** Ambang "tidak biasa" — dibandingkan rata-rata 7 hari sebelumnya. */
export const RULES = { rhrUpBpm: 5, hrvDownPct: 15, sleepDownMin: 45 } as const

export type ReadinessKey = 'sleep' | 'hrv' | 'rhr' | 'zeppFatigue' | 'zeppFitness'
export interface ReadinessMetric {
  key: ReadinessKey
  label: string
  value: number | null
  baseline: number | null
  /** nilai baseline yang tersedia (dari 7 hari sebelumnya) */
  n: number
  /** selisih absolut (jam untuk tidur) — null bila baseline belum cukup */
  delta: number | null
  deltaPct: number | null
  /** melewati ambang RULES (hanya tidur/HRV/RHR) */
  unusual: boolean
}
export interface ReadinessSummary {
  checkin: Checkin | null
  /** check-in hari ini berisi minimal satu angka pagi */
  hasMorning: boolean
  metrics: ReadinessMetric[]
  status: { tone: 'ok' | 'warn' | 'info'; text: string; confidence: Confidence } | null
}

const LABEL: Record<ReadinessKey, string> = { sleep: 'Tidur', hrv: 'HRV', rhr: 'RHR', zeppFatigue: 'Lelah·Zepp', zeppFitness: 'Fitness·Zepp' }
const KEYS: ReadinessKey[] = ['sleep', 'hrv', 'rhr', 'zeppFatigue', 'zeppFitness']
const pick = (c: Checkin, k: ReadinessKey): number | null => (k === 'sleep' ? c.sleepHours : (c[k] ?? null))
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const r1 = (v: number) => Math.round(v * 10) / 10

export function readinessSummary(checkins: readonly Checkin[], today: string): ReadinessSummary {
  const byDate = new Map(checkins.map((c) => [c.date, c]))
  const c = byDate.get(today) ?? null
  const prev = Array.from({ length: BASELINE_DAYS }, (_, i) => byDate.get(shift(today, -(i + 1)))).filter((x): x is Checkin => !!x)
  const metrics: ReadinessMetric[] = KEYS.map((key) => {
    const value = c ? pick(c, key) : null
    const vals = prev.map((p) => pick(p, key)).filter((v): v is number => v !== null)
    const baseline = vals.length >= BASELINE_MIN ? vals.reduce((s, v) => s + v, 0) / vals.length : null
    const delta = value !== null && baseline !== null ? value - baseline : null
    const deltaPct = delta !== null && baseline ? r1((delta / baseline) * 100) : null
    const unusual =
      delta !== null &&
      ((key === 'rhr' && delta >= RULES.rhrUpBpm) || (key === 'hrv' && deltaPct !== null && deltaPct <= -RULES.hrvDownPct) || (key === 'sleep' && delta * 60 <= -RULES.sleepDownMin))
    return { key, label: LABEL[key], value, baseline: baseline === null ? null : r1(baseline), n: vals.length, delta: delta === null ? null : key === 'sleep' ? delta : r1(delta), deltaPct, unusual }
  })
  const hasMorning = metrics.some((m) => m.value !== null)
  const core = metrics.filter((m) => (m.key === 'sleep' || m.key === 'hrv' || m.key === 'rhr') && m.value !== null)
  let status: ReadinessSummary['status'] = null
  if (core.length) {
    const ready = core.filter((m) => m.baseline !== null)
    if (!ready.length) {
      const n = Math.max(...core.map((m) => m.n))
      status = { tone: 'info', text: `Baseline belum cukup (${n}/${BASELINE_MIN} hari) — tren muncul setelah 5 hari terisi.`, confidence: 'low' }
    } else {
      const minN = Math.min(...ready.map((m) => m.n))
      const confidence: Confidence = minN >= BASELINE_DAYS ? 'high' : 'medium'
      const odd = ready.filter((m) => m.unusual)
      const phrase = (m: ReadinessMetric) => (m.key === 'rhr' ? 'RHR naik' : m.key === 'hrv' ? 'HRV turun' : 'tidur lebih pendek')
      if (odd.length >= 2) status = { tone: 'warn', text: `${cap(odd.map(phrase).join(' & '))} dari biasanya — sesi berat boleh diganti easy.`, confidence }
      else if (odd.length === 1) status = { tone: 'warn', text: `${cap(phrase(odd[0]!))} dari biasanya — perhatikan rasa badan saat pemanasan.`, confidence }
      else status = { tone: 'ok', text: `${ready.map((m) => m.label).join(', ').replace(/, ([^,]*)$/, ' & $1')} dalam kisaran biasanya.`, confidence }
    }
  }
  return { checkin: c, hasMorning, metrics, status }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
