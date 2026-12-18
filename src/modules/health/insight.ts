import type { Insight } from '../insights/home'
import { PAIN_ADVICE } from '../insights/recovery'
import type { Injury } from '../storage/types'
import type { CheckupDue } from './checkup'
import { injuryDay, injuryName, isActive, type InjurySuggestion } from './injury'
import { parqHasYes, type ParqDue } from './parq'

const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** Pengingat checkup tahunan di popup insight Beranda. */
export function checkupInsight(d: CheckupDue): Insight | null {
  if (d.status === 'none')
    return {
      id: 'checkup-none',
      tone: 'info',
      title: 'Belum ada hasil medical checkup',
      text: 'Simpan hasil checkup (diketik dari laporan) sebagai baseline kesehatan. Data hanya di HP ini.',
      confidence: 'high',
      advice: null,
      to: ['health'],
    }
  if (d.status === 'soon' && d.due && d.days !== null)
    return {
      id: 'checkup-soon',
      tone: 'info',
      title: d.days === 0 ? 'Checkup tahunan jatuh tempo hari ini' : `Checkup tahunan ±${d.days} hari lagi`,
      text: `Checkup terakhir ${fmt(d.last!)}; perkiraan berikutnya ${fmt(d.due)}.`,
      confidence: 'high',
      advice: 'Jadwalkan checkup, lalu ketik hasilnya untuk dibandingkan dengan baseline.',
      to: ['health'],
    }
  if (d.status === 'overdue' && d.due && d.days !== null)
    return {
      id: 'checkup-overdue',
      tone: 'warn',
      title: `Checkup tahunan lewat ${-d.days} hari`,
      text: `Checkup terakhir ${fmt(d.last!)}; perkiraan berikutnya ${fmt(d.due)}.`,
      confidence: 'high',
      advice: 'Jadwalkan checkup, lalu ketik hasilnya untuk dibandingkan dengan baseline.',
      to: ['health'],
    }
  return null
}

/** PAR-Q+: belum pernah / perlu diulang (12 bulan) / ada jawaban Ya. */
export function parqInsight(d: ParqDue): Insight | null {
  if (d.status === 'none')
    return {
      id: 'parq-none',
      tone: 'info',
      title: 'Belum mengisi PAR-Q+',
      text: '7 pertanyaan singkat kesiapan aktivitas fisik — disarankan sebelum menambah intensitas latihan.',
      confidence: 'high',
      advice: null,
      to: ['health', 'parq'],
    }
  if (d.status === 'overdue')
    return {
      id: 'parq-due',
      tone: 'info',
      title: 'PAR-Q+ perlu diisi ulang',
      text: `Terakhir diisi ${fmt(d.last!.date)} (lebih dari 12 bulan).`,
      confidence: 'high',
      advice: null,
      to: ['health', 'parq'],
    }
  if (d.last && parqHasYes(d.last))
    return {
      id: 'parq-yes',
      tone: 'warn',
      title: 'PAR-Q+: ada jawaban Ya',
      text: `Pengisian ${fmt(d.last.date)} memuat jawaban Ya.`,
      confidence: 'high',
      advice: 'Konsultasikan dengan dokter atau tenaga profesional olahraga sebelum menambah intensitas.',
      to: ['health', 'parq'],
    }
  return null
}

/** Cedera aktif (dicatat pengguna) + ajakan mencatat dari check-in nyeri. */
export function injuryInsights(injuries: readonly Injury[], suggestions: readonly InjurySuggestion[], today: string): Insight[] {
  const out: Insight[] = injuries.filter(isActive).map((i) => ({
    id: `injury-active-${i.id}`,
    tone: 'warn' as const,
    title: `Cedera aktif: ${injuryName(i)} · hari ke-${injuryDay(i, today)}`,
    text: `${i.label ? `${i.label}. ` : ''}Dicatat sejak ${fmt(i.startDate)}.`,
    confidence: 'high' as const,
    advice: 'Ikuti saran dokter/fisioterapis. Aplikasi tidak menilai kapan aman kembali berlari.',
    to: ['health', 'injury', i.id],
  }))
  for (const s of suggestions)
    out.push({
      id: `injury-suggest-${s.area}-${s.side ?? 'c'}`,
      tone: 'warn',
      title: `Nyeri ${injuryName(s)} ${s.scores.length} hari berturut-turut`,
      text: `Skor check-in: ${s.scores.join(', ')} (dari 10) sejak ${fmt(s.since)}. Ini bukan diagnosis.`,
      confidence: 'medium',
      advice: `${PAIN_ADVICE} Ketuk untuk mencatat di Riwayat cedera.`,
      to: ['health', 'injury', 'new', s.area, s.side ?? 'c'],
    })
  return out
}
