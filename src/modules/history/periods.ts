import type { Activity } from '../storage/types'
import { weekStart } from '../training/fitness'

/**
 * Paket G: volume lari per periode untuk grafik di Riwayat (Minggu · Bulan · Semester · Tahun).
 * Periode tanpa lari = 0 km (bukan dikarang). Pace rata-rata hanya dari lari yang punya jarak & waktu; tanpa itu → null ("—").
 */
export type PeriodMode = 'week' | 'month' | 'semester' | 'year'
export interface PeriodBar {
  key: string
  /** label batang (pendek) */
  short: string
  /** label lengkap (judul angka) */
  label: string
  km: number
  runs: number
  /** detik/km, null bila tidak ada lari dengan jarak & waktu */
  paceSec: number | null
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const DAY = 86_400_000
const toUtc = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const r1 = (v: number) => Math.round(v * 10) / 10
const dm = (iso: string) => `${Number(iso.slice(8, 10))} ${MON[Number(iso.slice(5, 7)) - 1]}`

/** jumlah batang per mode */
export const PERIOD_COUNT: Record<PeriodMode, number> = { week: 12, month: 12, semester: 6, year: 6 }

function keyOf(date: string, mode: PeriodMode): string {
  if (mode === 'week') return weekStart(date)
  if (mode === 'month') return date.slice(0, 7)
  if (mode === 'semester') return `${date.slice(0, 4)}-${Number(date.slice(5, 7)) <= 6 ? 1 : 2}`
  return date.slice(0, 4)
}

/** Kunci periode berurutan, berakhir di periode yang memuat `today`. Semester & tahun dimulai dari data pertama (min. 1). */
function keys(mode: PeriodMode, today: string, first: string | null): string[] {
  const out: string[] = []
  const n = PERIOD_COUNT[mode]
  if (mode === 'week') {
    const w = toUtc(weekStart(today))
    for (let i = n - 1; i >= 0; i--) out.push(toIso(w - i * 7 * DAY))
    return out
  }
  if (mode === 'month') {
    const y = Number(today.slice(0, 4))
    const m = Number(today.slice(5, 7)) - 1
    for (let i = n - 1; i >= 0; i--) {
      const t = y * 12 + m - i
      out.push(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`)
    }
    return out
  }
  if (mode === 'semester') {
    const cur = Number(today.slice(0, 4)) * 2 + (Number(today.slice(5, 7)) <= 6 ? 0 : 1)
    const start = first ? Number(first.slice(0, 4)) * 2 + (Number(first.slice(5, 7)) <= 6 ? 0 : 1) : cur
    for (let s = Math.max(start, cur - n + 1); s <= cur; s++) out.push(`${Math.floor(s / 2)}-${(s % 2) + 1}`)
    return out
  }
  const cy = Number(today.slice(0, 4))
  const fy = first ? Number(first.slice(0, 4)) : cy
  for (let y = Math.max(fy, cy - n + 1); y <= cy; y++) out.push(String(y))
  return out
}

function labels(key: string, mode: PeriodMode): { short: string; label: string } {
  if (mode === 'week') return { short: String(Number(key.slice(8, 10))), label: `${dm(key)}–${dm(toIso(toUtc(key) + 6 * DAY))}` }
  if (mode === 'month') {
    const m = MON[Number(key.slice(5, 7)) - 1]!
    return { short: m.slice(0, 1), label: `${m} ${key.slice(0, 4)}` }
  }
  if (mode === 'semester') {
    const [y, s] = key.split('-')
    return { short: `${s === '1' ? 'S1' : 'S2'} '${y!.slice(2)}`, label: `${s === '1' ? 'Jan–Jun' : 'Jul–Des'} ${y}` }
  }
  return { short: key, label: key }
}

export function periodVolumes(acts: readonly Activity[], mode: PeriodMode, today: string): PeriodBar[] {
  const past = acts.filter((a) => a.date <= today)
  const first = past.reduce<string | null>((m, a) => (m === null || a.date < m ? a.date : m), null)
  const ks = keys(mode, today, first)
  const acc = new Map(ks.map((k) => [k, { km: 0, runs: 0, pKm: 0, pSec: 0 }]))
  for (const a of past) {
    const b = acc.get(keyOf(a.date, mode))
    if (!b) continue
    b.runs++
    b.km += a.distanceKm ?? 0
    const sec = a.movingSec ?? a.elapsedSec
    if (a.distanceKm && a.distanceKm > 0 && sec && sec > 0) {
      b.pKm += a.distanceKm
      b.pSec += sec
    }
  }
  return ks.map((k) => {
    const b = acc.get(k)!
    return { key: k, ...labels(k, mode), km: r1(b.km), runs: b.runs, paceSec: b.pKm > 0 ? Math.round(b.pSec / b.pKm) : null }
  })
}

/** Perubahan km terhadap periode sebelumnya (%), null bila sebelumnya 0 / tidak ada. */
export function changePct(bars: readonly PeriodBar[], i: number): number | null {
  const prev = bars[i - 1]
  const cur = bars[i]
  if (!prev || !cur || prev.km <= 0) return null
  return Math.round(((cur.km - prev.km) / prev.km) * 100)
}

/** Tanggal mulai periode dari kuncinya. */
function startOf(key: string, mode: PeriodMode): string {
  if (mode === 'week') return key
  if (mode === 'month') return `${key}-01`
  if (mode === 'semester') return `${key.slice(0, 4)}-${key.endsWith('-1') ? '01' : '07'}-01`
  return `${key}-01-01`
}

/**
 * Paket I (audit): periode BERJALAN dibanding periode sebelumnya sampai titik yang sama (mis. 1–19 Des vs 1–19 Nov),
 * bukan dengan periode sebelumnya yang sudah penuh — dulu awal minggu/bulan selalu tampak turun jauh.
 * Periode yang sudah lewat tetap dibanding penuh (changePct). null bila periode pembanding kosong.
 */
export function currentVsPrevToDate(acts: readonly Activity[], bars: readonly PeriodBar[], mode: PeriodMode, today: string): { pct: number; prevKm: number; to: string } | null {
  const cur = bars.at(-1)
  const prev = bars.at(-2)
  if (!cur || !prev) return null
  const elapsed = Math.round((toUtc(today) - toUtc(startOf(cur.key, mode))) / DAY)
  const pStart = startOf(prev.key, mode)
  const pEndFull = toIso(toUtc(startOf(cur.key, mode)) - DAY)
  const cut = toIso(toUtc(pStart) + elapsed * DAY)
  const to = cut < pEndFull ? cut : pEndFull
  const prevKm = r1(acts.filter((a) => a.date >= pStart && a.date <= to).reduce((s, a) => s + (a.distanceKm ?? 0), 0))
  if (prevKm <= 0) return null
  return { pct: Math.round(((cur.km - prevKm) / prevKm) * 100), prevKm, to }
}
