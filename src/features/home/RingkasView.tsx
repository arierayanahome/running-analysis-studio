import { ArrowLeft, ArrowRight, ChevronRight, Flag, LayoutGrid, Rows3, X } from 'lucide-react'
import { hrefFor } from '../../app/router'
import { formatRaceTime } from '../../modules/insights'
import { disciplineTone, ringTone, type DayStatus, type RaceChipItem, type RingTone, type RingkasWeek, type ViewMode } from '../../modules/ringkas'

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

// 15J: bentuk tiap status dibedakan (tanpa legenda): isi volt · garis putih · garis merah + ✕ · isi abu tanpa garis · putus-putus
const CIRCLE: Record<DayStatus, string> = {
  done: 'bg-volt text-volt-ink',
  planned: 'border-2 border-ink-2 text-ink',
  missed: 'border-2 border-bad text-bad',
  skipped: 'border-2 border-dashed border-ink-3 text-ink-3',
  rest: 'bg-surface-2 text-ink-3',
  none: 'text-ink-3',
}
const STATUS_TEXT: Record<DayStatus, string> = { done: 'selesai', planned: 'rencana lari', missed: 'belum tercatat', skipped: 'dilewati', rest: 'istirahat', none: 'tanpa lari' }

/** Kartu minggu: minggu ke-n · fase · hari ke lomba + 7 hari. */
export function WeekStripCard({ w, onDay }: { w: RingkasWeek; onDay: (date: string) => void }) {
  const h = w.header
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
            <span className={`relative grid size-10 place-items-center rounded-full text-[15px] font-bold tabular-nums ${CIRCLE[d.status]} ${d.today ? 'ring-2 ring-volt ring-offset-2 ring-offset-surface' : ''}`}>
              {Number(d.date.slice(8))}
              {d.status === 'missed' && (
                <i className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-bad text-surface" data-ringkas-missed-mark>
                  <X size={10} strokeWidth={3.5} aria-hidden />
                </i>
              )}
            </span>
            <span className={`text-[10px] font-medium tracking-wide ${d.today ? 'text-volt' : 'text-ink-3'}`}>{DOW[i]}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

const TONE: Record<RingTone, string> = { ok: 'stroke-ok', warn: 'stroke-warn', bad: 'stroke-bad', idle: 'stroke-ink-3' }

function Ring({ value, max, size = 44, stroke = 5, tone = 'idle' }: { value: number; max: number; size?: number; stroke?: number; tone?: RingTone }) {
  const r = size / 2 - stroke
  const C = 2 * Math.PI * r
  const p = max > 0 ? Math.min(1, value / max) : 0
  const c = size / 2
  return (
    <svg className="shrink-0" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <circle cx={c} cy={c} r={r} fill="none" className="stroke-line" strokeWidth={stroke} />
      {p > 0 && <circle cx={c} cy={c} r={r} fill="none" className={TONE[tone]} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - p)} transform={`rotate(-90 ${c} ${c})`} />}
    </svg>
  )
}

export interface DisciplineTile {
  score: number | null
  verdict: string
}

/**
 * Kotak minggu ini. 15I: dengan program → 3 kotak (km · sesi · disiplin), angka di dalam cincin & label di bawah.
 * Tanpa program: 2 kotak polos (km & jumlah lari), tanpa target & tanpa cincin.
 */
export function WeekTiles({ w, discipline = null }: { w: RingkasWeek; discipline?: DisciplineTile | null }) {
  const plan = w.plannedKm !== null && w.sessionsPlanned !== null && w.plannedKm > 0 && w.sessionsPlanned > 0
  if (!plan) {
    const flat = (id: string, big: string, unit: string, label: string) => (
      <div className="rounded-2xl border border-line bg-surface px-3 py-2.5" data-ringkas-tile={id}>
        <p className="whitespace-nowrap font-display text-[26px] font-extrabold leading-none text-ink" data-ringkas-value>
          {big}
          <span className="text-[14px] font-bold text-ink-3"> {unit}</span>
        </p>
        <p className="mt-1 truncate text-xs text-ink-2">{label}</p>
      </div>
    )
    return (
      <div className="grid grid-cols-2 gap-2.5" data-ringkas-tiles>
        {flat('km', km(w.km), 'km', 'Km minggu ini')}
        {flat('sessions', String(w.runs), 'lari', 'Lari minggu ini')}
      </div>
    )
  }
  // 15J: angka 16 px & cincin 5 px (tidak menempel); warna cincin = progres (ringTone/disciplineTone)
  const tile = (id: string, v: number, max: number, tone: RingTone, big: string, of: string | null, label: string, aria: string) => (
    <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-surface px-1.5 py-2.5 text-center" role="group" aria-label={aria} data-ringkas-tile={id} data-tone={tone}>
      <div className="relative grid size-16 place-items-center">
        <Ring value={v} max={max} size={64} stroke={5} tone={tone} />
        <p className="absolute inset-0 flex flex-col items-center justify-center leading-none" data-ringkas-value>
          <span className="font-display text-[16px] font-extrabold text-ink">{big}</span>{' '}
          {of && <span className="mt-0.5 text-[9.5px] font-bold text-ink-3">{of}</span>}
        </p>
      </div>
      <p className="w-full truncate text-xs leading-tight text-ink-2">{label}</p>
    </div>
  )
  // program ada tapi skor belum bisa dihitung (minggu pertama) → "—", bukan angka palsu
  const showDisc = !!discipline
  return (
    <div className={`grid gap-2 ${showDisc ? 'grid-cols-3' : 'grid-cols-2'}`} data-ringkas-tiles>
      {tile('km', w.km, w.plannedKm!, ringTone(w.km, w.plannedKm!, w.dueKm ?? 0), km(w.km), `/ ${km(w.plannedKm!)}`, 'km minggu ini', `${km(w.km)} dari ${km(w.plannedKm!)} km minggu ini`)}
      {tile('sessions', w.sessionsDone!, w.sessionsPlanned!, ringTone(w.sessionsDone!, w.sessionsPlanned!, w.dueSessions ?? 0), String(w.sessionsDone), `/ ${w.sessionsPlanned}`, 'sesi selesai', `${w.sessionsDone} dari ${w.sessionsPlanned} sesi lari selesai`)}
      {showDisc && (
        <a href={hrefFor('training', 'plan')} className="contents" data-ringkas-discipline>
          {tile('discipline', discipline.score ?? 0, 100, disciplineTone(discipline.score), discipline.score === null ? '—' : String(discipline.score), null, 'skor disiplin', discipline.score === null ? 'Skor disiplin belum ada (minggu pertama program)' : `Skor disiplin ${discipline.score}, ${discipline.verdict.toLowerCase()}`)}
        </a>
      )}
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

/** 15I: paling bawah Beranda Lengkap — kembali ke Ringkas (gaya sama dengan "Lihat statistik lengkap"). */
export function BackToCompactLink({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong py-2.5 text-sm text-ink-2" data-home-back-compact>
      <ArrowLeft size={15} aria-hidden /> Kembali ke Ringkas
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
