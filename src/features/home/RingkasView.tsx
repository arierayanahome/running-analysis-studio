import { ArrowRight, ChevronRight, Flag, LayoutGrid, Rows3 } from 'lucide-react'
import { hrefFor } from '../../app/router'
import { formatRaceTime } from '../../modules/insights'
import type { DayStatus, RaceChipItem, RingkasWeek, ViewMode } from '../../modules/ringkas'

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const DOW = ['SEN', 'SEL', 'RAB', 'KAM', 'JUM', 'SAB', 'MIN']
const shortDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTH[Number(iso.slice(5, 7)) - 1]}`
const km = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 })

/** Switch Ringkas | Lengkap (Beranda & Jadwal). Paket D: pill kecil dua ikon (☰ ringkas, ▦ lengkap), bukan bar selebar layar. */
export function ViewSwitch({ value, onChange, name }: { value: ViewMode; onChange: (v: ViewMode) => void; name: string }) {
  return (
    <div role="tablist" aria-label={`Tampilan ${name}`} className="inline-flex shrink-0 rounded-full border border-line-strong bg-surface p-0.5" data-view-switch={name}>
      {(['compact', 'full'] as const).map((v) => {
        const label = v === 'compact' ? 'Ringkas' : 'Lengkap'
        const Icon = v === 'compact' ? Rows3 : LayoutGrid
        return (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={value === v}
            aria-label={label}
            title={label}
            onClick={() => onChange(v)}
            className={`grid h-7 w-[34px] place-items-center rounded-full ${value === v ? 'bg-volt text-volt-ink' : 'text-ink-3'}`}
            data-view={v}
          >
            <Icon size={15} aria-hidden />
          </button>
        )
      })}
    </div>
  )
}

/** Paket F: maks. 3 lomba terdekat dalam 3 kolom sama lebar (tanpa geser); sisanya lewat tautan "Semua lomba". */
export function RaceChipsRow({ chips }: { chips: RaceChipItem[] }) {
  if (!chips.length) return null
  const shown = chips.slice(0, 3)
  return (
    <div data-ringkas-chips={chips.length}>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>
        {shown.map((c, i) => {
          const sub = c.registered === false ? 'belum daftar' : c.fun ? 'santai' : c.targetSec ? `target ${formatRaceTime(c.targetSec)}` : null
          return (
            <a
              key={c.id}
              href={hrefFor('training', 'plan', 'race', c.id)}
              aria-label={[c.daysLeft === 0 ? 'Hari ini' : `H-${c.daysLeft}`, c.name, shortDate(c.date), sub].filter(Boolean).join(', ')}
              className={`flex min-w-0 flex-col rounded-2xl border px-2.5 py-2 ${i === 0 ? 'border-volt/40 bg-volt/10' : 'border-line bg-surface'}`}
              data-ringkas-chip={c.id}
            >
              <span className={`font-display text-[17px] font-bold leading-tight tracking-wide ${i === 0 ? 'text-volt' : 'text-ink-2'}`}>{c.daysLeft === 0 ? 'Hari ini' : `H-${c.daysLeft}`}</span>
              <span className="truncate text-sm font-semibold text-ink">{c.name}</span>
              <span className="truncate text-[11px] text-ink-2">{shortDate(c.date)}</span>
              <span className={`truncate text-[11px] ${c.registered === false ? 'text-warn' : 'text-ink-3'}`}>{sub ?? '\u00a0'}</span>
            </a>
          )
        })}
      </div>
      {chips.length > 3 && (
        <a href={hrefFor('training', 'plan', 'races')} className="mt-1.5 flex min-h-8 items-center justify-end gap-1 text-xs text-ink-2" data-ringkas-chips-more>
          Semua lomba ({chips.length}) <ChevronRight size={13} aria-hidden />
        </a>
      )}
    </div>
  )
}

const CIRCLE: Record<DayStatus, string> = {
  done: 'bg-volt text-volt-ink',
  planned: 'border-2 border-line-strong text-ink',
  missed: 'border-2 border-warn text-warn',
  skipped: 'border-2 border-dashed border-ink-3 text-ink-3',
  rest: 'border-2 border-dashed border-line-strong text-ink-3',
  none: 'text-ink-3',
}
const LEGEND: Record<DayStatus, string> = { done: 'selesai', planned: 'rencana lari', missed: 'belum tercatat', skipped: 'dilewati', rest: 'istirahat', none: '' }
const STATUS_TEXT: Record<DayStatus, string> = { done: 'selesai', planned: 'rencana lari', missed: 'belum tercatat', skipped: 'dilewati', rest: 'istirahat', none: 'tanpa lari' }
const DOT: Record<DayStatus, string> = { done: 'bg-volt', planned: 'border-2 border-line-strong', missed: 'border-2 border-warn', skipped: 'border-2 border-dashed border-ink-3', rest: 'border-2 border-dashed border-line-strong', none: '' }

/** Kartu minggu: minggu ke-n · fase · hari ke lomba + 7 hari. */
export function WeekStripCard({ w, onDay }: { w: RingkasWeek; onDay: (date: string) => void }) {
  const h = w.header
  const present = [...new Set(w.days.map((d) => d.status))].filter((s) => s !== 'none')
  return (
    <section className="rounded-2xl border border-line bg-surface p-3.5" data-ringkas-week>
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-[15px] font-semibold text-ink" data-ringkas-week-label>
          {h ? (
            <>
              Minggu {h.weekNo}/{h.totalWeeks}
              {h.phaseLabel && <span className="font-normal text-ink-2"> · {h.phaseLabel}</span>}
            </>
          ) : (
            'Minggu ini'
          )}
        </p>
        {h?.race && (
          <a href={hrefFor('training', 'plan')} className="shrink-0 text-[13px] font-semibold text-volt" data-ringkas-week-race>
            {h.race.daysLeft === 0 ? `${h.race.name} hari ini` : `${h.race.daysLeft} hari ke ${h.race.name}`} ›
          </a>
        )}
      </div>
      {h && h.totalWeeks > 1 && h.totalWeeks <= 40 && (
        <div className="mt-2.5 flex gap-1" aria-hidden data-ringkas-weeks>
          {Array.from({ length: h.totalWeeks }, (_, i) => (
            <i key={i} className={`h-1.5 flex-1 rounded-full ${i < h.current ? 'bg-volt/60' : i === h.current ? 'bg-volt' : 'bg-line-strong'}`} />
          ))}
        </div>
      )}
      <div className="mt-3.5 flex justify-between">
        {w.days.map((d, i) => (
          <button key={d.date} type="button" onClick={() => onDay(d.date)} className="flex flex-col items-center gap-1.5" aria-label={`${DOW[i]} ${Number(d.date.slice(8))}: ${STATUS_TEXT[d.status]}${d.today ? ', hari ini' : ''}`} data-ringkas-day={d.date} data-status={d.status} data-today={d.today ? '1' : undefined}>
            <span className={`grid size-10 place-items-center rounded-full text-[15px] font-bold tabular-nums ${CIRCLE[d.status]} ${d.today ? 'ring-2 ring-volt ring-offset-2 ring-offset-surface' : ''}`}>{Number(d.date.slice(8))}</span>
            <span className={`text-[10px] font-medium tracking-wide ${d.today ? 'text-volt' : 'text-ink-3'}`}>{DOW[i]}</span>
          </button>
        ))}
      </div>
      {present.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-3">
          {present.map((s) => (
            <span key={s} className="inline-flex items-center gap-1.5">
              <i className={`inline-block size-2.5 rounded-full ${DOT[s]}`} />
              {LEGEND[s]}
            </span>
          ))}
        </div>
      )}
    </section>
  )
}

function Ring({ value, max }: { value: number; max: number }) {
  const C = 2 * Math.PI * 18
  const p = max > 0 ? Math.min(1, value / max) : 0
  return (
    <svg className="size-11 shrink-0" viewBox="0 0 44 44" aria-hidden>
      <circle cx="22" cy="22" r="18" fill="none" className="stroke-line" strokeWidth="5" />
      {p > 0 && <circle cx="22" cy="22" r="18" fill="none" className="stroke-volt" strokeWidth="5" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - p)} transform="rotate(-90 22 22)" />}
    </svg>
  )
}

/** Dua kotak: km & sesi minggu ini. 15H: cincin di samping angka (kotak lebih pendek). Tanpa program: tanpa target & tanpa cincin. */
export function WeekTiles({ w }: { w: RingkasWeek }) {
  const tile = (id: string, ring: { v: number; max: number } | null, big: string, of: string | null, label: string) => (
    <div className="flex items-center gap-2.5 rounded-2xl border border-line bg-surface px-3 py-2.5" data-ringkas-tile={id}>
      {ring && <Ring value={ring.v} max={ring.max} />}
      <div className="min-w-0">
        <p className="whitespace-nowrap font-display text-[26px] font-extrabold leading-none text-ink" data-ringkas-value>
          {big}
          {of && <span className="text-[14px] font-bold text-ink-3"> {of}</span>}
        </p>
        <p className="mt-1 truncate text-xs text-ink-2">{label}</p>
      </div>
    </div>
  )
  const plan = w.plannedKm !== null && w.sessionsPlanned !== null
  return (
    <div className="grid grid-cols-2 gap-2.5" data-ringkas-tiles>
      {tile('km', plan && w.plannedKm! > 0 ? { v: w.km, max: w.plannedKm! } : null, km(w.km), plan && w.plannedKm! > 0 ? `/ ${km(w.plannedKm!)}` : 'km', plan && w.plannedKm! > 0 ? 'km minggu ini' : 'Km minggu ini')}
      {plan && w.sessionsPlanned! > 0
        ? tile('sessions', { v: w.sessionsDone!, max: w.sessionsPlanned! }, String(w.sessionsDone), `/ ${w.sessionsPlanned}`, 'Sesi lari selesai')
        : tile('sessions', null, String(w.runs), 'lari', 'Lari minggu ini')}
    </div>
  )
}

export function FullStatsLink({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong py-2.5 text-sm text-ink-2" data-ringkas-full>
      Lihat statistik lengkap <ArrowRight size={15} aria-hidden />
    </button>
  )
}

export function NoRaceHint() {
  return (
    <a href={hrefFor('training', 'plan', 'races')} className="flex items-center gap-2 rounded-2xl border border-dashed border-line-strong px-3 py-2.5 text-sm text-ink-2" data-ringkas-norace>
      <Flag size={15} className="text-ink-3" aria-hidden /> Belum ada lomba — tambah di Jadwal lomba
    </a>
  )
}
