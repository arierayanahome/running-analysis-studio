/** 0.11.41: "Kirim minggu ini ke kalender" di bawah daftar hari + lembar pilih jam, pengingat & sesi. */
import { CalendarCheck, CalendarPlus, Check, ChevronRight } from 'lucide-react'
import { useCallback, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { dayOfWeek } from '../../modules/plan'
import { listCross, readBadmintonPlan, type BadmintonPlan } from '../../modules/cross'
import { afterSend, badmintonId, badmintonWeek, buildIcs, CALENDAR_SEND_KEY, calendarChanges, calendarEvents, calendarPending, readCalendarState, type CalendarChange, type CalendarEvent, type CalendarPrefs, type CalendarState, type Reminder } from '../../modules/plan/calendarSend'
import { getDb, getSetting, setSetting, useLiveQuery } from '../../modules/storage'
import type { PlanWorkout } from '../../modules/storage/types'

const DOW = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
const day = (iso: string) => `${DOW[dayOfWeek(iso)]} ${Number(iso.slice(8))}`
const jam = (t: string) => t.replace(':', '.')
const nowMs = () => Date.now()

/** Catatan kiriman + rencana badminton (0.11.55) + badminton yang sudah dicatat. */
async function load() {
  const db = getDb()
  const [raw, plan, cross] = await Promise.all([getSetting<unknown>(db, CALENDAR_SEND_KEY, null), readBadmintonPlan(db), listCross(db)])
  return { state: readCalendarState(raw), plan, played: cross.map((c) => badmintonId(c.date)) }
}

const describe = (c: CalendarChange) =>
  c.kind === 'moved' ? `${c.old.label} pindah ${DOW[dayOfWeek(c.old.date)]} → ${DOW[dayOfWeek(c.now!.date)]}` : c.kind === 'gone' ? `${c.old.label} (${DOW[dayOfWeek(c.old.date)]}) tidak jadi` : `${c.old.label} (${DOW[dayOfWeek(c.old.date)]}) berubah`

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export function CalendarSend({ weekId, week, done: doneIds, today, current }: { weekId: string; week: readonly PlanWorkout[]; done: ReadonlySet<string>; today: string; current: boolean }) {
  const q = useLiveQuery(load, [])
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  if (q.status !== 'ready') return null
  const { state, plan, played } = q.data
  const done = new Set([...doneIds, ...played])
  const events = calendarEvents(week, done, state.prefs, nowMs(), { weekId, plan })
  const changes = calendarChanges(weekId, week, events, state.sent, today, plan)
  const sent = events.filter((e) => state.sent[e.id]).length
  if (!events.length && !changes.length && !open) return null
  const name = current ? 'minggu ini' : `minggu ${formatDate(weekId).replace(/ \d{4}$/, '')}`
  const kind = changes.length ? 'changed' : sent === 0 ? 'new' : sent < events.length ? 'partial' : 'sent'
  const title = { changed: `${changes.length} sesi berubah sejak dikirim`, new: `Kirim ${name} ke kalender`, partial: `${events.length - sent} sesi belum dikirim ke kalender`, sent: 'Sudah dikirim ke kalender' }[kind]
  const sub = {
    changed: `${changes[0] ? describe(changes[0]) : ''}${changes.length > 1 ? `, +${changes.length - 1} lagi` : ''}. Ketuk untuk memperbarui kalender.`,
    new: `${events.length} sesi · HP yang mengingatkan`,
    partial: `${sent} sesi sudah dikirim`,
    sent: `${sent} sesi · ketuk untuk kirim ulang`,
  }[kind]
  const Icon = kind === 'sent' ? CalendarCheck : CalendarPlus
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn('mt-2.5 flex w-full items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left', kind === 'changed' ? 'border-warn/60 bg-warn/10' : kind === 'sent' ? 'border-line' : 'border-volt/50')}
        data-calendar-send={kind}
      >
        <Icon size={17} className={cn('shrink-0', kind === 'changed' ? 'text-warn' : kind === 'sent' ? 'text-ok' : 'text-volt')} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">{title}</span>
          <span className="block text-xs text-ink-2">{sub}</span>
        </span>
        <ChevronRight size={16} className="shrink-0 text-ink-3" aria-hidden />
      </button>
      <BottomSheet open={open} title={`Kirim ${name} ke kalender`} onClose={close}>
        {open && <SendForm state={state} plan={plan} weekId={weekId} week={week} done={done} today={today} onClose={close} />}
      </BottomSheet>
    </>
  )
}

/**
 * 0.11.52: pengingat bahwa kalender HP masih memuat sesi lama. Muncul di atas Jadwal (semua minggu) dan di kartu usulan
 * Tanya AI setelah Terapkan (`ids` = hanya sesi di kartu itu). Ketuk → lembar kirim untuk minggu itu.
 */
export function CalendarNotice({ workouts, done: doneIds, today, ids }: { workouts: readonly PlanWorkout[]; done: ReadonlySet<string>; today: string; ids?: readonly string[] }) {
  const q = useLiveQuery(load, [])
  const [open, setOpen] = useState<string | null>(null)
  const close = useCallback(() => setOpen(null), [])
  if (q.status !== 'ready') return null
  const { state, plan, played } = q.data
  const done = new Set([...doneIds, ...played])
  const mine = (id: string) => !ids || ids.includes(id)
  // sesi tambahan yang belum terkirim hanya disebut di kartu usulan; di Jadwal sudah ada "belum dikirim" per minggu
  const rows = calendarPending(workouts, done, state, today, nowMs(), plan)
    .map((x) => ({ week: x.week, text: [...x.changes.filter((c) => mine(c.id)).map(describe), ...(ids ? x.added.filter((e) => mine(e.id)).map((e) => `${e.label} (${DOW[dayOfWeek(e.date)]}) belum ada di kalender`) : [])] }))
    .filter((x) => x.text.length)
  return (
    <>
      {rows.map((x) => (
        <button key={x.week} type="button" onClick={() => setOpen(x.week)} className="mt-2.5 flex w-full items-center gap-2.5 rounded-2xl border border-warn/60 bg-warn/10 px-3 py-2.5 text-left first:mt-0" data-calendar-notice={x.week}>
          <CalendarPlus size={17} className="shrink-0 text-warn" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-ink">Kalender HP belum ikut berubah</span>
            <span className="block text-xs text-ink-2">
              {x.text[0]}
              {x.text.length > 1 ? `, +${x.text.length - 1} lagi` : ''}. Ketuk untuk kirim ulang.
            </span>
          </span>
          <ChevronRight size={16} className="shrink-0 text-ink-3" aria-hidden />
        </button>
      ))}
      <BottomSheet open={open !== null} title="Perbarui kalender" onClose={close}>
        {open !== null && <SendForm state={state} plan={plan} weekId={open} week={workouts.filter((w) => w.week === open)} done={done} today={today} onClose={close} />}
      </BottomSheet>
    </>
  )
}

function SendForm({ state, plan, weekId, week, done, today, onClose }: { state: CalendarState; plan: BadmintonPlan; weekId: string; week: readonly PlanWorkout[]; done: ReadonlySet<string>; today: string; onClose: () => void }) {
  const [prefs, setPrefs] = useState<CalendarPrefs>(state.prefs)
  /** pilihan manual; selain itu: yang belum dikirim atau sudah berubah */
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [finished, setFinished] = useState<{ count: number; old: string[] } | null>(null)
  const events = calendarEvents(week, done, prefs, nowMs(), { weekId, plan })
  const changes = calendarChanges(weekId, week, events, state.sent, today, plan)
  // semua sudah sama → kirim ulang semuanya; bila ada yang batal, yang sudah terkirim jangan ikut (bisa dobel)
  const allSame = changes.length === 0 && events.every((e) => state.sent[e.id]?.sig === e.sig)
  const isOn = (e: CalendarEvent) => picked[e.id] ?? (allSame || state.sent[e.id]?.sig !== e.sig)
  const chosen = events.filter(isOn)
  const gone = changes.filter((c) => c.kind === 'gone')
  // acara lama yang tertinggal di kalender setelah pengiriman ini
  const stale = changes.filter((c) => c.kind === 'gone' || chosen.some((e) => e.id === c.id))
  const oldText = (c: CalendarChange) => `${c.old.label} · ${day(c.old.date)}`

  const send = async () => {
    const old = stale.map(oldText)
    if (chosen.length) download(buildIcs(chosen, nowMs()), `rt40-latihan-${weekId}.ics`)
    await setSetting(getDb(), CALENDAR_SEND_KEY, afterSend(state, prefs, chosen, gone.map((c) => c.id), today))
    if (chosen.length) setFinished({ count: chosen.length, old })
    else onClose()
  }

  if (finished)
    return (
      <div className="space-y-3 text-sm text-ink-2" data-calendar-done={finished.count}>
        <p className="font-semibold text-ink">File berisi {finished.count} sesi sudah diunduh. Tinggal dibuka:</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Ketuk notifikasi unduhan, atau buka folder Download.</li>
          <li>
            Pilih <b className="text-ink">Google Calendar</b>, lalu simpan.
          </li>
        </ol>
        {finished.old.length > 0 && <OldList items={finished.old} />}
        <button type="button" onClick={onClose} className="h-11 w-full rounded-xl bg-volt text-sm font-semibold text-volt-ink">
          Selesai
        </button>
      </div>
    )

  return (
    <div data-calendar-form>
      <TimeRow label="Jam lari" value={prefs.run} presets={['05:00', '05:30', '06:00']} onChange={(run) => setPrefs({ ...prefs, run })} id="run" />
      <TimeRow label="Jam strength" value={prefs.strength} presets={['05:30', '19:00']} onChange={(strength) => setPrefs({ ...prefs, strength })} id="strength" />
      {badmintonWeek(plan, weekId).some((d) => d >= today && !done.has(badmintonId(d))) && <TimeRow label="Jam badminton" value={prefs.badminton} presets={['19:00', '20:00']} onChange={(badminton) => setPrefs({ ...prefs, badminton })} id="badminton" />}
      <fieldset className="mt-3">
        <legend className="mb-1.5 text-xs text-ink-2">Ingatkan</legend>
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              ['eve', 'Malam sebelumnya'],
              ['hour', '1 jam sebelum'],
              ['none', 'Tidak usah'],
            ] as [Reminder, string][]
          ).map(([id, label]) => (
            <Chip key={id} on={prefs.remind === id} onClick={() => setPrefs({ ...prefs, remind: id })} data={`remind-${id}`}>
              {label}
            </Chip>
          ))}
        </div>
      </fieldset>
      <p className="mb-0.5 mt-3 text-xs text-ink-2">Sesi yang dikirim</p>
      <ul className="divide-y divide-line">
        {events.map((e) => {
          const on = isOn(e)
          const old = state.sent[e.id]
          return (
            <li key={e.id}>
              <button type="button" role="checkbox" aria-checked={on} onClick={() => setPicked({ ...picked, [e.id]: !on })} className="flex min-h-12 w-full items-center gap-2.5 py-2 text-left" data-calendar-item={e.id}>
                <span className={cn('grid size-5 shrink-0 place-items-center rounded-md border', on ? 'border-volt bg-volt text-volt-ink' : 'border-line-strong')}>{on && <Check size={13} strokeWidth={3} aria-hidden />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-ink">
                    {day(e.date)} · {e.label}
                  </span>
                  <span className="block text-xs text-ink-3">
                    {e.detail}
                    {old && (old.sig === e.sig ? ' · sudah dikirim' : ' · berubah')}
                  </span>
                </span>
                <span className="shrink-0 text-sm tabular-nums text-ink-2">{jam(e.time)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {stale.length > 0 && <OldList items={stale.map(oldText)} />}
      <button type="button" disabled={!chosen.length && !gone.length} onClick={() => void send()} className="mt-3 h-11 w-full rounded-xl bg-volt text-sm font-semibold text-volt-ink disabled:opacity-50" data-calendar-submit>
        {chosen.length ? `Kirim ${chosen.length} sesi ke kalender` : gone.length ? 'Sudah saya hapus di kalender' : 'Pilih sesi dulu'}
      </button>
      <p className="mt-2 text-center text-[11px] text-ink-3">Malam sebelumnya = jam 20.00. Hari istirahat tidak dikirim. Pilihan jam diingat.</p>
    </div>
  )
}

function OldList({ items }: { items: string[] }) {
  return (
    <div className="mt-3 rounded-xl border border-warn/40 bg-warn/10 p-2.5 text-xs text-ink-2" data-calendar-old>
      <p className="font-semibold text-ink">Hapus yang lama di kalender:</p>
      <ul className="mt-0.5 list-disc pl-4">
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  )
}

function Chip({ on, onClick, data, children }: { on: boolean; onClick: () => void; data: string; children: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn('min-h-10 rounded-lg border px-1 py-1.5 text-xs', on ? 'border-volt bg-volt/15 font-semibold text-ink' : 'border-line text-ink-2')} data-calendar-chip={data}>
      {children}
    </button>
  )
}

function TimeRow({ label, value, presets, onChange, id }: { label: string; value: string; presets: string[]; onChange: (v: string) => void; id: string }) {
  const [custom, setCustom] = useState(!presets.includes(value))
  return (
    <fieldset className="mt-3 first:mt-0">
      <legend className="mb-1.5 text-xs text-ink-2">{label}</legend>
      <div className={cn('grid gap-1.5', presets.length === 3 ? 'grid-cols-4' : 'grid-cols-3')}>
        {presets.map((t) => (
          <Chip
            key={t}
            on={!custom && value === t}
            onClick={() => {
              setCustom(false)
              onChange(t)
            }}
            data={`${id}-${t}`}
          >
            {jam(t)}
          </Chip>
        ))}
        <Chip on={custom} onClick={() => setCustom(true)} data={`${id}-custom`}>
          Lainnya
        </Chip>
      </div>
      {custom && (
        <input type="time" aria-label={label} value={value} onChange={(e) => e.target.value && onChange(e.target.value.slice(0, 5))} className="mt-1.5 h-10 w-full rounded-lg border border-line bg-surface-2 px-3 text-sm text-ink" data-calendar-time={id} />
      )}
    </fieldset>
  )
}
