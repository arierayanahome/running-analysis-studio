/**
 * 0.11.41: kirim sesi latihan satu minggu ke kalender HP lewat file .ics (diunduh, lalu dibuka di Google Calendar).
 * Satu arah: kalender tidak bisa dibaca balik. Yang dikirim dicatat di perangkat supaya perubahan jadwal bisa diberitahukan.
 */
import { wallToMs } from '../../lib/tz'
import { badmintonDates, NO_BADMINTON, type BadmintonPlan } from '../cross/badmintonPlan'
import { addDays } from '../../lib/dates'
import type { PlanWorkout } from '../storage/types'
import { templateById, templateSummary, withPlanSets } from '../strength'
import { formatPaceRange } from './defaults'
import { effectiveWorkout, isRestLike } from './effective'

export const CALENDAR_SEND_KEY = 'calendarSend'
export const REMINDERS = ['eve', 'hour', 'none'] as const
export type Reminder = (typeof REMINDERS)[number]
/** Jam pengingat "malam sebelumnya" */
export const EVE_HOUR = 20

export interface CalendarPrefs {
  /** "05:30" */
  run: string
  strength: string
  /** 0.11.55 */
  badminton: string
  remind: Reminder
}
export interface SentItem {
  week: string
  date: string
  label: string
  /** sidik isi acara; berbeda = kalender sudah tidak sama dengan jadwal */
  sig: string
}
export interface CalendarState {
  prefs: CalendarPrefs
  sent: Record<string, SentItem>
}
export const DEFAULT_PREFS: CalendarPrefs = { run: '05:30', strength: '19:00', badminton: '19:00', remind: 'eve' }

const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
/** Data setelan yang rusak/kosong → bawaan, tidak pernah melempar error. */
export function readCalendarState(v: unknown): CalendarState {
  const o = (typeof v === 'object' && v !== null ? v : {}) as { prefs?: Partial<CalendarPrefs>; sent?: Record<string, SentItem> }
  const p = o.prefs ?? {}
  const sent = Object.entries(o.sent ?? {}).filter(([, s]) => s && [s.week, s.date, s.label, s.sig].every((x) => typeof x === 'string'))
  return {
    prefs: {
      run: isTime(p.run) ? p.run : DEFAULT_PREFS.run,
      strength: isTime(p.strength) ? p.strength : DEFAULT_PREFS.strength,
      badminton: isTime(p.badminton) ? p.badminton : DEFAULT_PREFS.badminton,
      remind: REMINDERS.includes(p.remind as Reminder) ? (p.remind as Reminder) : DEFAULT_PREFS.remind,
    },
    sent: Object.fromEntries(sent),
  }
}

export interface CalendarEvent {
  id: string
  week: string
  date: string
  time: string
  /** "Easy run 5 km" */
  label: string
  /** "Target 6:45–7:15 /km" */
  detail: string
  notes: string
  start: number
  end: number
  /** menit sebelum mulai; null = tanpa pengingat */
  remindMin: number | null
  sig: string
}

const kmText = (v: number) => `${v.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km`

function hash(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0
  return h.toString(36)
}

/** 0.11.55: badminton bukan sesi program → tanggalnya jadi pengenal. `done` memuat pengenal ini bila sudah dicatat. */
export const badmintonId = (date: string) => `badminton-${date}`
export const BADMINTON_MIN = 90
/** Tanggal rencana badminton di satu minggu (Senin `weekId`). */
export const badmintonWeek = (p: BadmintonPlan, weekId: string) => badmintonDates(p, weekId, addDays(weekId, 6))
const remindBefore = (r: Reminder, time: string) => (r === 'none' ? null : r === 'hour' ? 60 : 24 * 60 - EVE_HOUR * 60 + Number(time.slice(0, 2)) * 60 + Number(time.slice(3)))

function badmintonEvent(weekId: string, date: string, prefs: CalendarPrefs): CalendarEvent {
  const start = wallToMs(date, prefs.badminton)
  const end = start + BADMINTON_MIN * 60_000
  const remindMin = remindBefore(prefs.remind, prefs.badminton)
  const detail = `±${BADMINTON_MIN} menit`
  return { id: badmintonId(date), week: weekId, date, time: prefs.badminton, label: 'Badminton', detail, notes: detail, start, end, remindMin, sig: hash(['Badminton', detail, start, end, remindMin].join('|')) }
}

/** Sesi minggu ini yang masih bisa dikirim: direncanakan, belum selesai, bukan istirahat, dan jam mulainya belum lewat. */
export function calendarEvents(week: readonly PlanWorkout[], done: ReadonlySet<string>, prefs: CalendarPrefs, now: number, badminton: { weekId: string; plan: BadmintonPlan } | null = null): CalendarEvent[] {
  const games = badminton ? badmintonWeek(badminton.plan, badminton.weekId).filter((d) => !done.has(badmintonId(d))).map((d) => badmintonEvent(badminton.weekId, d, prefs)) : []
  return week
    .filter((w) => w.status === 'planned' && !done.has(w.id) && !isRestLike(w))
    .map((raw): CalendarEvent => {
      const w = effectiveWorkout(raw, week)
      const strength = w.kind === 'strength'
      const base = strength && w.strengthTemplateId ? templateById(w.strengthTemplateId) : undefined
      const sum = base ? templateSummary(withPlanSets(base, w.description)) : null
      const label = strength ? `Strength: ${base?.name ?? 'latihan kekuatan'}` : `${w.title}${w.distanceKm !== null ? ` ${kmText(w.distanceKm)}` : w.durationMin ? ` ${w.durationMin} menit` : ''}`
      const detail = sum ? `±${sum.minutes} menit · ${sum.exercises} gerakan` : w.hrBpm ? `Target HR ${w.hrBpm[0]}–${w.hrBpm[1]} bpm` : w.paceSec ? `Target ${formatPaceRange(w.paceSec)}` : w.effort
      const pace = w.paceSec ? (w.paceSec[0] + w.paceSec[1]) / 2 : 420
      const min = sum?.minutes ?? w.durationMin ?? (w.distanceKm ? (w.distanceKm * pace) / 60 : 45)
      const time = strength ? prefs.strength : prefs.run
      const start = wallToMs(w.date, time)
      const remindMin = remindBefore(prefs.remind, time)
      const notes = [detail, w.kind === 'race' ? 'Jam start ikuti panitia lomba.' : '', raw.adjustment?.decision === 'applied' ? '' : w.description].filter(Boolean).join('\n')
      const end = start + Math.max(10, Math.ceil(min / 5) * 5) * 60_000
      return { id: w.id, week: w.week, date: w.date, time, label, detail, notes, start, end, remindMin, sig: hash([label, notes, start, end, remindMin].join('|')) }
    })
    .concat(games)
    .filter((e) => e.start > now)
    .sort((a, b) => a.start - b.start)
}

export interface CalendarChange {
  id: string
  kind: 'moved' | 'changed' | 'gone'
  /** acara lama di kalender, yang perlu dihapus */
  old: SentItem
  now: CalendarEvent | null
}

/** Beda jadwal dengan yang sudah dikirim (minggu ini, mulai hari ini). Sesi yang sudah selesai bukan perubahan. */
export function calendarChanges(weekId: string, week: readonly PlanWorkout[], events: readonly CalendarEvent[], sent: CalendarState['sent'], today: string, plan: BadmintonPlan = NO_BADMINTON): CalendarChange[] {
  const games = new Set(badmintonWeek(plan, weekId).map(badmintonId))
  const out: CalendarChange[] = []
  for (const [id, old] of Object.entries(sent)) {
    if (old.week !== weekId || old.date < today) continue
    const ev = events.find((e) => e.id === id)
    if (ev) {
      if (ev.sig !== old.sig) out.push({ id, kind: ev.date !== old.date ? 'moved' : 'changed', old, now: ev })
      continue
    }
    if (games.has(id)) continue // sudah dimainkan atau jamnya lewat
    const w = week.find((x) => x.id === id)
    if (!w || w.status === 'skipped' || isRestLike(w)) out.push({ id, kind: 'gone', old, now: null })
  }
  return out.sort((a, b) => a.old.date.localeCompare(b.old.date))
}

export interface CalendarPending {
  week: string
  /** sesi yang sudah terkirim tetapi sekarang berbeda */
  changes: CalendarChange[]
  /** sesi tambahan pelari yang belum terkirim, di minggu yang sudah pernah dikirim */
  added: CalendarEvent[]
}

/** 0.11.52: semua minggu (mulai minggu ini) yang kalendernya tidak sama lagi dengan jadwal. */
export function calendarPending(workouts: readonly PlanWorkout[], done: ReadonlySet<string>, state: CalendarState, today: string, now: number, plan: BadmintonPlan = NO_BADMINTON): CalendarPending[] {
  const weeks = [...new Set(Object.values(state.sent).filter((s) => s.date >= today).map((s) => s.week))].sort()
  return weeks
    .map((week) => {
      const ws = workouts.filter((w) => w.week === week)
      const events = calendarEvents(ws, done, state.prefs, now, { weekId: week, plan })
      return { week, changes: calendarChanges(week, ws, events, state.sent, today, plan), added: events.filter((e) => !state.sent[e.id] && ws.some((w) => w.id === e.id && w.added)) }
    })
    .filter((x) => x.changes.length || x.added.length)
}

/** Catatan setelah mengirim: yang dikirim diperbarui, yang hilang dari jadwal dibuang, yang lewat > 14 hari dirapikan. */
export function afterSend(state: CalendarState, prefs: CalendarPrefs, events: readonly CalendarEvent[], gone: readonly string[], today: string): CalendarState {
  const min = Date.parse(`${today}T00:00:00Z`) - 14 * 86_400_000
  const keep = Object.entries(state.sent).filter(([id, s]) => !gone.includes(id) && Date.parse(`${s.date}T00:00:00Z`) >= min)
  return { prefs, sent: { ...Object.fromEntries(keep), ...Object.fromEntries(events.map((e) => [e.id, { week: e.week, date: e.date, label: e.label, sig: e.sig }])) } }
}

// ---------- file .ics ----------

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '')
/** Baris dilipat maks. 75 byte (RFC 5545) tanpa memotong huruf. */
function fold(line: string): string {
  const enc = new TextEncoder()
  let out = ''
  let n = 0
  for (const ch of line) {
    const b = enc.encode(ch).length
    if (n + b > 74) {
      out += '\r\n '
      n = 1
    }
    out += ch
    n += b
  }
  return out
}

/** UID memuat sidik isi: sesi yang berubah selalu masuk sebagai acara baru, tidak diabaikan kalender. */
export function buildIcs(events: readonly CalendarEvent[], now: number): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//RT40 Studio//Jadwal latihan//ID', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH']
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.id}-${e.sig}@rt40-studio`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(e.start)}`, `DTEND:${stamp(e.end)}`, `SUMMARY:${esc(e.label)}`, `DESCRIPTION:${esc(e.notes)}`)
    if (e.remindMin !== null) {
      const h = Math.floor(e.remindMin / 60)
      const m = e.remindMin % 60
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.label)}`, `TRIGGER:-PT${h ? `${h}H` : ''}${m ? `${m}M` : ''}`, 'END:VALARM')
    }
    lines.push('END:VEVENT')
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n'
}
