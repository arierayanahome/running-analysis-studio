/**
 * 0.11.48: catatan siklus haid (opsional) — hanya konteks untuk membaca RHR/HRV, bukan perkiraan tanggal haid atau masa subur.
 * RHR umumnya sedikit lebih tinggi & HRV lebih rendah di paruh kedua siklus, lalu kembali setelah haid mulai.
 */
import type { Checkin } from '../storage/types'
import { addDays, daysBetween } from '../../lib/dates'

/** Jarak (hari) antar catatan haid yang masih dianggap satu periode (ada hari yang lupa dicatat). */
const SAME_PERIOD_GAP = 7
const PRE_FROM = 20
const PRE_TO = 35

/** Hari ke berapa sejak haid terakhir mulai (1 = hari pertama); null bila belum pernah dicatat. */
export function cycleDay(checkins: readonly Pick<Checkin, 'date' | 'haid'>[], today: string): { day: number; active: boolean } | null {
  const days = [...new Set(checkins.filter((c) => c.haid && c.date <= today).map((c) => c.date))].sort().reverse()
  if (!days.length) return null
  let start = days[0]!
  for (const d of days.slice(1)) {
    if (daysBetween(d, start) > SAME_PERIOD_GAP) break
    start = d
  }
  return { day: daysBetween(start, today) + 1, active: days[0]! >= addDays(today, -1) }
}

/** Kalimat konteks untuk tren RHR/HRV; null bila tidak ada yang perlu disampaikan. */
export function cycleNote(checkins: readonly Pick<Checkin, 'date' | 'haid'>[], today: string): string | null {
  const c = cycleDay(checkins, today)
  if (!c) return null
  if (c.active) return `Haid hari ke-${c.day}. Kalau badan terasa berat, wajar untuk memilih lari santai atau istirahat.`
  if (c.day >= PRE_FROM && c.day <= PRE_TO) return `Hari ke-${c.day} sejak haid terakhir. Menjelang haid, RHR sering sedikit naik dan HRV turun, jadi belum tentu tanda kurang pulih.`
  return null
}
