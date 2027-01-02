import { BedDouble, ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { hrefFor } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { formatDate } from '../../lib/format'
import { badmintonOn, crossForm, deleteCross, logLine, NO_BADMINTON, saveBadmintonChange, strengthForm, type BadmintonChange, type BadmintonPlan } from '../../modules/cross'
import { formatPace } from '../../modules/journal'
import { formatDuration } from '../../modules/plan'
import { getDb } from '../../modules/storage'
import { useLiveQuery } from '../../modules/storage/useLiveQuery'
import { analyzeStream } from '../../modules/streams'
import type { Activity, CrossSession, PlanWorkout, RunType, StrengthSession } from '../../modules/storage/types'
import { dataStatus, dataStatusText, deleteActivity, overlappingIds, runDisplayName, runWindow, setRunType, type StreamChannels } from '../../modules/activities'
import { appTime } from '../../lib/tz'
import { effectiveStatus, matchWorkouts } from '../../modules/plan/track'
import type { TypeSource } from '../../modules/streams'
import { DOT_COLOR, MARK_LABEL } from './HomeTop'
import { SessionLogForm, SessionLogSheet, type LogTarget } from './SessionLog'
import { monthCalendar, type DayIntensity, type IntensityReason } from '../../modules/calendar'
import { templateById } from '../../modules/strength'
import { RUN_TYPE_LABEL, RUN_TYPES } from '../../modules/streams/classify'
import { MergeOffer } from '../activities/MergeRuns'
import { addDays as shiftDay } from '../../lib/dates'

const CONF_LABEL = { high: 'keyakinan tinggi', medium: 'keyakinan sedang' } as const
function reasonText(r: IntensityReason, many: boolean, names: ReadonlyMap<string, string>): string {
  const who = many && 'activityId' in r ? `${names.get(r.activityId) ?? 'Lari'}: ` : ''
  switch (r.kind) {
    case 'type':
      return `${who}${RUN_TYPE_LABEL[r.type]} (${r.source === 'confirmed' ? 'dikonfirmasi' : 'saran app dari rekaman'})`
    case 'hr':
      return `${who}${r.min} menit di Z4–Z5 (rekaman HR)`
    case 'avgHr':
      return `${who}HR rata-rata ${r.avgHr} bpm = Z${r.zone}`
    case 'load':
      return `Beban ${r.load} = ${r.ratio.toLocaleString('id-ID')}× rata-rata hari lari 28 hari sebelumnya (${r.avg})`
  }
}

const n1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })

export interface DayData {
  activities: readonly Activity[]
  cross: readonly CrossSession[]
  strength: readonly StrengthSession[]
  workouts: readonly PlanWorkout[]
  /** 0.11.54: dipakai untuk status hari (sama dengan kalender) */
  matches?: ReadonlyMap<string, unknown>
  badmintonPlan?: BadmintonPlan
  planStart?: string
  intensity?: ReadonlyMap<string, DayIntensity>
  /** 10L: jenis efektif per lari (dikonfirmasi / saran) */
  types?: ReadonlyMap<string, { type: RunType; source: TypeSource }>
  /** 10L: saran app per lari berekaman (juga yang sudah dikonfirmasi) */
  typeHints?: ReadonlyMap<string, { type: RunType; confidence: 'high' | 'medium' | 'low' }>
  /** 10L: alasan HR yang tidak dipakai untuk tanda karena jenis ringan dikonfirmasi */
  hrNotes?: ReadonlyMap<string, IntensityReason>
  /** 10L: kanal rekaman per lari (sumber data) */
  streamInfo?: ReadonlyMap<string, StreamChannels>
}

const WEEKDAY = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
const SWIPE_MIN = 60

/**
 * Detail satu hari di kalender titik (10I: statistik lari + split per km; catat badminton lewat ＋ › Catat badminton).
 * 10M: geser kiri = hari berikutnya, geser kanan = hari sebelumnya (juga tombol ‹ ›).
 */
export function DaySheet({ date, data, today, onClose, onNavigate }: { date: string | null; data: DayData; today: string; onClose: () => void; onNavigate?: (date: string) => void }) {
  const [dir, setDir] = useState<1 | -1 | 0>(0)
  const go = (n: 1 | -1) => {
    if (!date || !onNavigate) return
    setDir(n)
    onNavigate(shiftDay(date, n))
  }
  const title = date ? `${WEEKDAY[new Date(`${date}T00:00:00Z`).getUTCDay()]}, ${formatDate(date)}` : ''
  const nav = onNavigate ? (
    <span className="flex shrink-0 items-center" data-day-nav>
      <button type="button" aria-label="Hari sebelumnya" onClick={() => go(-1)} className="grid size-9 place-items-center rounded-full text-ink-2" data-day-prev>
        <ChevronLeft size={18} aria-hidden />
      </button>
      <button type="button" aria-label="Hari berikutnya" onClick={() => go(1)} className="grid size-9 place-items-center rounded-full text-ink-2" data-day-next>
        <ChevronRight size={18} aria-hidden />
      </button>
    </span>
  ) : undefined
  return (
    <BottomSheet open={date !== null} title={title} onClose={onClose} titleAddon={nav}>
      {date && (
        <Swipe onSwipe={onNavigate ? go : undefined}>
          <div key={date} className={dir === 1 ? 'day-in-next' : dir === -1 ? 'day-in-prev' : ''}>
            <DayBody date={date} data={data} today={today} />
          </div>
        </Swipe>
      )}
    </BottomSheet>
  )
}

/**
 * Deteksi geser horizontal. Sentuhan lewat touch events (pointer event sentuhan bisa dibatalkan browser saat menggulir);
 * mouse lewat pointer events. touch-action pan-y supaya gulir vertikal tetap milik browser.
 */
function Swipe({ onSwipe, children }: { onSwipe?: (n: 1 | -1) => void; children: ReactNode }) {
  const start = useRef<{ x: number; y: number } | null>(null)
  const end = (x: number, y: number) => {
    const s = start.current
    start.current = null
    if (!s || !onSwipe) return
    const dx = x - s.x
    const dy = y - s.y
    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.5) onSwipe(dx < 0 ? 1 : -1)
  }
  return (
    <div
      className="min-h-[40dvh] touch-pan-y"
      data-day-swipe
      onTouchStart={(e) => {
        const t = e.touches[0]
        start.current = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY } : null
      }}
      onTouchEnd={(e) => {
        const t = e.changedTouches[0]
        if (t) end(t.clientX, t.clientY)
      }}
      onTouchCancel={() => {
        start.current = null
      }}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse') start.current = { x: e.clientX, y: e.clientY }
      }}
      onPointerUp={(e) => {
        if (e.pointerType === 'mouse') end(e.clientX, e.clientY)
      }}
    >
      {children}
    </div>
  )
}

function Dot({ c }: { c: string }) {
  return <i className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: c }} aria-hidden />
}

function DayBody({ date, data, today }: { date: string; data: DayData; today: string }) {
  const runs = data.activities.filter((a) => a.date === date)
  const cross = data.cross.filter((c) => c.date === date)
  const str = data.strength.filter((s) => s.date === date && s.finishedAt !== null)
  const plan = date >= today ? data.workouts.filter((w) => w.date === date && w.status !== 'skipped') : []
  // 15G: pencocokan sama dengan Jadwal (termasuk lari ±1 hari di hari tanpa rencana)
  const matches = useMemo(() => matchWorkouts(data.workouts, data.activities.filter((a) => a.date <= today), data.strength), [data.workouts, data.activities, data.strength, today])
  // 15F: sesi lari yang terlewat (aturan Jadwal: tanpa lari yang cocok, tidak dilewati / diistirahatkan)
  const missed = date < today ? data.workouts.filter((w) => w.date === date && w.kind !== 'strength' && w.kind !== 'race' && effectiveStatus(w, matches.get(w.id), today) === 'missed') : []
  // 15G: sesi hari ini yang dijalani di hari lain, dan lari hari ini yang dipakai untuk sesi hari lain
  const movedOut = data.workouts.filter((w) => w.date === date && matches.get(w.id)?.runDate)
  const movedIn = data.workouts.filter((w) => w.date !== date && matches.get(w.id)?.runDate === date)
  // 0.11.54: rencana badminton & hari istirahat — dihitung oleh mesin kalender yang sama
  const day = monthCalendar(date.slice(0, 7), data, today).days[Number(date.slice(8)) - 1]!
  const rest = day.plans.includes('rest')
  const bdm = date >= today ? badmintonOn(data.badmintonPlan ?? NO_BADMINTON, date) : null
  const [log, setLog] = useState<LogTarget | null>(null)
  const closeLog = () => setLog(null)
  const strPlan = data.workouts.find((w) => w.date === date && w.kind === 'strength')
  const strName = strPlan?.strengthTemplateId ? templateById(strPlan.strengthTemplateId)?.name : undefined
  const logStrength = () => setLog({ kind: 'strength', date, prev: null, plan: { templateId: strPlan?.strengthTemplateId ?? null, name: strName ?? 'Strength' } })
  const empty = !runs.length && !cross.length && !str.length && !plan.length && !missed.length && !movedOut.length && !rest && !bdm
  const mark = runs.length ? (data.intensity?.get(date) ?? null) : null
  const names = new Map(runs.map((a) => [a.id, runDisplayName(a)]))
  // 15E: lari yang jamnya tumpang tindih → kemungkinan dobel (mis. Zepp & Strava untuk lari yang sama)
  const dupes = runs.length > 1 ? overlappingIds(runs) : new Set<string>()
  const span = (a: Activity) => {
    const [s0, e0] = runWindow(a)
    return e0 > s0 ? `${appTime(s0)}–${appTime(e0)}` : appTime(s0)
  }
  const dupeRuns = runs.filter((a) => dupes.has(a.id)).sort((a, b) => a.startTime - b.startTime)
  return (
    <div className="space-y-3 pb-2" data-day-sheet={date}>
      {empty && <p className="text-sm text-ink-2">Tidak ada aktivitas tercatat.</p>}
      {dupeRuns.length > 0 && (
        <div className="rounded-xl border border-bad/45 bg-bad/10 px-3 py-2 text-xs leading-relaxed text-ink" data-day-dupe={dupeRuns.length}>
          <b className="text-bad">Kemungkinan dobel.</b> {dupeRuns.length} lari dengan jam tumpang tindih ({dupeRuns.map(span).join(' dan ')}). Bila memang lari yang sama, hapus salah satu.
        </div>
      )}
      {mark && (
        <div className="rounded-xl border border-low/40 bg-low/10 px-3 py-2" data-day-intensity={mark.mark} data-confidence={mark.confidence}>
          <p className="text-sm font-medium text-low">
            {MARK_LABEL[mark.mark]} <span className="font-normal text-ink-2">· {CONF_LABEL[mark.confidence]}</span>
          </p>
          <ul className="mt-1 space-y-0.5 text-xs text-ink-2">
            {mark.reasons.map((r, i) => (
              <li key={i} data-reason={r.kind}>
                {reasonText(r, runs.length > 1, names)}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[11px] text-ink-3">Penanda saja — bukan skor atau penilaian.</p>
        </div>
      )}
      <ul className="space-y-2">
        {runs.map((a) => (
          <li key={a.id}>
            <RunStats a={a} data={data} time={runs.length > 1 ? span(a) : null} dupe={dupes.has(a.id)} />
          </li>
        ))}
        {runs.length > 1 && (
          <li>
            <MergeOffer
              runs={runs}
              date={date}
              hasStream={(id) => data.streamInfo?.has(id) ?? false}
              typeOf={(a) => a.runType?.type ?? data.types?.get(a.id)?.type ?? data.typeHints?.get(a.id)?.type ?? null}
              planned={data.workouts}
            />
          </li>
        )}
        {cross.map((c) => (
          <li key={c.id} className="flex items-start gap-2 rounded-xl bg-surface-2 px-3 py-2" data-day-item="badminton">
            <Dot c={DOT_COLOR.badminton} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink">{c.name}</span>
              <span className="block text-xs text-ink-2">
                {[logLine(crossForm(c)) || 'durasi —', c.source === 'strava' ? 'dari Strava' : 'dicatat manual', 'tidak dihitung ke km lari'].join(' · ')}
              </span>
              {c.notes && <span className="mt-0.5 block text-xs italic text-ink-2">“{c.notes}”</span>}
            </span>
            <EditButton label="Isi hasil badminton" onClick={() => setLog({ kind: 'badminton', date, prev: c })} />
            {c.source === 'manual' && (
              <button type="button" aria-label="Hapus catatan badminton" onClick={() => void deleteCross(getDb(), c.id)} className="grid size-8 place-items-center text-ink-3" data-cross-delete>
                <Trash2 size={15} aria-hidden />
              </button>
            )}
          </li>
        ))}
        {str.map((s) => (
          <li key={s.id}>
            <div className="flex items-start gap-2 rounded-xl bg-surface-2 px-3 py-2" data-day-item="strength">
              <Dot c={DOT_COLOR.strength} />
              <a href={hrefFor('training', 'strength')} className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">{s.name === 'Strength' ? s.name : `Strength · ${s.name}`}</span>
                <span className="block text-xs text-ink-2">{logLine(strengthForm(s)) || 'hasil belum diisi'}</span>
                {s.notes && <span className="mt-0.5 block text-xs italic text-ink-2">“{s.notes}”</span>}
              </a>
              <EditButton label="Isi hasil strength" onClick={() => setLog({ kind: 'strength', date, prev: s, plan: { templateId: s.templateId, name: s.name } })} />
            </div>
          </li>
        ))}
        {movedIn.map((w) => (
          <li key={`in-${w.id}`} className="rounded-xl border border-volt/40 bg-volt/5 px-3 py-2 text-xs text-ink-2" data-day-item="moved-in">
            Lari ini dipakai untuk rencana{' '}
            <b className="font-medium text-ink">
              {WEEKDAY[new Date(`${w.date}T00:00:00Z`).getUTCDay()]}, {formatDate(w.date)}: {w.title}
              {w.distanceKm !== null ? ` · ${n1(w.distanceKm)} km` : ''}
            </b>
            .
          </li>
        ))}
        {movedOut.map((w) => {
          const rd = matches.get(w.id)!.runDate!
          return (
            <li key={`out-${w.id}`} className="rounded-xl border border-volt/40 bg-volt/5 px-3 py-2" data-day-item="moved">
              <p className="text-sm font-medium text-ink">
                Rencana: {w.title}
                {w.distanceKm !== null ? ` · ${n1(w.distanceKm)} km` : ''}
                <span className="ml-1.5 rounded-md bg-volt/15 px-1.5 py-0.5 align-middle text-[10px] font-medium text-volt">Selesai</span>
              </p>
              <p className="mt-0.5 text-xs text-ink-2">
                Dijalani {WEEKDAY[new Date(`${rd}T00:00:00Z`).getUTCDay()]}, {formatDate(rd)}. Salah cocok? Batalkan di{' '}
                <a href={hrefFor('training', 'plan')} className="text-volt">
                  Jadwal
                </a>
                .
              </p>
            </li>
          )
        })}
        {missed.map((w) => (
          <li key={w.id} className="rounded-xl border-[1.5px] border-dashed border-ink-3 px-3 py-2" data-day-item="missed">
            <p className="text-sm font-medium text-ink">
              Rencana: {w.title}
              {w.distanceKm !== null ? ` · ${n1(w.distanceKm)} km` : ''}
              <span className="ml-1.5 rounded-md bg-line px-1.5 py-0.5 align-middle text-[10px] font-normal text-ink-2">Terlewat</span>
            </p>
            <p className="mt-0.5 text-xs text-ink-2">Tidak ada lari tercatat di tanggal ini.</p>
            <p className="mt-1 text-[11px] text-ink-3">
              Sudah lari tapi belum masuk? Impor file larinya. Lari sehari sebelum/sesudahnya dicocokkan otomatis; lari di hari lain atau sengaja istirahat? Tandai <b className="font-medium text-ink-2">Selesai</b> atau <b className="font-medium text-ink-2">Lewati</b> di{' '}
              <a href={hrefFor('training', 'plan')} className="text-volt">
                Jadwal
              </a>
              .
            </p>
          </li>
        ))}
        {plan.map((w) => (
          <li key={w.id} className="flex items-start gap-2 rounded-xl border border-line px-3 py-2" data-day-item="plan">
            <i className="mt-1.5 size-2 shrink-0 rounded-full border border-ink-3" aria-hidden />
            <span className="min-w-0 flex-1 text-sm text-ink-2">
              Rencana: {w.title}
              {w.distanceKm !== null ? ` · ${n1(w.distanceKm)} km` : ''}
              {effectiveStatus(w, matches.get(w.id), today) === 'done' && <span className="ml-1.5 rounded-md bg-ok/15 px-1.5 py-0.5 align-middle text-[10px] font-medium text-ok" data-plan-done>Selesai</span>}
            </span>
          </li>
        ))}
        {rest && (
          <li className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm text-ink-2" data-day-item="rest">
            <BedDouble size={15} className="shrink-0 text-ink-3" aria-hidden /> Rencana: istirahat
          </li>
        )}
      </ul>
      {date >= today && !cross.length && <BadmintonPlanRow key={bdm ?? 'none'} date={date} today={today} on={bdm} />}
      {date <= today && (
        <div className="grid grid-cols-2 gap-2" data-day-log>
          <LogButton name="strength" onClick={logStrength} />
          <LogButton name="badminton" onClick={() => setLog({ kind: 'badminton', date, prev: null })} />
        </div>
      )}
      <SessionLogSheet target={log} onClose={closeLog} />
    </div>
  )
}

const DAY_LONG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']

function EditButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="-my-1 grid size-10 shrink-0 place-items-center text-volt" data-log-edit>
      <Pencil size={15} aria-hidden />
    </button>
  )
}

function LogButton({ name, onClick }: { name: 'strength' | 'badminton'; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex h-11 items-center justify-center gap-1 rounded-xl border border-line text-[13px] font-medium text-ink" data-log-open={name}>
      <Plus size={14} className="shrink-0" style={{ color: DOT_COLOR[name] }} aria-hidden /> Catat {name}
    </button>
  )
}

/** 0.11.54: rencana badminton di tanggal ini — sekali saja atau tiap minggu di hari yang sama. */
function BadmintonPlanRow({ date, today, on }: { date: string; today: string; on: 'weekly' | 'once' | null }) {
  const [open, setOpen] = useState(false)
  const name = DAY_LONG[new Date(`${date}T00:00:00Z`).getUTCDay()]!
  const go = (c: BadmintonChange) => void saveBadmintonChange(getDb(), date, c, today).then(() => setOpen(false))
  const opts: [BadmintonChange, string][] = on === 'weekly' ? [['skip', 'Lewati tanggal ini'], ['stop', `Hentikan tiap ${name}`]] : on === 'once' ? [['skip', 'Hapus rencana'], ['weekly', `Jadikan tiap ${name}`]] : [['once', 'Tanggal ini saja'], ['weekly', `Tiap ${name}`]]
  return (
    <div className="rounded-xl border border-line" data-badminton-plan={on ?? 'none'}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink-2" data-badminton-plan-open>
        {on ? <i className="size-2 shrink-0 rounded-full border-[1.5px]" style={{ borderColor: DOT_COLOR.badminton }} aria-hidden /> : <Plus size={14} className="shrink-0" style={{ color: DOT_COLOR.badminton }} aria-hidden />}
        <span className="min-w-0 flex-1">{on ? `Rencana: Badminton${on === 'weekly' ? ` · tiap ${name}` : ''}` : 'Rencanakan badminton'}</span>
        {on && <span className="shrink-0 text-xs font-medium text-volt">Ubah</span>}
      </button>
      {open && (
        <div className="grid grid-cols-2 gap-2 px-3 pb-3">
          {opts.map(([c, label]) => (
            <button key={c} type="button" onClick={() => go(c)} className="min-h-11 rounded-lg border border-line px-2 text-[13px] font-medium text-ink" data-badminton-plan-set={c}>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const HALF_LABEL = { negative: 'Negative split — paruh akhir lebih cepat', even: 'Pace rata sepanjang lari', positive: 'Positive split — paruh akhir lebih lambat' } as const
const dash = (v: string | null) => v ?? '—'

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-surface px-2 py-1.5">
      <p className="text-[10px] text-ink-3">{label}</p>
      <p className="text-sm font-medium tabular-nums text-ink">{value}</p>
    </div>
  )
}

/** Statistik satu lari di popup hari: ringkasan + split per km (pace & HR) bila rekaman GPX ada. Tanpa GPX → "—", bukan angka karangan. */
function RunStats({ a, data, time = null, dupe = false }: { a: Activity; data: DayData; time?: string | null; dupe?: boolean }) {
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const remove = async () => {
    setBusy(true)
    try {
      await deleteActivity(getDb(), a.id)
    } finally {
      setBusy(false)
    }
  }
  const q = useLiveQuery(() => getDb().activityStreams.get(a.id), [a.id])
  const stream = q.status === 'ready' ? (q.data ?? null) : null
  const an = useMemo(() => (stream ? analyzeStream(stream) : null), [stream])
  const km = an ? an.distanceM / 1000 : a.distanceKm
  const moving = an?.movingSec ?? a.movingSec
  const pace = an?.avgPaceSec ?? (a.distanceKm && a.movingSec ? a.movingSec / a.distanceKm : null)
  const avgHr = a.avgHr ?? an?.hr?.avg
  const maxHr = an?.hr?.max ?? a.maxHr
  const gain = an?.ele?.gain ?? a.elevationGainM
  const splits = an?.splits ?? []
  const paces = splits.filter((x) => x.distM >= 900 && x.paceSec !== null).map((x) => x.paceSec!)
  const fast = paces.length > 1 ? Math.min(...paces) : null
  const slow = paces.length > 1 ? Math.max(...paces) : null
  const hasEle = splits.some((x) => x.gainM !== null)
  return (
    <div className="rounded-xl bg-surface-2 p-3" data-day-item="run" data-day-run={a.id}>
      <div className="flex items-center gap-1">
        <a href={hrefFor('runs', a.id)} className="flex min-w-0 flex-1 items-center gap-2" data-day-run-link>
          <Dot c={DOT_COLOR.run} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{runDisplayName(a)}</span>
          <span className="flex shrink-0 items-center text-xs text-volt">
            Detail <ChevronRight size={14} aria-hidden />
          </span>
        </a>
        <button type="button" aria-label="Hapus lari ini" onClick={() => setAsk(true)} className="-mr-1 grid size-8 shrink-0 place-items-center text-ink-3" data-day-run-delete>
          <Trash2 size={15} aria-hidden />
        </button>
      </div>
      {time && (
        <p className="mt-0.5 pl-4 text-[11px] tabular-nums text-ink-2" data-day-run-time={dupe ? 'dupe' : 'ok'}>
          <span className={dupe ? 'font-medium text-bad' : undefined}>{time}</span>
        </p>
      )}
      {ask && (
        <div className="mt-2 rounded-lg border border-bad/40 bg-bad/10 p-2.5" data-day-run-delete-ask>
          <p className="text-xs text-ink">
            Hapus lari ini? Rekaman HR/pace per detik ikut terhapus. Tidak bisa dibatalkan — lari akan masuk lagi bila file/ZIP yang sama diimpor ulang.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => void remove()} className="h-9 rounded-lg border border-bad/60 text-xs font-semibold text-bad" data-day-run-delete-confirm>
              Hapus lari
            </button>
            <button type="button" onClick={() => setAsk(false)} className="h-9 rounded-lg border border-line text-xs text-ink-2" data-day-run-delete-cancel>
              Batal
            </button>
          </div>
        </div>
      )}
      <div className="mt-2 grid grid-cols-3 gap-1.5" data-day-stats>
        <Stat label="Jarak" value={km !== null ? `${n1(km)} km` : '—'} />
        <Stat label="Waktu bergerak" value={moving ? formatDuration(moving) : '—'} />
        <Stat label="Pace rata-rata" value={pace ? `${formatPace(pace)} /km` : '—'} />
        <Stat label="HR rata / maks" value={avgHr ? `${Math.round(avgHr)}${maxHr ? ` / ${Math.round(maxHr)}` : ''}` : '—'} />
        <Stat label="Cadence" value={an?.cad ? `${Math.round(an.cad.avg)} spm` : '—'} />
        <Stat label="Elevasi naik" value={gain !== null && gain !== undefined ? `${Math.round(gain)} m` : '—'} />
      </div>
      <DataSource a={a} ch={data.streamInfo?.get(a.id) ?? null} />
      <RunTypeRow a={a} data={data} />
      {an?.halves.type && (
        <p className="mt-2 text-xs text-ink-2" data-day-halves={an.halves.type}>
          {HALF_LABEL[an.halves.type]}: {formatPace(an.halves.first!)} → {formatPace(an.halves.second!)} /km
        </p>
      )}
      {splits.length > 0 ? (
        <table className="mt-2 w-full text-xs tabular-nums" data-day-splits={splits.length}>
          <thead>
            <tr className="text-left text-[10px] text-ink-3">
              <th className="py-1 font-normal">Km</th>
              <th className="py-1 font-normal">Pace</th>
              <th className="py-1 text-right font-normal">HR</th>
              {hasEle && <th className="py-1 text-right font-normal">Naik</th>}
            </tr>
          </thead>
          <tbody>
            {splits.map((x) => {
              const partial = x.distM < 900
              const tag = !partial && x.paceSec !== null && x.paceSec === fast ? 'fast' : !partial && x.paceSec !== null && x.paceSec === slow ? 'slow' : null
              return (
                <tr key={x.index} className="border-t border-line/60" data-split={x.index} data-split-tag={tag ?? undefined}>
                  <td className="py-1 text-ink-2">{partial ? n1(x.index - 1 + x.distM / 1000) : x.index}</td>
                  <td className={tag === 'fast' ? 'py-1 font-medium text-ok' : tag === 'slow' ? 'py-1 text-warn' : 'py-1 text-ink'}>
                    {x.paceSec !== null ? `${formatPace(x.paceSec)} /km` : '—'}
                    {tag === 'fast' ? ' · tercepat' : tag === 'slow' ? ' · paling lambat' : ''}
                  </td>
                  <td className="py-1 text-right text-ink">{dash(x.hr !== null ? String(Math.round(x.hr)) : null)}</td>
                  {hasEle && <td className="py-1 text-right text-ink-2">{x.gainM !== null ? `${Math.round(x.gainM)} m` : '—'}</td>}
                </tr>
              )
            })}
          </tbody>
        </table>
      ) : (
        q.status === 'ready' && (
          <p className="mt-2 text-[11px] text-ink-3" data-day-splits-none>
            Split per km belum ada — butuh rekaman per detik lari ini (impor ulang ZIP arsip Strava, atau GPX dari Zepp).
          </p>
        )
      )}
    </div>
  )
}

const HINT_CONF = { high: 'keyakinan tinggi', medium: 'keyakinan sedang', low: 'keyakinan rendah' } as const
const nowMs = () => Date.now()

/** 10L: sumber data lari — ringkasan dari mana & apakah ada rekaman per detik (kanal apa saja). */
function DataSource({ a, ch }: { a: Activity; ch: StreamChannels | null }) {
  const st = dataStatus(a, ch)
  const t = dataStatusText(st)
  return (
    <p className="mt-2 text-[11px] leading-snug text-ink-3" data-day-source={st.summary} data-day-track={st.track ? st.track.format : 'none'}>
      <span className="font-medium text-ink-2">Sumber: {t.source}</span> · <span className={t.full ? 'text-ok' : 'text-warn'}>{t.detail}</span>
    </p>
  )
}

/** 10L: jenis lari bisa dikonfirmasi/diubah langsung dari popup hari. Pilihan pengguna dipakai di seluruh app. */
function RunTypeRow({ a, data }: { a: Activity; data: DayData }) {
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const confirmed = a.runType?.type ?? null
  const hint = data.typeHints?.get(a.id) ?? null
  const effective = confirmed ?? data.types?.get(a.id)?.type ?? hint?.type ?? null
  const note = data.hrNotes?.get(a.id) ?? null
  const save = async (t: RunType | null) => {
    setBusy(true)
    try {
      await setRunType(getDb(), a.id, t, nowMs())
      setPicking(false)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-2 rounded-lg bg-surface px-2.5 py-2" data-day-type={effective ?? ''} data-day-type-source={confirmed ? 'confirmed' : hint ? 'suggested' : 'none'}>
      <p className="text-xs text-ink-2">
        Jenis: <b className="text-ink">{effective ? RUN_TYPE_LABEL[effective] : '—'}</b>{' '}
        {confirmed ? (
          <span className="text-ok">· dikonfirmasi{hint && hint.type !== confirmed ? ` (saran app: ${RUN_TYPE_LABEL[hint.type]})` : ''}</span>
        ) : hint ? (
          <span>· saran app ({HINT_CONF[hint.confidence]})</span>
        ) : (
          <span>· belum ada rekaman untuk disarankan</span>
        )}
      </p>
      {note && (
        <p className="mt-1 text-[11px] leading-snug text-ink-3" data-day-hr-note={note.kind}>
          Catatan: {note.kind === 'hr' ? `${note.min} menit di Z4–Z5` : note.kind === 'avgHr' ? `HR rata-rata ${note.avgHr} bpm (Z${note.zone})` : ''} walau dikonfirmasi {confirmed ? RUN_TYPE_LABEL[confirmed] : ''} — bisa karena
          panas, kurang tidur, atau batas zona belum tepat. Tidak dipakai untuk tanda keras.
        </p>
      )}
      {!picking ? (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {!confirmed && hint && (
            <button type="button" disabled={busy} onClick={() => void save(hint.type)} className="rounded-full bg-volt px-3 py-1 text-xs font-medium text-volt-ink" data-day-type-confirm>
              Konfirmasi {RUN_TYPE_LABEL[hint.type]}
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => setPicking(true)} className="rounded-full border border-line px-3 py-1 text-xs text-ink" data-day-type-edit>
            Ubah jenis
          </button>
          {confirmed && (
            <button type="button" disabled={busy} onClick={() => void save(null)} className="rounded-full px-2 py-1 text-xs text-ink-3 underline" data-day-type-reset>
              Kembalikan ke saran app
            </button>
          )}
        </div>
      ) : (
        <div className="mt-1.5" data-day-type-picker>
          <div className="flex flex-wrap gap-1.5">
            {RUN_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                disabled={busy}
                onClick={() => void save(t)}
                className={`rounded-full border px-2.5 py-1 text-xs ${t === effective ? 'border-volt bg-volt/15 text-volt' : 'border-line text-ink'}`}
                data-day-type-option={t}
              >
                {RUN_TYPE_LABEL[t]}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setPicking(false)} className="mt-1.5 text-xs text-ink-3" data-day-type-cancel>
            Batal
          </button>
        </div>
      )}
    </div>
  )
}

/** Sheet "Catat badminton" dari kalender Beranda (10I) — tanggal bisa diganti. */
export function BadmintonSheet({ open, today, onClose }: { open: boolean; today: string; onClose: () => void }) {
  return (
    <BottomSheet open={open} title="Catat badminton" onClose={onClose}>
      {open && <SessionLogForm key={today} t={{ kind: 'badminton', date: today, prev: null }} maxDate={today} />}
    </BottomSheet>
  )
}
