import { ChevronLeft, ChevronRight, HeartPulse, Lightbulb, Lock, Settings, Timer, WifiOff } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { hrefFor } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { monthCalendar, shiftMonth, type CalendarInput, type DayMark, type DotKind } from '../../modules/calendar'
import { formatSleep } from '../../modules/checkin'
import { formatRaceTime, type Insight, type RaceTile } from '../../modules/insights'
import type { ReadinessMetric, ReadinessSummary } from '../../modules/readiness'
import { CONFIDENCE_LABEL, type Confidence } from '../../modules/streams'
import { InsightList } from './HomeCards'

const n1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const MONTH = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

function IconBtn({ label, onClick, href, badge, children, data }: { label: string; onClick?: () => void; href?: string; badge?: ReactNode; children: ReactNode; data?: Record<string, string> }) {
  const cls = 'relative grid size-10 shrink-0 place-items-center rounded-xl border border-line text-ink-2'
  const inner = (
    <>
      {children}
      {badge}
    </>
  )
  return href ? (
    <a href={href} aria-label={label} className={cls} {...data}>
      {inner}
    </a>
  ) : (
    <button type="button" aria-label={label} onClick={onClick} className={cls} {...data}>
      {inner}
    </button>
  )
}

const badgeCls = 'absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-bg px-1 text-[10px] font-bold leading-none'

/** Header Beranda: sapaan + total lari, ikon check-in, insight (popup), setelan. */
export function HomeHeader({
  greeting,
  totals,
  online,
  checkedIn,
  insights,
  hasRuns,
  onCheckin,
}: {
  greeting: string
  totals: { days: number; km: number; since: string | null }
  online: boolean
  checkedIn: boolean
  insights: Insight[]
  hasRuns: boolean
  onCheckin: () => void
}) {
  const [open, setOpen] = useState(false)
  const warn = insights.some((i) => i.tone === 'warn')
  return (
    <header className="flex items-center gap-2 pb-0.5 pt-3">
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[17px] font-semibold tracking-tight text-ink" data-home-greeting>
          {greeting} 👋
        </h1>
        <p className="truncate text-xs text-ink-2" data-home-totals>
          {totals.since ? (
            <>
              <b className="font-semibold text-volt" data-total-days>
                {totals.days.toLocaleString('id-ID')}
              </b>{' '}
              hari lari ·{' '}
              <b className="font-semibold text-volt" data-total-km>
                {n1(totals.km)}
              </b>{' '}
              km · sejak {totals.since}
            </>
          ) : (
            'Total lari: — (belum ada riwayat)'
          )}
          {!online && (
            <span className="ml-1.5 inline-flex items-center gap-0.5 text-ink-3" data-offline>
              <WifiOff size={11} aria-hidden /> offline
            </span>
          )}
        </p>
      </div>
      <IconBtn
        label={checkedIn ? 'Check-in pagi (sudah diisi)' : 'Check-in pagi (belum diisi)'}
        onClick={onCheckin}
        data={{ 'data-checkin-icon': checkedIn ? 'done' : 'todo' }}
        badge={checkedIn ? <span className={cn(badgeCls, 'bg-ok text-bg')}>✓</span> : <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-bg bg-warn" />}
      >
        <HeartPulse size={18} aria-hidden />
      </IconBtn>
      <IconBtn
        label={`Insight (${insights.length})`}
        onClick={() => setOpen(true)}
        data={{ 'data-insight-icon': String(insights.length) }}
        badge={insights.length > 0 && <span className={cn(badgeCls, warn ? 'bg-warn text-bg' : 'bg-line-strong text-ink')} data-insight-count>{insights.length}</span>}
      >
        <Lightbulb size={18} aria-hidden />
      </IconBtn>
      <IconBtn label="Setelan" href={hrefFor('settings')} data={{ 'data-settings-link': '' }}>
        <Settings size={18} aria-hidden />
      </IconBtn>
      <BottomSheet open={open} title={`Insight utama${insights.length ? ` (${insights.length})` : ''}`} onClose={() => setOpen(false)}>
        <div data-insight-sheet>
          <InsightList insights={insights} hasRuns={hasRuns} />
        </div>
      </BottomSheet>
    </header>
  )
}

// ---------- Kesiapan pagi ----------

function fmtValue(m: ReadinessMetric) {
  if (m.value === null) return '—'
  return m.key === 'sleep' ? formatSleep(m.value) : String(Math.round(m.value))
}
function fmtDelta(m: ReadinessMetric) {
  if (m.delta === null) return null
  const up = m.delta > 0
  const arrow = m.delta === 0 ? '±' : up ? '↑' : '↓'
  if (m.key === 'sleep') {
    const min = Math.round(Math.abs(m.delta) * 60)
    return min === 0 ? '±0' : `${arrow}${min}m`
  }
  if (m.key === 'hrv') return m.deltaPct === null || m.deltaPct === 0 ? '±0' : `${arrow}${Math.abs(Math.round(m.deltaPct))}%`
  return m.delta === 0 ? '±0' : `${arrow}${Math.abs(Math.round(m.delta))}`
}
const STATUS_TONE = { ok: 'text-ok', warn: 'text-warn', info: 'text-ink-3' } as const
const STATUS_DOT = { ok: 'bg-ok', warn: 'bg-warn', info: 'bg-line-strong' } as const

/** Ringkasan kesiapan pagi: angka apa adanya + arah vs rata-rata 7 hari. Tanpa skor gabungan. */
export function ReadinessCard({ r, onOpen }: { r: ReadinessSummary; onOpen: () => void }) {
  if (!r.hasMorning) {
    return (
      <section className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2.5" data-home-readiness="todo">
        <HeartPulse size={16} className="shrink-0 text-ink-3" aria-hidden />
        <p className="min-w-0 flex-1 text-xs text-ink-2">{r.checkin ? 'Check-in hari ini tanpa angka pagi (HRV/RHR/tidur).' : 'Kesiapan pagi belum diisi — salin angka dari Zepp, ±15 detik.'}</p>
        <button type="button" onClick={onOpen} className="h-8 shrink-0 rounded-lg bg-volt px-3 text-xs font-semibold text-volt-ink" data-checkin-open>
          Isi
        </button>
      </section>
    )
  }
  const time = r.checkin ? new Date(r.checkin.updatedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : ''
  return (
    <section className="rounded-2xl border border-line bg-surface px-3 py-2.5" data-home-readiness="done">
      <button type="button" onClick={onOpen} className="block w-full text-left" aria-label="Ubah check-in pagi">
        <header className="mb-1.5 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[12px] font-medium uppercase tracking-wide text-ink-2">
            <HeartPulse size={14} aria-hidden />
            Kesiapan pagi{time ? ` · ${time}` : ''}
          </h2>
          <span className="text-[10px] text-ink-3">vs rata-rata 7 hari</span>
        </header>
        <div className="grid grid-cols-5 gap-1">
          {r.metrics.map((m) => {
            const d = fmtDelta(m)
            return (
              <div key={m.key} className="rounded-lg bg-surface-2 px-0.5 py-1 text-center" data-readiness={m.key} data-unusual={m.unusual ? '1' : '0'}>
                <p className="truncate text-[9.5px] text-ink-3">{m.label}</p>
                <p className="text-[13px] font-semibold tabular-nums leading-tight text-ink">{fmtValue(m)}</p>
                <p className={cn('text-[10px] tabular-nums leading-tight', m.unusual ? 'text-warn' : 'text-ink-3')}>{d ?? '\u00a0'}</p>
              </div>
            )
          })}
        </div>
      </button>
      {r.status && (
        <p className={cn('mt-1.5 flex items-start gap-1.5 text-[11px] leading-snug', STATUS_TONE[r.status.tone])} data-readiness-status={r.status.tone} data-confidence={r.status.confidence}>
          <span className={cn('mt-1 size-1.5 shrink-0 rounded-full', STATUS_DOT[r.status.tone])} aria-hidden />
          <span>
            {r.status.text}
            {r.status.confidence !== 'low' && <span className="text-ink-3"> · keyakinan {CONFIDENCE_LABEL[r.status.confidence].toLowerCase()}</span>}
          </span>
        </p>
      )}
    </section>
  )
}

// ---------- Prediksi 4 jarak ----------

const CONF_DOT: Record<Confidence, string> = { high: 'bg-ok', medium: 'bg-warn', low: 'bg-none' }
const short = (s: number) => formatRaceTime(s)

export function RaceTilesCard({ tiles }: { tiles: RaceTile[] }) {
  return (
    <Card
      title="Prediksi waktu lomba"
      icon={<Timer size={14} aria-hidden />}
      action={
        <a href={hrefFor('runs', 'progress')} className="text-xs font-medium text-volt">
          Detail
        </a>
      }
    >
      <div className="grid grid-cols-4 gap-1.5" data-race-tiles title="Titik = keyakinan (hijau tinggi · kuning sedang · abu rendah). 21K/42K terbuka setelah long run cukup panjang dalam 8 minggu.">
        {tiles.map((t) => (
          <div
            key={t.key}
            data-tile={t.key}
            data-locked={t.locked ? '1' : '0'}
            data-next={t.next ? '1' : '0'}
            className={cn('min-w-0 rounded-xl border px-1.5 py-1.5', t.locked ? 'border-dashed border-line-strong bg-bg/40' : t.next ? 'border-volt/50 bg-volt/5' : 'border-transparent bg-surface-2')}
          >
            <p className={cn('flex items-center justify-between text-[11px] font-semibold', t.locked ? 'text-ink-3/70' : 'text-ink-2')}>
              {t.key}
              {t.locked ? <Lock size={11} aria-label="Terkunci" /> : t.confidence && <span className={cn('size-1.5 rounded-full', CONF_DOT[t.confidence])} title={`Keyakinan ${CONFIDENCE_LABEL[t.confidence].toLowerCase()}`} data-tile-confidence={t.confidence} />}
            </p>
            <p className={cn('truncate text-[15px] font-semibold tabular-nums leading-snug', t.locked || t.timeSec === null ? 'text-ink-3/70' : 'text-ink')} data-tile-time>
              {t.timeSec !== null ? short(t.timeSec) : '—'}
            </p>
            <p className="truncate text-[9.5px] leading-tight text-ink-3" data-tile-sub>
              {t.locked
                ? `long run ≥${t.unlockKm}km`
                : t.range
                  ? t.target === 'within' || t.target === 'ahead'
                    ? '✓ sesuai target'
                    : t.target === 'behind'
                      ? 'di bawah target'
                      : `${short(t.range[0])}–${short(t.range[1])}`
                  : 'butuh lari ≥ 3 km'}
            </p>
          </div>
        ))}
      </div>
    </Card>
  )
}

// ---------- Kalender titik ----------

export const DOT_COLOR: Record<DotKind, string> = { run: 'var(--color-ok)', badminton: 'var(--color-badminton)', strength: 'var(--color-bad)' }
export const DOT_LABEL: Record<DotKind, string> = { run: 'Lari', badminton: 'Badminton', strength: 'Strength' }
export const MARK_LABEL: Record<DayMark, string> = { hard: 'Keras', big: 'Beban besar' }
const fill = (k: DotKind[]) => (k.length === 1 ? DOT_COLOR[k[0]!] : `conic-gradient(${k.map((x, i) => `${DOT_COLOR[x]} ${(i * 100) / k.length}% ${((i + 1) * 100) / k.length}%`).join(',')})`)

/** "7 lari · 3 keras · 1 bdm" — jenis bernilai 0 tidak ditulis (kecuali lari) agar legenda tetap satu baris. */
export function calCounts(cal: { counts: Record<DotKind, number>; marks: Record<DayMark, number> }): string {
  const parts = [`${cal.counts.run} lari`]
  if (cal.marks.hard) parts.push(`${cal.marks.hard} keras`)
  if (cal.marks.big) parts.push(`${cal.marks.big} beban`)
  if (cal.counts.badminton) parts.push(`${cal.counts.badminton} bdm`)
  if (cal.counts.strength) parts.push(`${cal.counts.strength} str`)
  return parts.join(' · ')
}

export function DotCalendarCard({ input, today, onDay }: { input: CalendarInput; today: string; onDay: (date: string) => void }) {
  const [ym, setYm] = useState(today.slice(0, 7))
  const cal = monthCalendar(ym, input, today)
  const label = `${MONTH[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`
  const nav = (n: number, l: string) => (
    <button type="button" aria-label={l} onClick={() => setYm(shiftMonth(ym, n))} className="grid size-7 place-items-center rounded-lg text-ink-2" data-cal-nav={n}>
      {n < 0 ? <ChevronLeft size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
    </button>
  )
  return (
    <Card title={label} action={<span className="-my-1 flex">{nav(-1, 'Bulan sebelumnya')}{nav(1, 'Bulan berikutnya')}</span>}>
      <div className="grid grid-cols-7 justify-items-center gap-y-0.5" data-calendar={ym}>
        {['S', 'S', 'R', 'K', 'J', 'S', 'M'].map((d, i) => (
          <span key={i} className="text-[9px] text-ink-3">
            {d}
          </span>
        ))}
        {Array.from({ length: cal.lead }, (_, i) => (
          <span key={`l${i}`} />
        ))}
        {cal.days.map((d) => {
          const has = d.kinds.length > 0
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => onDay(d.date)}
              aria-label={`${formatDate(d.date)}: ${has ? d.kinds.map((k) => DOT_LABEL[k]).join(' + ') : d.planned ? 'ada rencana' : 'kosong'}${d.mark ? ` · ${MARK_LABEL[d.mark].toLowerCase()}` : ''}`}
              className="grid h-6 w-9 place-items-center"
              data-day={d.date}
              data-kinds={d.kinds.join(',')}
              data-planned={d.planned ? '1' : '0'}
              data-mark={d.mark ?? undefined}
            >
              <span
                className={cn(
                  'size-[15px] rounded-full',
                  has ? '' : d.planned ? 'border-[1.5px] border-ink-3' : d.future ? 'border-[1.5px] border-dashed border-line-strong' : 'bg-surface-2',
                  d.mark === 'hard' && 'outline-2 outline-offset-[1.5px] outline-low',
                  d.mark === 'big' && 'outline-[1.5px] outline-offset-[1.5px] outline-dashed outline-low',
                  d.today && 'ring-[1.5px] ring-volt ring-offset-[4px] ring-offset-surface',
                )}
                style={has ? { background: fill(d.kinds) } : undefined}
                data-today={d.today ? '1' : undefined}
              />
            </button>
          )
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-ink-2">
        {(['run', 'badminton', 'strength'] as DotKind[]).map((k) => (
          <span key={k} className="flex items-center gap-1">
            <i className="size-2 rounded-full" style={{ background: DOT_COLOR[k] }} />
            {DOT_LABEL[k]}
          </span>
        ))}
        <span className="flex items-center gap-1">
          <i className="size-2 rounded-full border border-ink-3" />
          Rencana
        </span>
        {cal.marks.hard > 0 && (<span className="flex items-center gap-1" data-legend="hard" title="Tempo/interval/lomba, ≥ 20 menit di Z4–Z5, atau HR rata-rata Z4+">
          <i className="size-2 rounded-full outline-[1.5px] outline-offset-1 outline-low" style={{ background: DOT_COLOR.run }} />
          Keras
        </span>)}
        {cal.marks.big > 0 && (<span className="flex items-center gap-1" data-legend="big" title="Beban hari itu ≥ 1,5× rata-rata hari lari 28 hari sebelumnya">
          <i className="size-2 rounded-full outline-1 outline-offset-1 outline-dashed outline-low" style={{ background: DOT_COLOR.run }} />
          Beban
        </span>)}
        <span className="ml-auto text-ink-3" data-cal-counts>
          {calCounts(cal)}
        </span>
      </div>
    </Card>
  )
}
