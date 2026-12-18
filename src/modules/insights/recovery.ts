/**
 * Insight pemulihan dari check-in harian (Phase 9 tahap 7B) + pengingat cadangan.
 *
 * Prinsip: semua nilai dicatat pengguna sendiri; aplikasi tidak mendiagnosis cedera.
 * Saran berupa pengurangan beban & kapan perlu ke tenaga medis, tidak lebih.
 */
import { painFlags } from '../checkin/checkin'
import { WARN_RATIO, type ShoeTotal } from '../shoes/shoes'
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
  for (const e of painFlags(input.checkins, today).slice(0, 2))
    out.push({
      id: `pain-${e.key}`,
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
        text: 'Data hanya tersimpan di HP ini. Di Setelan, tekan "Simpan ke Drive / bagikan" (atau Export JSON) dan simpan file di tempat aman.',
        confidence: 'high',
        advice: null,
        to: ['settings'],
      })
  }
  return out
}

// ---------- Sepatu (tahap 7C) ----------


const km = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 0 })

/** Sepatu aktif yang mendekati / melewati batas km. */
export function shoeInsights(totals: readonly ShoeTotal[]): Insight[] {
  return totals
    .filter((t) => !t.shoe.retired && t.ratio >= WARN_RATIO)
    .map((t) => ({
      id: `shoe-${t.shoe.id}`,
      tone: 'info' as const,
      title: t.ratio >= 1 ? `Sepatu ${t.shoe.name} lewat batas: ${km(t.totalKm)} / ${km(t.shoe.limitKm)} km` : `Sepatu ${t.shoe.name} ${km(t.totalKm)} / ${km(t.shoe.limitKm)} km`,
      text: 'Dihitung dari km awal + lari yang tercatat. Umur sepatu umumnya 500–800 km, tergantung model, permukaan & berat badan.',
      confidence: 'medium' as const,
      advice: 'Cek bantalan yang mulai keras/tipis dan sol yang aus; siapkan pengganti dan rotasi bila memungkinkan.',
      to: ['runs'],
    }))
}
