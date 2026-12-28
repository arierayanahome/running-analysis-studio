/**
 * 15O: tren check-in pagi (HRV, RHR, tidur) — rata-rata 7 hari, kisaran normal 60 hari, hari tidak biasa, kaitan dengan
 * sesi keras, kerutinan isi. Murni (tanpa DB). Bukan diagnosis: kalimat analisa hanya membandingkan dengan pola sendiri,
 * saran hanya bila keyakinan bukan rendah.
 */
import { addDays as shift } from '../../lib/dates'
import { readinessSummary } from '../readiness/readiness'
import type { Checkin } from '../storage/types'

export type TrendKey = 'hrv' | 'rhr' | 'sleep'
export type TrendConf = 'high' | 'medium' | 'low'
export const TREND_LABEL: Record<TrendKey, string> = { hrv: 'HRV', rhr: 'RHR', sleep: 'Tidur' }
export const TREND_UNIT: Record<TrendKey, string> = { hrv: 'ms', rhr: 'bpm', sleep: 'jam' }
/** naik = lebih baik? (RHR: turun lebih baik) */
const UP_GOOD: Record<TrendKey, boolean> = { hrv: true, rhr: false, sleep: true }

const BAND_DAYS = 60
const BAND_MIN = 20
const ROLL = 7
const ROLL_MIN = 4

export interface TrendDay {
  date: string
  value: number | null
  /** rata-rata 7 hari (≥ 4 nilai) */
  avg7: number | null
  /** tidak biasa vs 7 hari sebelumnya (aturan kartu kesiapan) */
  unusual: boolean
  hard: boolean
}
export interface CheckinTrend {
  key: TrendKey
  days: TrendDay[]
  /** kisaran normal = rata-rata ± 1 SD dari 60 hari sebelum 7 hari terakhir */
  band: { lo: number; hi: number; mean: number; n: number } | null
  now7: number | null
  filled: { days: number; of: number }
  /** kalimat analisa (urut penting); kosong = belum cukup data */
  lines: { text: string; tone: 'ok' | 'warn' | 'info' }[]
  confidence: TrendConf
}

const pick = (c: Checkin, k: TrendKey): number | null => (k === 'sleep' ? c.sleepHours : (c[k] ?? null))
const mean = (xs: readonly number[]) => xs.reduce((s, v) => s + v, 0) / xs.length
const sd = (xs: readonly number[]) => {
  const m = mean(xs)
  return Math.sqrt(xs.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, xs.length - 1))
}
const r1 = (v: number) => Math.round(v * 10) / 10
export const fmtTrend = (k: TrendKey, v: number) => {
  if (k !== 'sleep') return String(Math.round(v))
  const h = Math.floor(v + 1e-9)
  return `${h}:${String(Math.round((v - h) * 60)).padStart(2, '0')}`
}
const diffText = (k: TrendKey, d: number) => (k === 'sleep' ? `${Math.round(Math.abs(d) * 60)} menit` : `${Math.round(Math.abs(d))} ${TREND_UNIT[k]}`)

/** `hardDays`: tanggal sesi lari keras (titik "Lari keras" kalender). `span`: jumlah hari grafik (s.d. hari ini). */
export function checkinTrend(checkins: readonly Checkin[], key: TrendKey, today: string, span: number, hardDays: ReadonlySet<string> = new Set()): CheckinTrend {
  const byDate = new Map(checkins.filter((c) => c.date <= today).map((c) => [c.date, c]))
  const val = (d: string) => {
    const c = byDate.get(d)
    return c ? pick(c, key) : null
  }
  const valsIn = (from: string, to: string) => {
    const out: number[] = []
    for (let d = from; d <= to; d = shift(d, 1)) {
      const v = val(d)
      if (v !== null) out.push(v)
    }
    return out
  }
  const avg7At = (d: string) => {
    const v = valsIn(shift(d, -(ROLL - 1)), d)
    return v.length >= ROLL_MIN ? r1(mean(v)) : null
  }
  const days: TrendDay[] = []
  for (let i = span - 1; i >= 0; i--) {
    const date = shift(today, -i)
    const value = val(date)
    const unusual = value !== null && !!readinessSummary(checkins, date).metrics.find((m) => m.key === key)?.unusual
    days.push({ date, value, avg7: avg7At(date), unusual, hard: hardDays.has(date) })
  }
  const bandVals = valsIn(shift(today, -(ROLL + BAND_DAYS - 1)), shift(today, -ROLL))
  const band = bandVals.length >= BAND_MIN ? (() => {
    const m = mean(bandVals)
    const s = Math.max(sd(bandVals), key === 'sleep' ? 0.25 : 1)
    return { lo: r1(m - s), hi: r1(m + s), mean: r1(m), n: bandVals.length }
  })() : null
  const now7 = avg7At(today)
  const filled30 = valsIn(shift(today, -29), today).length
  const confidence: TrendConf = band && filled30 >= 24 ? 'high' : band && filled30 >= 14 ? 'medium' : 'low'

  const lines: CheckinTrend['lines'] = []
  const L = TREND_LABEL[key]
  if (now7 !== null && band) {
    const f = (v: number) => fmtTrend(key, v)
    const range = `${f(band.lo)}–${f(band.hi)}`
    if (now7 < band.lo || now7 > band.hi) {
      const good = (now7 > band.hi) === UP_GOOD[key]
      const where = now7 > band.hi ? 'di atas' : 'di bawah'
      lines.push({
        tone: good ? 'ok' : 'warn',
        text: `${L} 7 hari terakhir ${f(now7)} ${TREND_UNIT[key]}, ${where} kisaran biasanya (${range}).${!good && confidence !== 'low' ? ' Tubuh mungkin belum pulih penuh — sesi berat boleh diganti easy bila badan juga terasa berat.' : ''}`,
      })
    } else lines.push({ tone: 'ok', text: `${L} 7 hari terakhir ${f(now7)} ${TREND_UNIT[key]}, dalam kisaran biasanya (${range}).` })
  }
  // tren panjang: 30 hari terakhir vs 30 hari, 2 bulan sebelumnya
  const recent = valsIn(shift(today, -29), today)
  const old = valsIn(shift(today, -89), shift(today, -60))
  if (recent.length >= 14 && old.length >= 14) {
    const d = mean(recent) - mean(old)
    const big = key === 'sleep' ? Math.abs(d) >= 0.25 : Math.abs(d) >= (key === 'rhr' ? 2 : 3)
    if (big) {
      const good = d > 0 === UP_GOOD[key]
      const extra = key === 'rhr' && d < 0 ? ' — pola yang sering menyertai kebugaran aerobik yang membaik.' : '.'
      lines.push({ tone: good ? 'ok' : 'info', text: `Rata-rata ${key === 'sleep' ? 'tidur' : L} sebulan terakhir ${d > 0 ? 'naik' : 'turun'} ${diffText(key, d)} dibanding 2 bulan lalu${extra}` })
    }
  }
  // kaitan dengan sesi keras: pagi sesudah hari keras vs pagi lain (60 hari)
  if (key !== 'sleep') {
    const after: number[] = []
    const other: number[] = []
    for (let i = 0; i < 60; i++) {
      const d = shift(today, -i)
      const v = val(d)
      if (v === null) continue
      ;(hardDays.has(shift(d, -1)) ? after : other).push(v)
    }
    if (after.length >= 4 && other.length >= 10) {
      const d = mean(after) - mean(other)
      const pct = Math.round((d / mean(other)) * 100)
      if (key === 'hrv' && Math.abs(pct) >= 5) lines.push({ tone: 'info', text: `Pagi sesudah sesi keras, HRV rata-rata ${Math.abs(pct)}% ${pct < 0 ? 'lebih rendah' : 'lebih tinggi'} dari pagi lain (${after.length} kali).` })
      if (key === 'rhr' && Math.abs(d) >= 2) lines.push({ tone: 'info', text: `Pagi sesudah sesi keras, RHR rata-rata ${Math.round(Math.abs(d))} bpm ${d > 0 ? 'lebih tinggi' : 'lebih rendah'} dari pagi lain (${after.length} kali).` })
    }
  } else {
    const short = valsIn(shift(today, -13), today).filter((v) => v < 6).length
    if (short >= 3) lines.push({ tone: 'warn', text: `${short} malam di bawah 6 jam dalam 14 hari terakhir.` })
  }
  if (!band) lines.push({ tone: 'info', text: `Kisaran normal muncul setelah ${BAND_MIN} hari terisi (${bandVals.length} sekarang).` })
  return { key, days, band, now7, filled: { days: filled30, of: 30 }, lines, confidence }
}
