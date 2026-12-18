import type { Insight } from '../insights/home'
import type { CheckupDue } from './checkup'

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
