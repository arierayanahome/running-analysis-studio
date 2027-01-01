/**
 * Seluruh riwayat latihan untuk Tanya AI (0.11.34).
 * - `monthlyHistory`: ringkasan per bulan, selalu dikirim saat Memori AI menyala.
 * - `queryHistory`: baris rinci dari periode mana pun, hanya saat AI memintanya lewat alat.
 * Batas privasi sama dengan context.ts: tanpa nama aktivitas, catatan bebas, GPS, maupun data medis.
 */
import type { Activity, Checkin, CrossSession, RunType, StrengthSession } from '../storage/types'
import { clock, type TypeSource } from './context'

export interface HistoryInput {
  today: string
  activities: readonly Activity[]
  types: ReadonlyMap<string, { type: RunType; source: TypeSource }>
  cadence: ReadonlyMap<string, number>
  checkins: readonly Checkin[]
  strength: readonly StrengthSession[]
  cross: readonly CrossSession[]
}

const r1 = (v: number | null) => (v === null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10)
const mean = (xs: readonly (number | null | undefined)[]): number | null => {
  const ok = xs.filter((x): x is number => typeof x === 'number' && Number.isFinite(x))
  return ok.length ? ok.reduce((s, x) => s + x, 0) / ok.length : null
}
const paceSec = (a: Activity) => (a.movingSec && a.distanceKm && a.distanceKm > 0.2 ? a.movingSec / a.distanceKm : null)
const paceText = (sec: number | null) => (sec === null ? null : `${clock(sec)}/km`)

/** Lebih lama dari ini tidak diringkas per bulan (tetap bisa diminta lewat alat). */
export const HISTORY_MONTHS = 60

export function monthlyHistory(i: HistoryInput) {
  const upTo = <T extends { date: string }>(xs: readonly T[]) => xs.filter((x) => x.date <= i.today)
  const runs = upTo(i.activities)
  const checkins = upTo(i.checkins)
  const strength = upTo(i.strength).filter((s) => s.finishedAt !== null)
  const cross = upTo(i.cross)
  const months = [...new Set([...runs, ...checkins, ...strength, ...cross].map((x) => x.date.slice(0, 7)))].sort()
  const km = runs.reduce((s, a) => s + (a.distanceKm ?? 0), 0)
  const longest = runs.reduce<Activity | null>((m, a) => ((a.distanceKm ?? 0) > (m?.distanceKm ?? 0) ? a : m), null)
  return {
    total_km: r1(km),
    total_lari: runs.length,
    terjauh: longest ? { km: r1(longest.distanceKm), tanggal: longest.date } : null,
    bulan_lebih_lama_tidak_ditampilkan: Math.max(0, months.length - HISTORY_MONTHS),
    per_bulan: months.slice(-HISTORY_MONTHS).map((m) => {
      const of = <T extends { date: string }>(xs: readonly T[]) => xs.filter((x) => x.date.startsWith(m))
      const r = of(runs)
      // pace bulan = waktu total / jarak total (bukan rata-rata pace)
      const timed = r.filter((a) => paceSec(a) !== null)
      const dist = timed.reduce((s, a) => s + a.distanceKm!, 0)
      const c = of(checkins)
      return {
        bulan: m,
        lari: r.length,
        km: r1(r.reduce((s, a) => s + (a.distanceKm ?? 0), 0)),
        terjauh_km: r.length ? r1(Math.max(...r.map((a) => a.distanceKm ?? 0))) : null,
        pace_rata: dist ? paceText(timed.reduce((s, a) => s + a.movingSec!, 0) / dist) : null,
        hr_rata: r1(mean(r.map((a) => a.avgHr))),
        strength: of(strength).length,
        badminton: of(cross).length,
        rhr_rata: r1(mean(c.map((x) => x.rhr))),
        hrv_rata: r1(mean(c.map((x) => x.hrv))),
        tidur_rata_jam: r1(mean(c.map((x) => x.sleepHours))),
      }
    }),
  }
}

export const HISTORY_KINDS = ['lari', 'checkin', 'strength', 'badminton'] as const
export type HistoryKind = (typeof HISTORY_KINDS)[number]
export const HISTORY_SORTS = ['terbaru', 'terlama', 'terjauh', 'tercepat'] as const
export const HISTORY_ROWS = 60

export interface HistoryQuery {
  data: HistoryKind
  dari?: string
  sampai?: string
  jenis_lari?: string
  min_km?: number
  max_km?: number
  urut?: (typeof HISTORY_SORTS)[number]
}

export function queryHistory(i: HistoryInput, q: HistoryQuery) {
  const urut = q.urut ?? 'terbaru'
  const inRange = (d: string) => d <= i.today && (!q.dari || d >= q.dari) && (!q.sampai || d <= q.sampai)
  const byDate = (a: { date: string }, b: { date: string }) => (urut === 'terlama' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date))
  const out = <T>(rows: readonly T[], map: (r: T) => object) => ({ total_cocok: rows.length, ditampilkan: Math.min(rows.length, HISTORY_ROWS), baris: rows.slice(0, HISTORY_ROWS).map(map) })

  if (q.data === 'checkin')
    return out(i.checkins.filter((c) => inRange(c.date)).sort(byDate), (c) => ({
      tanggal: c.date,
      tidur_jam: c.sleepHours,
      kualitas_tidur_1_5: c.sleepQuality,
      lelah_1_5: c.fatigue,
      pegal_1_5: c.soreness,
      rhr: c.rhr ?? null,
      hrv_ms: c.hrv ?? null,
      nyeri: c.pain.map((p) => ({ area: p.area, sisi: p.side, skor_0_10: p.score })),
    }))
  if (q.data === 'strength')
    return out(i.strength.filter((s) => s.finishedAt !== null && inRange(s.date)).sort(byDate), (s) => ({
      tanggal: s.date,
      menit: Math.round((s.finishedAt! - s.startedAt) / 60_000),
      set_selesai: s.entries.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0),
      rpe: s.rpe,
    }))
  if (q.data === 'badminton') return out(i.cross.filter((c) => inRange(c.date)).sort(byDate), (c) => ({ tanggal: c.date, menit: c.durationSec === null ? null : Math.round(c.durationSec / 60) }))

  const runs = i.activities.filter(
    (a) =>
      inRange(a.date) &&
      (q.jenis_lari === undefined || i.types.get(a.id)?.type === q.jenis_lari) &&
      (q.min_km === undefined || (a.distanceKm ?? 0) >= q.min_km) &&
      (q.max_km === undefined || (a.distanceKm !== null && a.distanceKm <= q.max_km)) &&
      (urut !== 'tercepat' || paceSec(a) !== null),
  )
  runs.sort((a, b) => (urut === 'terjauh' ? (b.distanceKm ?? 0) - (a.distanceKm ?? 0) : urut === 'tercepat' ? paceSec(a)! - paceSec(b)! : urut === 'terlama' ? a.startTime - b.startTime : b.startTime - a.startTime))
  return out(runs, (a) => {
    const t = i.types.get(a.id)
    return {
      tanggal: a.date,
      jenis: t?.type ?? null,
      jenis_sumber: t ? (t.source === 'confirmed' ? 'dikonfirmasi' : 'saran') : null,
      km: r1(a.distanceKm),
      waktu_bergerak: clock(a.movingSec),
      pace: paceText(paceSec(a)),
      hr_rata: a.avgHr,
      hr_maks: a.maxHr,
      naik_m: a.elevationGainM === null ? null : Math.round(a.elevationGainM),
      cadence_spm: i.cadence.has(a.id) ? Math.round(i.cadence.get(a.id)!) : null,
    }
  })
}
