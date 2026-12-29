import { CalendarPlus, ChevronLeft, ChevronRight, Clock, Flag, MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { hrefFor } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { useToday } from '../../lib/today'
import { formatDuration, getActivePlan, linkedPlanRace, parseDuration, saveHold, syncPlanRace } from '../../modules/plan'
import {
  CALENDAR_MAX,
  daysUntil,
  emptyCalendarForm,
  parseCalendarForm,
  RACE_CALENDAR_KEY,
  raceReminder,
  removeRace,
  splitCalendar,
  toCalendarForm,
  upsertRace,
  validCalendar,
  type CalendarForm,
  type CalendarRace,
} from '../../modules/race'
import { getDb, getSetting, newId, setSetting, useLiveQuery } from '../../modules/storage'
import { RaceWidgetCard } from '../widget/RaceWidgetCard'

const PRESETS = [
  { v: '5', l: '5K' },
  { v: '10', l: '10K' },
  { v: '21.1', l: 'Half' },
  { v: '42.2', l: 'Full' },
]
const km = (v: number) => `${v.toLocaleString('id-ID', { maximumFractionDigits: 2 })} km`
const input = 'mt-1 w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink'
const chip = (on: boolean) => `rounded-lg border px-2.5 py-1.5 text-xs ${on ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2'}`
const nowMs = () => Date.now()

async function loadCalendar(): Promise<CalendarRace[]> {
  const v = await getSetting<unknown>(getDb(), RACE_CALENDAR_KEY, [])
  return validCalendar(v) ? v : []
}
const saveCalendar = (list: CalendarRace[]) => setSetting(getDb(), RACE_CALENDAR_KEY, list)

/** Pintasan di Latihan › Jadwal: jumlah lomba & yang terdekat. */
export function RaceCalendarShortcut({ chip = false }: { chip?: boolean }) {
  const today = useToday()
  const q = useLiveQuery(loadCalendar, [])
  if (q.status !== 'ready') return null
  const { upcoming } = splitCalendar(q.data, today)
  const next = upcoming[0]
  if (chip)
    return (
      <a href={hrefFor('training', 'plan', 'races')} className="flex min-w-0 items-center gap-2 rounded-2xl border border-line bg-surface px-2.5 py-2" data-race-calendar-shortcut={upcoming.length} data-shortcut-chip title={next ? `${upcoming.length} lomba · terdekat ${next.name} ${daysUntil(next.date, today)} hari lagi` : 'Belum ada lomba'}>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-volt">
          <Flag size={15} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium text-ink">Jadwal lomba</span>
          <span className="line-clamp-2 text-[11px] leading-tight text-ink-2">{next ? `${upcoming.length} lomba · H-${daysUntil(next.date, today)} ${next.name}` : 'Belum ada lomba'}</span>
        </span>
      </a>
    )
  return (
    <a href={hrefFor('training', 'plan', 'races')} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2.5" data-race-calendar-shortcut={upcoming.length}>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-volt">
        <Flag size={17} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-ink">Jadwal lomba</span>
        <span className="block truncate text-xs text-ink-2">
          {next ? `${upcoming.length} lomba · terdekat ${next.name} ${daysUntil(next.date, today)} hari lagi` : 'Belum ada — catat lomba yang mau diikuti'}
        </span>
      </span>
      <ChevronRight size={16} className="shrink-0 text-ink-3" aria-hidden />
    </a>
  )
}

/** Latihan › Jadwal › Jadwal lomba: daftar lomba terpisah dari program (hanya catatan & pengingat). */
export function RaceCalendarView() {
  const today = useToday()
  const q = useLiveQuery(loadCalendar, [])
  // Paket I: lomba yang juga ada di program → nama & target ikut ke program, tanggal & jarak dikunci
  const pq = useLiveQuery(() => getActivePlan(getDb()), [])
  const active = pq.status === 'ready' ? pq.data : null
  const [editing, setEditing] = useState<CalendarRace | 'new' | null>(null)
  if (q.status !== 'ready') return null
  const list = q.data
  const { upcoming, past } = splitCalendar(list, today)
  return (
    <div className="space-y-3" data-race-calendar>
      <a href={hrefFor('training', 'plan')} className="inline-flex items-center gap-1 text-xs font-medium text-volt">
        <ChevronLeft size={14} aria-hidden /> Jadwal latihan
      </a>
      <Card title="Jadwal lomba" icon={<Flag size={14} aria-hidden />}>
        <p className="text-xs text-ink-2">Catatan lomba yang mau diikuti — terpisah dari program latihan. Lomba terdekat tampil di Beranda dengan pengingat. Mau jadwal latihan menuju lomba? Tambahkan juga lewat program (Ubah / susun ulang → Tujuan: Lomba).</p>
        {upcoming.length ? (
          <ul className="mt-3 space-y-2" data-race-upcoming>
            {upcoming.map((r) => (
              <RaceRow key={r.id} r={r} today={today} onEdit={() => setEditing(r)} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-xl bg-surface-2 p-3 text-center text-sm text-ink-2" data-race-empty>
            Belum ada lomba yang dicatat.
          </p>
        )}
        {list.length < CALENDAR_MAX && (
          <button type="button" onClick={() => setEditing('new')} className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-volt py-2.5 text-sm font-semibold text-volt-ink" data-race-add>
            <Plus size={15} aria-hidden /> Tambah lomba
          </button>
        )}
      </Card>
      <RaceWidgetCard />
      {past.length > 0 && (
        <Card title={`Sudah lewat (${past.length})`} icon={<CalendarPlus size={14} aria-hidden />}>
          <ul className="space-y-2" data-race-past>
            {past.map((r) => (
              <RaceRow key={r.id} r={r} today={today} onEdit={() => setEditing(r)} />
            ))}
          </ul>
        </Card>
      )}
      {editing && <RaceSheet list={list} race={editing === 'new' ? null : editing} active={active} today={today} onClose={() => setEditing(null)} />}
    </div>
  )
}

function RaceRow({ r, today, onEdit }: { r: CalendarRace; today: string; onEdit: () => void }) {
  const d = daysUntil(r.date, today)
  // status daftar sudah tampil sebagai badge — pengingat di sini hanya soal hari
  const reminder = d >= 0 ? raceReminder(d, null) : null
  return (
    <li className={cn('rounded-xl p-3', d >= 0 && d <= 7 ? 'border border-volt/50 bg-volt/5' : 'bg-surface-2')} data-race-row={r.id}>
      <div className="flex items-start gap-3">
        <div className="w-12 shrink-0 text-center">
          <p className="text-lg font-semibold leading-tight tabular-nums text-ink">{d >= 0 ? d : '✓'}</p>
          <p className="text-[10px] uppercase text-ink-3">{d === 0 ? 'hari ini' : d > 0 ? 'hari lagi' : 'selesai'}</p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-ink">{r.name}</p>
          <p className="text-xs text-ink-2">
            {formatDate(r.date)} · {km(r.distanceKm)}
            {r.targetSec ? ` · target ${formatDuration(r.targetSec)}` : ''}
          </p>
          {(r.startTime || r.location) && (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-2">
              {r.startTime && (
                <span className="inline-flex items-center gap-1">
                  <Clock size={11} aria-hidden /> start {r.startTime}
                </span>
              )}
              {r.location && (
                <span className="inline-flex min-w-0 items-center gap-1">
                  <MapPin size={11} aria-hidden /> <span className="truncate">{r.location}</span>
                </span>
              )}
            </p>
          )}
          {d >= 0 && (
            <span className={cn('mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium', r.registered ? 'bg-ok/15 text-ok' : 'bg-warn/15 text-warn')} data-race-registered={r.registered}>
              {r.registered ? 'Sudah daftar' : 'Belum daftar'}
            </span>
          )}
          {reminder && (
            <p className="mt-1 text-xs font-medium text-volt" data-race-reminder>
              {reminder}
            </p>
          )}
          {r.note && <p className="mt-1 text-xs text-ink-3">{r.note}</p>}
        </div>
        <button type="button" onClick={onEdit} aria-label={`Ubah ${r.name}`} className="grid size-8 shrink-0 place-items-center rounded-lg border border-line text-ink-2" data-race-edit>
          <Pencil size={13} aria-hidden />
        </button>
      </div>
    </li>
  )
}

function RaceSheet({ list, race, active, today, onClose }: { list: CalendarRace[]; race: CalendarRace | null; active: Awaited<ReturnType<typeof getActivePlan>>; today: string; onClose: () => void }) {
  const linked = race ? linkedPlanRace(active?.plan, race) : null
  const [f, setF] = useState<CalendarForm>(() => (race ? toCalendarForm(race, formatDuration) : emptyCalendarForm()))
  const [tried, setTried] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const set = (p: Partial<CalendarForm>) => setF((x) => ({ ...x, ...p }))
  const save = async () => {
    setTried(true)
    const { race: r } = parseCalendarForm(f, parseDuration, { id: race?.id ?? newId(), createdAt: race?.createdAt ?? nowMs() })
    if (!r) return
    await saveCalendar(upsertRace(list, r))
    if (race && active) {
      const sync = syncPlanRace(active.plan, active.workouts, race, r, today)
      if (sync) await saveHold(getDb(), sync.plan, sync.changed)
    }
    onClose()
  }
  const del = async () => {
    if (!race) return
    await saveCalendar(removeRace(list, race.id))
    onClose()
  }
  const errors = tried ? parseCalendarForm(f, parseDuration, { id: 'x', createdAt: 0 }).errors : []
  return (
    <BottomSheet open title={race ? 'Ubah lomba' : 'Tambah lomba'} onClose={onClose}>
      <div className="space-y-3" data-race-sheet>
        {linked && (
          <p className="rounded-lg bg-surface-2 p-2.5 text-xs text-ink-2" data-race-linked>
            Lomba ini juga ada di <b className="text-ink">program latihan</b>. Nama & target yang diubah di sini ikut ke program (pace lomba di jadwal disesuaikan). Tanggal & jarak dikunci — ubah lewat Jadwal latihan supaya siklus latihannya ikut disusun ulang.
          </p>
        )}
        <label className="block text-xs text-ink-2">
          Nama lomba
          <input className={input} value={f.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} placeholder="mis. Jakarta Marathon" data-race-name />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-ink-2">
            Tanggal
            <input type="date" className={cn(input, linked && 'opacity-60')} value={f.date} disabled={!!linked} onChange={(e) => set({ date: e.target.value })} data-race-date />
          </label>
          <label className="text-xs text-ink-2">
            Jam start (opsional)
            <input type="time" className={input} value={f.startTime} onChange={(e) => set({ startTime: e.target.value })} data-race-time />
          </label>
        </div>
        <div>
          <label className="block text-xs text-ink-2">
            Jarak (km)
            <input inputMode="decimal" className={cn(input, linked && 'opacity-60')} value={f.distance} disabled={!!linked} onChange={(e) => set({ distance: e.target.value })} data-race-distance />
          </label>
          <div className={cn('mt-1.5 flex flex-wrap gap-1.5', linked && 'hidden')}>
            {PRESETS.map((p) => (
              <button key={p.v} type="button" className={chip(f.distance === p.v)} onClick={() => set({ distance: p.v })}>
                {p.l}
              </button>
            ))}
          </div>
        </div>
        <label className="block text-xs text-ink-2">
          Lokasi (opsional)
          <input className={input} value={f.location} maxLength={80} onChange={(e) => set({ location: e.target.value })} placeholder="mis. GBK Senayan" data-race-location />
        </label>
        <label className="block text-xs text-ink-2">
          Target waktu (opsional, mm:ss atau j:mm:ss)
          <input className={input} value={f.target} onChange={(e) => set({ target: e.target.value })} placeholder="mis. 55:00" data-race-target />
        </label>
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Status pendaftaran">
          {[false, true].map((v) => (
            <button key={String(v)} type="button" role="radio" aria-checked={f.registered === v} className={chip(f.registered === v)} onClick={() => set({ registered: v })} data-race-reg={v}>
              {v ? 'Sudah daftar' : 'Belum daftar'}
            </button>
          ))}
        </div>
        <label className="block text-xs text-ink-2">
          Catatan (opsional)
          <input className={input} value={f.note} maxLength={200} onChange={(e) => set({ note: e.target.value })} placeholder="mis. ambil race pack Jumat" data-race-note />
        </label>
        {errors.length > 0 && (
          <ul className="space-y-0.5 rounded-lg bg-warn/10 p-2 text-xs text-ink" role="alert" data-race-errors>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        <button type="button" onClick={() => void save()} className="w-full rounded-lg bg-volt py-2.5 text-sm font-semibold text-volt-ink" data-race-save>
          Simpan
        </button>
        {race &&
          (confirmDel ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirmDel(false)} className="flex-1 rounded-lg border border-line py-2 text-xs text-ink-2">
                Batal
              </button>
              <button type="button" onClick={() => void del()} className="flex-1 rounded-lg bg-bad/15 py-2 text-xs font-medium text-bad" data-race-delete-confirm>
                Ya, hapus
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDel(true)} className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-line py-2 text-xs text-ink-2" data-race-delete>
              <Trash2 size={13} aria-hidden /> Hapus lomba
            </button>
          ))}
      </div>
    </BottomSheet>
  )
}
