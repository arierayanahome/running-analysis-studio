/**
 * Ringkasan untuk widget Android "Progres Lari" (Phase 10U; nama lama "Progres Bulanan").
 *
 * Widget tidak bisa membaca data aplikasi, jadi pengguna mengirim SATU BARIS teks lewat menu Bagikan Android.
 * Isinya hanya angka ringkasan: km & HR rata-rata 6 bulan, VO2max (dari HR), VDOT, threshold, cadence, HR di pace easy,
 * prediksi 5K, km per hari minggu ini + tanda intensitas, dan streak minggu. Tidak ada GPS, nama, rute, umur, catatan
 * atau data kesehatan — umur hanya dipakai di HP untuk menghitung kelas, yang dikirim cuma kelasnya.
 *
 * Format (≤ 500 karakter, pemisah ";"; "-" = belum ada data):
 *   RAS1;t=<yyyy-mm-dd dikirim>;km=<6 bulan, lama→baru>;hr=<6 bulan>;z=<zona HR rata-rata bulan ini 1-5>
 *   ;vo=<sekarang>,<bulan lalu>,<kelas>;vd=<sekarang>,<bulan lalu>,<kelas age-grade>,<persen>
 *   ;lt=<pace detik/km>,<pace bulan lalu>,<HR>;cd=<spm>,<bulan lalu>;he=<bpm>,<bulan lalu>,<pace acuan detik/km>
 *   ;p5=<detik>,<bulan lalu>,<target>;w=<7 hari Sen..Min: km, akhiran h = intensitas tinggi, 0 = libur, kosong = belum lewat>
 *   ;st=<streak minggu ≥ target>;tg=<target lari per minggu>
 */
import type { AgClass, Vo2Class } from '../profile/body'
import { addDays as shiftDay, mondayOf } from '../../lib/dates'
export { shiftDay }

export const WIDGET_PREFIX = 'RAS1'
export const WIDGET_MAX = 500
export const WEEK_TARGET = 5
/** 0.11.48: target tanpa program dan tanpa kebiasaan yang bisa dibaca. */
export const WEEK_TARGET_NEW = 3
/**
 * 15N: target hari lari per minggu = jumlah hari lari di program aktif (1–7). Dipakai Widget & Rapor.
 * 0.11.48: tanpa program mengikuti kebiasaan (rata-rata minggu yang ada larinya dari 4 minggu penuh terakhir, 2–5); dulu selalu 5.
 */
export function weekTargetFor(runDays: readonly number[] | null | undefined, runs: readonly RunLite[] = [], today?: string): number {
  if (runDays?.length) return Math.min(7, Math.max(1, runDays.length))
  if (!today) return WEEK_TARGET_NEW
  const mon = mondayOf(today)
  const active = [1, 2, 3, 4].map((w) => runDaysInWeek(runs, shiftDay(mon, -7 * w))).filter((n) => n > 0)
  if (active.length < 2) return WEEK_TARGET_NEW
  return Math.min(WEEK_TARGET, Math.max(2, Math.round(active.reduce((s, n) => s + n, 0) / active.length)))
}
export const STREAK_MAX_WEEKS = 52

/** Senin dari minggu tanggal d. */
export const mondayOfDay = mondayOf

export interface WeekDay {
  date: string
  /** null = hari belum lewat */
  km: number | null
  hard: boolean
}
export interface WidgetSummary {
  today: string
  /** 6 bulan, lama → baru (bulan berjalan terakhir) */
  months: { ym: string; km: number; hr: number | null }[]
  zone: number | null
  vo2: { now: number | null; prev: number | null; cls: Vo2Class | null }
  vdot: { now: number | null; prev: number | null; ag: { cls: AgClass; pct: number } | null }
  /** 15N: `src` = sumber pace ambang — 'jam' bila LTHR yang dipakai dari jam & ada pace ambang jam, else 'app' (VDOT) */
  lt: { pace: number | null; prevPace: number | null; hr: number | null; src?: 'jam' | 'app' }
  cad: { now: number | null; prev: number | null }
  hrEasy: { now: number | null; prev: number | null; pace: number | null }
  pred5k: { now: number | null; prev: number | null; target: number | null }
  /** 11N: HR maks yang dipakai (untuk LTHR % HR maks) */
  maxHr?: number | null
  /** 11N: zona (1..5) dari HR di pace easy */
  easyZone?: number | null
  week: WeekDay[]
  /** Paket I: km bulan lalu s.d. tanggal yang sama (pembanding adil untuk bulan berjalan); null bila tidak ada lari */
  prevToDate?: number | null
  streak: number
  target: number
}

type RunLite = { date: string; distanceKm: number | null; avgHr: number | null }

/** HR rata-rata per sesi lari dalam satu bulan (rata-rata dari HR rata-rata tiap lari). */
export function monthHr(runs: readonly RunLite[], ym: string): number | null {
  const hs = runs.filter((a) => a.date.slice(0, 7) === ym && (a.distanceKm ?? 0) > 0 && a.avgHr).map((a) => a.avgHr!)
  return hs.length ? Math.round(hs.reduce((s, h) => s + h, 0) / hs.length) : null
}

/**
 * Paket I: km bulan lalu dari tanggal 1 s.d. tanggal yang sama dengan hari ini (dibatasi panjang bulan lalu),
 * supaya bulan berjalan dibandingkan secara adil — bukan dengan bulan lalu yang sudah penuh.
 */
export function prevMonthToDate(runs: readonly RunLite[], today: string): { km: number; day: number; ym: string } {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number]
  const py = m === 1 ? y - 1 : y
  const pm = m === 1 ? 12 : m - 1
  const ym = `${py}-${String(pm).padStart(2, '0')}`
  const len = new Date(Date.UTC(py, pm, 0)).getUTCDate()
  const day = Math.min(d, len)
  const end = `${ym}-${String(day).padStart(2, '0')}`
  const km = runs.filter((a) => a.date >= `${ym}-01` && a.date <= end).reduce((s, a) => s + (a.distanceKm ?? 0), 0)
  return { km: Math.round(km * 10) / 10, day, ym }
}

/** Senin–Minggu minggu ini: km per hari (null = belum lewat) + tanda intensitas tinggi. */
export function weekDays(runs: readonly RunLite[], hardDays: ReadonlySet<string>, today: string): WeekDay[] {
  const mon = mondayOfDay(today)
  return Array.from({ length: 7 }, (_, i) => {
    const date = shiftDay(mon, i)
    const km = runs.filter((a) => a.date === date).reduce((s, a) => s + (a.distanceKm ?? 0), 0)
    if (date > today) return { date, km: null, hard: false }
    return { date, km: Math.round(km * 10) / 10, hard: km > 0 && hardDays.has(date) }
  })
}

/** Jumlah hari lari dalam minggu yang dimulai Senin mon. */
export function runDaysInWeek(runs: readonly RunLite[], mon: string): number {
  const end = shiftDay(mon, 6)
  return new Set(runs.filter((a) => (a.distanceKm ?? 0) > 0 && a.date >= mon && a.date <= end).map((a) => a.date)).size
}

/**
 * Streak: minggu berturut-turut dengan ≥ target hari lari. Minggu berjalan ikut dihitung hanya bila SUDAH tembus;
 * kalau belum, hitungan mulai dari minggu lalu (minggu berjalan belum gagal).
 */
export function weekStreak(runs: readonly RunLite[], today: string, target = WEEK_TARGET): number {
  const mon = mondayOfDay(today)
  let n = runDaysInWeek(runs, mon) >= target ? 1 : 0
  for (let w = 1; w <= STREAK_MAX_WEEKS; w++) {
    if (runDaysInWeek(runs, shiftDay(mon, -7 * w)) >= target) n++
    else break
  }
  return n
}

const VO2_CODE: Record<Vo2Class, string> = { 'very-poor': 'vp', poor: 'p', fair: 'f', good: 'g', excellent: 'e', superior: 's' }
const AG_CODE: Record<AgClass, string> = { recreational: 'r', local: 'l', regional: 'rg', national: 'n', world: 'w' }

const n = (v: number | null | undefined, dp = 0) => (v === null || v === undefined || !Number.isFinite(v) ? '-' : String(dp ? Math.round(v * 10 ** dp) / 10 ** dp : Math.round(v)))

/** Satu baris teks untuk widget (lihat format di atas). */
export function encodeWidget(s: WidgetSummary): string {
  const parts = [
    WIDGET_PREFIX,
    `t=${s.today}`,
    `km=${s.months.map((m) => n(m.km, 1)).join(',')}`,
    `hr=${s.months.map((m) => n(m.hr)).join(',')}`,
    `z=${n(s.zone)}`,
    `vo=${n(s.vo2.now, 1)},${n(s.vo2.prev, 1)},${s.vo2.cls ? VO2_CODE[s.vo2.cls] : '-'}`,
    `vd=${n(s.vdot.now, 1)},${n(s.vdot.prev, 1)},${s.vdot.ag ? `${AG_CODE[s.vdot.ag.cls]},${n(s.vdot.ag.pct)}` : '-,-'}`,
    `lt=${n(s.lt.pace)},${n(s.lt.prevPace)},${n(s.lt.hr)}`,
    `cd=${n(s.cad.now)},${n(s.cad.prev)}`,
    `he=${n(s.hrEasy.now)},${n(s.hrEasy.prev)},${n(s.hrEasy.pace)}`,
    `p5=${n(s.pred5k.now)},${n(s.pred5k.prev)},${n(s.pred5k.target)}`,
    `w=${s.week.map((d) => (d.km === null ? '' : d.km > 0 ? n(d.km, 1) + (d.hard ? 'h' : '') : '0')).join(',')}`,
    `st=${s.streak}`,
    `tg=${s.target}`,
  ]
  return parts.join(';').slice(0, WIDGET_MAX)
}

export type TextShareOutcome = 'shared' | 'cancelled' | 'copied' | 'failed'
/** Bagian navigator yang dipakai (bisa diganti di tes). */
export interface TextShareNav {
  share?: (data: ShareData) => Promise<void>
  clipboard?: { writeText: (t: string) => Promise<void> }
}

/** Kirim teks lewat menu Bagikan Android; tanpa menu share → salin ke papan klip. */
export async function shareText(nav: TextShareNav | undefined, text: string): Promise<TextShareOutcome> {
  if (nav?.share) {
    try {
      await nav.share({ text })
      return 'shared'
    } catch (e) {
      const name = typeof e === 'object' && e !== null && 'name' in e ? String((e as { name: unknown }).name) : ''
      if (name === 'AbortError') return 'cancelled'
    }
  }
  try {
    if (!nav?.clipboard) return 'failed'
    await nav.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}
