/**
 * 0.11.54: rencana badminton — hari rutin tiap minggu dan/atau tanggal tertentu, disimpan sebagai setelan.
 * Tampil di kalender Beranda & Jadwal, bisa dikirim ke kalender HP, dan dibaca Tanya AI; tidak mengubah km, beban lari, atau sesi program.
 */
import { addDays, weekdayOf } from '../../lib/dates'
import { getSetting, setSetting } from '../storage/settingsRepo'
import type { StudioDB } from '../storage/db'

export const BADMINTON_PLAN_KEY = 'badmintonPlan'
export interface BadmintonPlan {
  /** hari rutin, 0 = Senin … 6 = Minggu */
  days: number[]
  /** tanggal tambahan di luar hari rutin */
  add: string[]
  /** tanggal hari rutin yang dilewati */
  skip: string[]
}
export const NO_BADMINTON: BadmintonPlan = { days: [], add: [], skip: [] }

const DATE = /^\d{4}-\d{2}-\d{2}$/
const MAX = 400
const dates = (v: unknown): v is string[] => Array.isArray(v) && v.length <= MAX && v.every((x) => typeof x === 'string' && DATE.test(x))
export function validBadmintonPlan(v: unknown): v is BadmintonPlan {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const p = v as Record<string, unknown>
  return Array.isArray(p.days) && p.days.length <= 7 && p.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) && dates(p.add) && dates(p.skip)
}

/** 'weekly' = hari rutin, 'once' = tanggal ini saja, null = tidak direncanakan */
export function badmintonOn(p: BadmintonPlan, date: string): 'weekly' | 'once' | null {
  if (p.add.includes(date)) return 'once'
  return p.days.includes(weekdayOf(date)) && !p.skip.includes(date) ? 'weekly' : null
}

/** 0.11.55: semua tanggal badminton dari `from` s.d. `to` */
export function badmintonDates(p: BadmintonPlan, from: string, to: string): string[] {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) if (badmintonOn(p, d)) out.push(d)
  return out
}

export type BadmintonChange = 'once' | 'weekly' | 'skip' | 'stop'
/** once = tanggal ini saja · weekly = tiap minggu di hari ini · skip = batal di tanggal ini · stop = hentikan hari rutin */
export function changeBadminton(p: BadmintonPlan, date: string, c: BadmintonChange, today: string): BadmintonPlan {
  const wd = weekdayOf(date)
  // tanggal yang sudah lewat tidak dipakai lagi
  const add = p.add.filter((d) => d !== date && d >= today)
  const skip = p.skip.filter((d) => d !== date && d >= today)
  const routine = p.days.includes(wd)
  if (c === 'weekly') return { days: [...new Set([...p.days, wd])].sort(), add: add.filter((d) => weekdayOf(d) !== wd), skip }
  if (c === 'stop') return { days: p.days.filter((d) => d !== wd), add, skip: skip.filter((d) => weekdayOf(d) !== wd) }
  if (c === 'once') return { days: p.days, add: routine ? add : [...add, date].sort(), skip }
  return { days: p.days, add, skip: routine ? [...skip, date].sort() : skip }
}

export async function readBadmintonPlan(db: StudioDB): Promise<BadmintonPlan> {
  const v = await getSetting<unknown>(db, BADMINTON_PLAN_KEY, null)
  return validBadmintonPlan(v) ? v : NO_BADMINTON
}
export const saveBadmintonChange = (db: StudioDB, date: string, c: BadmintonChange, today: string): Promise<void> =>
  db.transaction('rw', db.settings, async () => setSetting(db, BADMINTON_PLAN_KEY, changeBadminton(await readBadmintonPlan(db), date, c, today)))
