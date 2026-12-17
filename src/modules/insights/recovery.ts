/**
 * Insight pemulihan dari check-in harian (Phase 9 tahap 7B) + pengingat cadangan.
 *
 * Prinsip: semua nilai dicatat pengguna sendiri; aplikasi tidak mendiagnosis cedera.
 * Saran berupa pengurangan beban & kapan perlu ke tenaga medis, tidak lebih.
 */
import { painKey, painLabel } from '../checkin/checkin'
import type { Checkin } from '../storage/types'
import type { Insight } from './home'

const DAY = 86_400_000
const dms = (d: string) => Date.parse(`${d}T00:00:00Z`)
const shift = (d: string, n: number) => new Date(dms(d) + n * DAY).toISOString().slice(0, 10)

export interface RecoveryInput {
  today: string
  checkins: readonly Checkin[]
  /** volume/long run baru naik tajam (dari insight lari) */
  loadSpike: boolean
  /** tanggal lokal cadangan terakhir; undefined = aturan cadangan tidak dijalankan */
  lastBackupDate?: string | null
  hasData: boolean
}

export const PAIN_ADVICE =
  'Jangan lari menahan nyeri: ganti sesi keras/long run dengan istirahat atau latihan tanpa benturan sampai nyeri reda. Bila nyeri ≥ 5/10, bengkak, mengubah cara lari, atau tidak membaik dalam 1–2 minggu, periksakan ke dokter atau fisioterapis.'
const SPIKE = ' Volume lari baru naik tajam — tahan kenaikan dulu.'

export function recoveryInsights(input: RecoveryInput): Insight[] {
  const { today, loadSpike } = input
  const out: Insight[] = []
  const byDate = new Map(input.checkins.map((c) => [c.date, c]))
  const last = (n: number) => Array.from({ length: n }, (_, i) => byDate.get(shift(today, -i))).filter((c): c is Checkin => !!c)

  // ---- nyeri: per area+sisi
  const w5 = last(5)
  const w3 = new Set(last(3).map((c) => c.date))
  const pains = new Map<string, { label: string; days: number; max3: number; latest: number }>()
  for (const c of w5)
    for (const p of c.pain) {
      if (p.score <= 0) continue
      const k = painKey(p)
      const e = pains.get(k) ?? { label: painLabel(p), days: 0, max3: 0, latest: 0 }
      e.days++
      if (w3.has(c.date)) e.max3 = Math.max(e.max3, p.score)
      e.latest = Math.max(e.latest, p.score)
      pains.set(k, e)
    }
  const flagged = [...pains.entries()].filter(([, e]) => e.max3 >= 5 || e.days >= 3).sort((a, b) => b[1].max3 - a[1].max3 || b[1].days - a[1].days)
  for (const [k, e] of flagged.slice(0, 2))
    out.push({
      id: `pain-${k}`,
      tone: 'warn',
      title: e.max3 >= 5 ? `Nyeri ${e.label} ${e.max3}/10` : `Nyeri ${e.label} berulang (${e.days} dari 5 hari)`,
      text: 'Dari check-in yang kamu isi. Aplikasi tidak bisa mendiagnosis penyebabnya.',
      confidence: 'high',
      advice: PAIN_ADVICE + (loadSpike ? SPIKE : ''),
      to: ['training', 'journal'],
    })

  // ---- lelah / pegal tinggi 3 hari berturut-turut (berakhir hari ini atau kemarin)
  const end = byDate.has(today) ? today : shift(today, -1)
  const run3 = [0, 1, 2].map((i) => byDate.get(shift(end, -i)))
  if (run3.every((c) => c && ((c.fatigue ?? 0) >= 4 || (c.soreness ?? 0) >= 4)))
    out.push({
      id: 'fatigue',
      tone: 'warn',
      title: 'Lelah/pegal tinggi 3 hari berturut-turut',
      text: 'Skor lelah atau pegal ≥ 4 dari 5 di tiga check-in terakhir.',
      confidence: 'high',
      advice: 'Ganti sesi berat berikutnya dengan easy pendek atau istirahat, dan utamakan tidur.' + (loadSpike ? SPIKE : ''),
      to: ['training', 'journal'],
    })

  // ---- tidur
  const sleeps = last(3).flatMap((c) => (c.sleepHours === null ? [] : [c.sleepHours]))
  if (sleeps.length >= 2) {
    const avg = sleeps.reduce((s, x) => s + x, 0) / sleeps.length
    if (avg < 6)
      out.push({
        id: 'sleep',
        tone: 'info',
        title: `Tidur rata-rata ${avg.toLocaleString('id-ID', { maximumFractionDigits: 1 })} jam`,
        text: `Dari ${sleeps.length} malam terakhir yang dicatat.`,
        confidence: sleeps.length >= 3 ? 'high' : 'medium',
        advice: 'Kurang tidur memperlambat pemulihan; sesi keras bisa digeser ke hari setelah tidur cukup.',
        to: ['training', 'journal'],
      })
  }

  // ---- pengingat cadangan
  if (input.lastBackupDate !== undefined && input.hasData) {
    const days = input.lastBackupDate ? Math.round((dms(today) - dms(input.lastBackupDate)) / DAY) : null
    if (days === null || days > 14)
      out.push({
        id: 'backup',
        tone: 'info',
        title: days === null ? 'Data belum pernah dicadangkan' : `Cadangan terakhir ${days} hari lalu`,
        text: 'Data hanya tersimpan di HP ini. Export JSON lalu simpan di tempat aman (mis. Drive).',
        confidence: 'high',
        advice: null,
        to: ['settings'],
      })
  }
  return out
}
