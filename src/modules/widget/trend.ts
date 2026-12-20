/**
 * 11O: deret per minggu / per bulan untuk tiap angka di kartu "Progres" (ketuk baris → grafik).
 * Fungsi murni: periode, rata-rata per periode, ringkasan arah. Hitungan estimasi (VDOT, VO2max, prediksi)
 * memakai fungsi yang sama dengan kartu, dijalankan "per tanggal akhir periode" di features/widget/trend.
 */
export type TrendGrain = 'week' | 'month'
export type TrendMetric = 'vo2' | 'vdot' | 'lt' | 'hr' | 'cad' | 'easy' | 'p5'
export type TrendConf = 'high' | 'medium' | 'low'

export interface TrendPeriod {
  key: string
  /** label sumbu: "14 Des" / "Des 26" */
  label: string
  from: string
  /** inklusif; periode berjalan = hari ini */
  to: string
  current: boolean
}
export interface TrendPoint extends TrendPeriod {
  value: number | null
  conf: TrendConf | null
  /** jumlah lari yang dipakai (untuk angka per periode) */
  n: number | null
}

const DAY = 86_400_000
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`)

/** n periode terakhir s.d. hari ini (lama → baru). Minggu mulai Senin. */
export function trendPeriods(grain: TrendGrain, today: string, n = 12): TrendPeriod[] {
  const out: TrendPeriod[] = []
  if (grain === 'week') {
    const dow = (new Date(ms(today)).getUTCDay() + 6) % 7
    const mon0 = ms(today) - dow * DAY
    for (let i = n - 1; i >= 0; i--) {
      const from = iso(mon0 - i * 7 * DAY)
      const end = iso(mon0 - i * 7 * DAY + 6 * DAY)
      out.push({ key: from, label: `${Number(from.slice(8, 10))} ${MON[Number(from.slice(5, 7)) - 1]}`, from, to: i === 0 ? today : end, current: i === 0 })
    }
    return out
  }
  const [y, m] = today.split('-').map(Number) as [number, number]
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1))
    const from = iso(d.getTime())
    const end = iso(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))
    out.push({ key: from.slice(0, 7), label: `${MON[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`, from, to: i === 0 ? today : end, current: i === 0 })
  }
  return out
}

/** Keyakinan angka per periode dari jumlah lari. */
export const confFromN = (n: number): TrendConf | null => (n >= 3 ? 'high' : n === 2 ? 'medium' : n === 1 ? 'low' : null)

/** Lebih baik bila naik (1) atau turun (-1). */
export const TREND_BETTER: Record<TrendMetric, 1 | -1> = { vo2: 1, vdot: 1, lt: -1, hr: -1, cad: 1, easy: -1, p5: -1 }

export interface TrendSummary {
  diff: number
  /** jumlah periode antara titik pertama & terakhir yang berisi */
  span: number
  good: boolean | null
}
/** Titik pertama vs terakhir yang berisi. Null bila < 2 titik. */
export function trendSummary(points: readonly Pick<TrendPoint, 'value'>[], better: 1 | -1, dp = 1): TrendSummary | null {
  const idx = points.map((p, i) => (p.value !== null ? i : -1)).filter((i) => i >= 0)
  if (idx.length < 2) return null
  const a = points[idx[0]!]!.value!
  const b = points[idx[idx.length - 1]!]!.value!
  const diff = Math.round((b - a) * 10 ** dp) / 10 ** dp
  return { diff, span: idx[idx.length - 1]! - idx[0]!, good: diff === 0 ? null : diff > 0 === better > 0 }
}
