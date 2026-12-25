/**
 * Jadwal lomba — daftar lomba yang diikuti/diincar, terpisah dari program latihan.
 * Hanya untuk dicatat & diingatkan (kartu "lomba berikutnya" di Beranda); tidak mengubah jadwal latihan.
 * Disimpan di settings (`raceCalendar`) & ikut cadangan.
 */
import type { PlanRace } from '../storage/types'
import { DAY_MS as DAY } from '../../lib/dates'

export const RACE_CALENDAR_KEY = 'raceCalendar'
export const CALENDAR_MAX = 50

export interface CalendarRace {
  id: string
  name: string
  /** yyyy-mm-dd */
  date: string
  distanceKm: number
  /** jam start "HH:MM" */
  startTime?: string
  location?: string
  note?: string
  /** sudah daftar / bayar */
  registered: boolean
  /** target waktu finish (detik), opsional */
  targetSec?: number | null
  createdAt: number
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const optStr = (v: unknown, max: number) => v === undefined || (typeof v === 'string' && v.length <= max)

export function validCalendarRace(v: unknown): v is CalendarRace {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const r = v as Record<string, unknown>
  return (
    typeof r.id === 'string' &&
    r.id.length > 0 &&
    typeof r.name === 'string' &&
    r.name.trim().length > 0 &&
    r.name.length <= 60 &&
    typeof r.date === 'string' &&
    DATE.test(r.date) &&
    typeof r.distanceKm === 'number' &&
    r.distanceKm > 0 &&
    r.distanceKm <= 250 &&
    (r.startTime === undefined || (typeof r.startTime === 'string' && TIME.test(r.startTime))) &&
    optStr(r.location, 80) &&
    optStr(r.note, 200) &&
    typeof r.registered === 'boolean' &&
    (r.targetSec === undefined || r.targetSec === null || (typeof r.targetSec === 'number' && r.targetSec > 0)) &&
    typeof r.createdAt === 'number'
  )
}

export function validCalendar(v: unknown): v is CalendarRace[] {
  return Array.isArray(v) && v.length <= CALENDAR_MAX && v.every(validCalendarRace)
}

export const sortRaces = <T extends { date: string; startTime?: string }>(rs: readonly T[]) =>
  [...rs].sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''))

export function splitCalendar(rs: readonly CalendarRace[], today: string) {
  const sorted = sortRaces(rs)
  return { upcoming: sorted.filter((r) => r.date >= today), past: sorted.filter((r) => r.date < today).reverse() }
}

export const daysUntil = (date: string, today: string) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY)

/** Lomba program & jadwal lomba yang sama (tanggal sama, jarak ±0,5 km) dianggap satu. */
export const sameRace = (a: { date: string; distanceKm: number }, b: { date: string; distanceKm: number }) => a.date === b.date && Math.abs(a.distanceKm - b.distanceKm) <= 0.5

export type NextRace =
  | { source: 'plan'; race: PlanRace; extra: CalendarRace | null }
  | { source: 'calendar'; race: CalendarRace; extra: null }

/** Lomba terdekat dari program + jadwal lomba. Bila sama, data program dipakai (ada rencana pacing) & jadwal melengkapi jam/lokasi. */
export function nextRace(planRaces: readonly PlanRace[], calendar: readonly CalendarRace[], today: string): NextRace | null {
  const p = sortRaces(planRaces.filter((r) => r.date >= today))[0] ?? null
  const c = sortRaces(calendar.filter((r) => r.date >= today && !planRaces.some((x) => sameRace(x, r))))[0] ?? null
  if (p && (!c || p.date <= c.date)) return { source: 'plan', race: p, extra: calendar.find((r) => sameRace(p, r)) ?? null }
  return c ? { source: 'calendar', race: c, extra: null } : null
}

/** Pengingat singkat menurut jarak hari. */
export function raceReminder(daysLeft: number, registered: boolean | null): string | null {
  if (daysLeft === 0) return 'Hari ini — semangat!'
  if (daysLeft === 1) return 'Besok — siapkan perlengkapan & tidur cukup'
  if (daysLeft <= 3) return 'Ambil race pack, cek jam start & rute'
  if (daysLeft <= 7) return 'Minggu lomba — kurangi volume, jaga tidur'
  if (registered === false && daysLeft <= 60) return 'Belum daftar — cek batas pendaftaran'
  return null
}

export interface CalendarForm {
  name: string
  date: string
  distance: string
  startTime: string
  location: string
  target: string
  registered: boolean
  note: string
}

export const emptyCalendarForm = (): CalendarForm => ({ name: '', date: '', distance: '10', startTime: '', location: '', target: '', registered: false, note: '' })

export const toCalendarForm = (r: CalendarRace, fmtDuration: (s: number) => string): CalendarForm => ({
  name: r.name,
  date: r.date,
  distance: String(r.distanceKm),
  startTime: r.startTime ?? '',
  location: r.location ?? '',
  target: r.targetSec ? fmtDuration(r.targetSec) : '',
  registered: r.registered,
  note: r.note ?? '',
})

/** Validasi isian; tanggal lampau boleh (mencatat lomba yang sudah lewat). */
export function parseCalendarForm(
  f: CalendarForm,
  parseDuration: (s: string) => number | null,
  ids: { id: string; createdAt: number },
): { race: CalendarRace | null; errors: string[] } {
  const errors: string[] = []
  const name = f.name.trim()
  const km = Number(f.distance.replace(',', '.'))
  if (!name) errors.push('Nama lomba wajib diisi.')
  if (!DATE.test(f.date)) errors.push('Tanggal lomba wajib diisi.')
  if (!Number.isFinite(km) || km <= 0 || km > 250) errors.push('Jarak harus angka 0–250 km.')
  const time = f.startTime.trim()
  if (time && !TIME.test(time)) errors.push('Jam start format JJ:MM, mis. 05:30.')
  const t = f.target.trim()
  const targetSec = t ? parseDuration(t) : null
  if (t && !targetSec) errors.push('Target waktu format mm:ss atau j:mm:ss.')
  if (errors.length) return { race: null, errors }
  const location = f.location.trim().slice(0, 80)
  const note = f.note.trim().slice(0, 200)
  return {
    errors,
    race: {
      id: ids.id,
      name: name.slice(0, 60),
      date: f.date,
      distanceKm: Math.round(km * 100) / 100,
      ...(time ? { startTime: time } : {}),
      ...(location ? { location } : {}),
      ...(note ? { note } : {}),
      registered: f.registered,
      targetSec,
      createdAt: ids.createdAt,
    },
  }
}

/** Simpan/ubah satu lomba (id sama diganti). */
export const upsertRace = (list: readonly CalendarRace[], r: CalendarRace) => sortRaces([...list.filter((x) => x.id !== r.id), r]).slice(0, CALENDAR_MAX)
export const removeRace = (list: readonly CalendarRace[], id: string) => list.filter((x) => x.id !== id)

/** 13C: lomba Jadwal lomba sebagai PlanRace untuk halaman lomba. Tanpa target → lomba santai. */
export function calendarAsPlanRace(c: CalendarRace): PlanRace {
  return { id: c.id, name: c.name, date: c.date, distanceKm: c.distanceKm, targetSec: c.targetSec ?? null, goal: c.targetSec ? 'pb' : 'fun' }
}

export type FoundRace = { source: 'plan' | 'calendar'; race: PlanRace; startTime: string | null; location: string | null }

/** 13C: cari lomba untuk halaman lomba — program dulu, lalu Jadwal lomba. Jam start diambil dari Jadwal lomba bila ada yang sama. */
export function findRaceById(planRaces: readonly PlanRace[], calendar: readonly CalendarRace[], id: string): FoundRace | null {
  const p = planRaces.find((r) => r.id === id)
  if (p) {
    const c = calendar.find((r) => sameRace(p, r))
    return { source: 'plan', race: p, startTime: c?.startTime ?? null, location: c?.location ?? null }
  }
  const c = calendar.find((r) => r.id === id)
  return c ? { source: 'calendar', race: calendarAsPlanRace(c), startTime: c.startTime ?? null, location: c.location ?? null } : null
}

/** 13C: lomba yang selesai ≤ `days` hari lalu (program + Jadwal lomba, tanpa dobel), terbaru dulu. */
export function recentRaces(planRaces: readonly PlanRace[], calendar: readonly CalendarRace[], today: string, days = 7): { source: 'plan' | 'calendar'; race: PlanRace }[] {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - days * DAY).toISOString().slice(0, 10)
  const inWin = (d: string) => d < today && d >= from
  const out = [
    ...planRaces.filter((r) => inWin(r.date)).map((race) => ({ source: 'plan' as const, race })),
    ...calendar.filter((c) => inWin(c.date) && !planRaces.some((p) => sameRace(p, c))).map((c) => ({ source: 'calendar' as const, race: calendarAsPlanRace(c) })),
  ]
  return out.sort((a, b) => b.race.date.localeCompare(a.race.date))
}
