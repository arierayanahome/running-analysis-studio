/**
 * Baris teks untuk widget Android "Lomba Berikutnya" (Phase 13A).
 *
 * Widget tidak bisa membaca data aplikasi, jadi daftar lomba dikirim lewat menu Bagikan sebagai SATU baris ≤ 500 karakter:
 *   RAL1;t=<yyyy-mm-dd dikirim>;r=<lomba>~<lomba>…
 *   lomba = nama|yyyy-mm-dd|km|target detik atau -|daftar 1/0/-|jam start HH:MM atau -
 * Sumber: lomba program aktif + jadwal lomba (yang sama digabung: tanggal sama, jarak ±0,5 km). Hanya lomba hari ini & ke depan,
 * paling banyak 6, urut tanggal. Yang dikirim hanya nama lomba, tanggal, jarak, target, status daftar & jam start —
 * tanpa lokasi, catatan, data lari, kesehatan, atau data pribadi.
 */
import type { CalendarRace } from '../race/calendar'
import { sortRaces } from '../race/calendar'
import type { PlanRace } from '../storage/types'

export const RACE_WIDGET_PREFIX = 'RAL1'
export const RACE_WIDGET_MAX = 500
export const RACE_WIDGET_COUNT = 6
const NAME_MAX = 24

export interface WidgetRace {
  name: string
  date: string
  distanceKm: number
  targetSec: number | null
  /** null = tidak diketahui (lomba program tanpa catatan di jadwal lomba) */
  registered: boolean | null
  startTime: string | null
}

const same = (a: { date: string; distanceKm: number }, b: { date: string; distanceKm: number }) => a.date === b.date && Math.abs(a.distanceKm - b.distanceKm) <= 0.5

/** Gabungkan lomba program & jadwal lomba yang belum lewat. Lomba yang sama: target program dipakai, jam & status daftar dari jadwal. */
export function widgetRaces(planRaces: readonly PlanRace[], calendar: readonly CalendarRace[], today: string): WidgetRace[] {
  const out: WidgetRace[] = []
  for (const p of planRaces.filter((r) => r.date >= today)) {
    const c = calendar.find((r) => same(p, r))
    out.push({ name: p.name, date: p.date, distanceKm: p.distanceKm, targetSec: p.targetSec ?? c?.targetSec ?? null, registered: c ? c.registered : null, startTime: c?.startTime ?? null })
  }
  for (const c of calendar.filter((r) => r.date >= today && !planRaces.some((p) => same(p, r))))
    out.push({ name: c.name, date: c.date, distanceKm: c.distanceKm, targetSec: c.targetSec ?? null, registered: c.registered, startTime: c.startTime ?? null })
  return sortRaces(out.map((r) => ({ ...r, startTime: r.startTime ?? undefined }))).map((r) => ({ ...r, startTime: r.startTime ?? null }))
}

/** Nama aman untuk format: tanpa pemisah ; | ~ = dan baris baru, spasi dirapikan, paling panjang 24 karakter. */
export const cleanName = (s: string) => s.replace(/[;|~=\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim() || 'Lomba'

const km = (v: number) => String(Math.round(v * 100) / 100)

function encodeRace(r: WidgetRace): string {
  const reg = r.registered === null ? '-' : r.registered ? '1' : '0'
  return [cleanName(r.name), r.date, km(r.distanceKm), r.targetSec ? String(Math.round(r.targetSec)) : '-', reg, r.startTime ?? '-'].join('|')
}

/** Satu baris ≤ 500 karakter; bila terlalu panjang, lomba paling jauh dibuang dulu. */
export function encodeRaceWidget(races: readonly WidgetRace[], today: string): string {
  const list = races.slice(0, RACE_WIDGET_COUNT).map(encodeRace)
  const line = (n: number) => `${RACE_WIDGET_PREFIX};t=${today};r=${list.slice(0, n).join('~')}`
  let n = list.length
  while (n > 0 && line(n).length > RACE_WIDGET_MAX) n--
  return line(n)
}
