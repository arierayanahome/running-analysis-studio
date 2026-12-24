import { appTime } from '../../lib/tz'
import { ChevronLeft, ChevronRight, CircleCheck, RefreshCw, Footprints, HeartPulse, TriangleAlert, Lightbulb, Lock, Settings, Shuttlecock, Timer, WifiOff } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { hrefFor } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { refreshAll, useRefreshedAt } from '../../lib/today'
import { monthCalendar, shiftMonth, type CalendarInput, type DayMark, type DotKind } from '../../modules/calendar'
import { formatSleep } from '../../modules/checkin'
import { formatRaceTime, type Insight, type RaceTile } from '../../modules/insights'
import type { NextUp } from '../../modules/plan'
import type { ReadinessMetric, ReadinessSummary } from '../../modules/readiness'
import { CONFIDENCE_LABEL, type Confidence } from '../../modules/streams'
import { InsightList } from './HomeCards'

const n1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const MONTH = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

function IconBtn({ label, onClick, href, badge, children, data, className }: { label: string; onClick?: () => void; href?: string; badge?: ReactNode; children: ReactNode; data?: Record<string, string>; className?: string }) {
  const cls = cn('relative grid size-11 shrink-0 place-items-center rounded-xl border border-line text-ink-2', className)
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

/** Lebar 3 ikon header (3 × 44 px + 2 × 8 px jarak) — ruang kosong di kanan baris yang berbagi tempat dengan ikon. */
const ICONS_W = 'pr-[148px]'

/**
 * Isi header global. 10J (model A): besar di posisi paling atas — tanggal, lingkaran inisial, sapaan besar, total lari
 * (10K: tanpa chip lomba — sudah ada di kartu Lomba berikutnya) — lalu mengecil jadi satu baris saat discroll (ikon bergeser ke baris ringkas, lihat AppHeader).
 */
/** 10P: muat ulang manual — cek ulang tanggal hari ini + jalankan ulang semua query. */
function RefreshButton() {
  const at = useRefreshedAt()
  const [spin, setSpin] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => {
          refreshAll()
          setSpin(true)
          setTimeout(() => setSpin(false), 700)
        }}
        className="-my-2 grid size-9 shrink-0 place-items-center rounded-full text-ink-3 active:bg-surface-2"
        aria-label="Muat ulang data"
        data-refresh
      >
        <RefreshCw size={14} className={spin ? 'animate-spin' : ''} aria-hidden />
      </button>
      {at !== null && (
        <span className="shrink-0 whitespace-nowrap text-[11px] text-ink-3" title="Terakhir dimuat ulang" data-refreshed-at>
          {appTime(at)}
        </span>
      )}
    </>
  )
}

export function HomeHeader({
  greeting,
  initials,
  dateLabel,
  totals,
  nextUp,
  online,
  checkedIn,
  readiness,
  insights,
  hasRuns,
  onCheckin,
  h1 = true,
  compact = false,
  viewSwitch = null,
}: {
  greeting: string
  initials: string | null
  dateLabel: string
  totals: { days: number; km: number; since: string | null }
  /** 11N: latihan berikutnya dari program; null = tanpa program → total lari */
  nextUp?: NextUp | null
  online: boolean
  checkedIn: boolean
  readiness: ReadinessSummary
  insights: Insight[]
  hasRuns: boolean
  onCheckin: () => void
  /** Sapaan jadi heading level 1 hanya di Beranda; halaman lain punya judul sendiri. */
  h1?: boolean
  /** 11A: di luar Beranda header cukup satu baris tipis (avatar + sapaan + ikon) — halaman punya judul sendiri. */
  compact?: boolean
  /** Paket D: pill Ringkas | Lengkap di baris tanggal (hanya Beranda) */
  viewSwitch?: ReactNode
}) {
  const Greet = h1 ? 'h1' : 'p'
  const [open, setOpen] = useState(false)
  const [ready, setReady] = useState(false)
  const warn = insights.some((i) => i.tone === 'warn')
  const avatar = (size: string) => (
    <span className={cn('grid shrink-0 place-items-center rounded-full bg-volt/10 font-bold text-volt ring-2 ring-volt', size)} aria-hidden>
      {initials ?? <Footprints size={18} />}
    </span>
  )
  const icons = (
    <div className={cn('absolute right-0 flex gap-2 will-change-transform', compact ? 'top-2' : 'top-3')} data-header-icons>
      <ReadinessIcon r={readiness} checkedIn={checkedIn} onOpen={() => (checkedIn ? setReady(true) : onCheckin())} />
      <IconBtn
        label={`Insight (${insights.length})`}
        onClick={() => setOpen(true)}
        data={{ 'data-insight-icon': String(insights.length) }}
        badge={insights.length > 0 && <span className={cn(badgeCls, warn ? 'bg-warn text-bg' : 'bg-line-strong text-ink')} data-insight-count>{insights.length}</span>}
      >
        <Lightbulb size={20} aria-hidden />
      </IconBtn>
      <IconBtn label="Setelan" href={hrefFor('settings')} data={{ 'data-settings-link': '' }}>
        <Settings size={20} aria-hidden />
      </IconBtn>
    </div>
  )
  const sheets = (
    <>
      <BottomSheet open={ready} title="Kesiapan pagi" onClose={() => setReady(false)}>
        <ReadinessDetail
          r={readiness}
          onCheckin={() => {
            setReady(false)
            onCheckin()
          }}
        />
      </BottomSheet>
      <BottomSheet open={open} title={`Insight utama${insights.length ? ` (${insights.length})` : ''}`} onClose={() => setOpen(false)}>
        <div data-insight-sheet>
          <InsightList insights={insights} hasRuns={hasRuns} />
        </div>
      </BottomSheet>
    </>
  )
  if (compact)
    return (
      <div className="relative" data-header-body data-header-thin>
        <div className={cn('flex h-[60px] items-center gap-2.5', ICONS_W)}>
          {avatar('size-9 text-xs')}
          <p className="min-w-0 truncate text-base font-semibold text-ink" data-home-greeting>
            {greeting} 👋
          </p>
          {!online && (
            <span className="inline-flex shrink-0 items-center gap-0.5 text-xs text-ink-3" data-offline>
              <WifiOff size={11} aria-hidden /> offline
            </span>
          )}
        </div>
        {icons}
        {sheets}
      </div>
    )
  return (
    <div className="relative" data-header-body>
      {/* Bentuk besar: tingginya tetap; saat discroll sebagian besar ikut bergulir ke atas & memudar */}
      <div className="pb-3 pt-3" data-header-expanded>
        <div className={cn('flex h-11 items-center gap-1 text-xs tracking-wide text-ink-3', ICONS_W)}>
          <p className="min-w-0 truncate whitespace-nowrap" data-header-date>
            {dateLabel}
          </p>
          <RefreshButton />
          {viewSwitch && <div className="ml-auto pl-1">{viewSwitch}</div>}
        </div>
        <div className="mt-2 flex items-center gap-3">
          {avatar('size-14 text-lg')}
          <div className="min-w-0 flex-1">
            <Greet className="truncate text-[23px] font-bold leading-tight tracking-tight text-ink" data-home-greeting>
              {greeting} 👋
            </Greet>
            <p className="mt-0.5 text-[13px] leading-snug text-ink-2" data-home-totals>
              {nextUp ? (
                <a href={hrefFor('training', 'plan')} data-home-next={nextUp.today}>
                  {nextUp.today === 'done' && <>Hari ini selesai ✓{nextUp.day ? ' · ' : ''}</>}
                  {nextUp.today === 'rest' && nextUp.day && <>Hari ini istirahat · </>}
                  {nextUp.day ? (
                    <>
                      {nextUp.day}:{' '}
                      <b className="font-semibold text-volt" data-next-first>
                        {nextUp.items[0]}
                      </b>
                      {nextUp.items.length > 1 ? ` · ${nextUp.items.slice(1).join(' · ')}` : ''}
                    </>
                  ) : nextUp.today === 'rest' ? (
                    'Program selesai — buat program baru di Latihan'
                  ) : null}
                </a>
              ) : totals.since ? (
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
        </div>
      </div>
      {/* Bentuk ringkas (muncul saat header mengecil) — duplikat visual saja, disembunyikan dari pembaca layar */}
      <div className={cn('pointer-events-none absolute inset-x-0 bottom-0 flex h-[60px] items-center gap-2.5 opacity-0', ICONS_W)} aria-hidden data-header-compact>
        {avatar('size-9 text-xs')}
        <span className="truncate text-base font-semibold text-ink">{greeting} 👋</span>
      </div>
      {icons}
      {sheets}
    </div>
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

export type ReadinessState = 'todo' | 'baseline' | 'ok' | 'warn'

/** Status ikon kesiapan: belum ada angka pagi / baseline belum cukup / semua dalam kisaran biasanya / ada yang beda. */
export function readinessState(r: ReadinessSummary): ReadinessState {
  if (!r.hasMorning) return 'todo'
  if (!r.status || r.status.tone === 'info') return 'baseline'
  return r.status.tone
}

const STATE_LABEL: Record<ReadinessState, string> = {
  todo: 'belum diisi',
  baseline: 'baseline belum cukup',
  ok: 'dalam kisaran biasanya',
  warn: 'ada angka beda dari biasanya',
}

/** Ikon kesiapan pagi di header — bentuk & warna beda per status (tidak bergantung warna saja). Tanpa skor gabungan. */
function ReadinessIcon({ r, checkedIn, onOpen }: { r: ReadinessSummary; checkedIn: boolean; onOpen: () => void }) {
  const st = readinessState(r)
  const data = { 'data-readiness-icon': st, 'data-home-readiness': r.hasMorning ? 'done' : 'todo', 'data-checkin-icon': checkedIn ? 'done' : 'todo' }
  const label = `Kesiapan pagi: ${STATE_LABEL[st]}${checkedIn ? '' : ' — isi check-in'}`
  if (st === 'ok')
    return (
      <IconBtn label={label} onClick={onOpen} data={data} className="border-ok/50 bg-ok/10 text-ok">
        <CircleCheck size={21} aria-hidden />
      </IconBtn>
    )
  if (st === 'warn')
    return (
      <IconBtn label={label} onClick={onOpen} data={data} className="border-warn/60 bg-warn/10 text-warn">
        <TriangleAlert size={21} aria-hidden />
      </IconBtn>
    )
  if (st === 'baseline')
    return (
      <IconBtn label={label} onClick={onOpen} data={data} className="border-dashed border-line-strong">
        <HeartPulse size={20} aria-hidden />
      </IconBtn>
    )
  return (
    <IconBtn label={label} onClick={onOpen} data={data} badge={<span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-bg bg-warn" />}>
      <HeartPulse size={20} aria-hidden />
    </IconBtn>
  )
}

/** Detail kesiapan pagi (popup): angka apa adanya + arah vs rata-rata 7 hari + status aturan terbuka. Tanpa skor gabungan. */
export function ReadinessDetail({ r, onCheckin }: { r: ReadinessSummary; onCheckin: () => void }) {
  const time = r.checkin ? appTime(r.checkin.updatedAt) : ''
  return (
    <div className="space-y-3" data-readiness-sheet={readinessState(r)}>
      {!r.hasMorning ? (
        <p className="text-sm text-ink-2">{r.checkin ? 'Check-in hari ini tanpa angka pagi (HRV/RHR/tidur). Salin dari Zepp, ±15 detik.' : 'Kesiapan pagi belum diisi — salin angka dari Zepp, ±15 detik.'}</p>
      ) : (
        <>
          <p className="flex items-center justify-between text-xs text-ink-3">
            <span>Check-in{time ? ` ${time}` : ''}</span>
            <span>vs rata-rata 7 hari</span>
          </p>
          <div className="grid grid-cols-5 gap-1">
            {r.metrics.map((m) => {
              const d = fmtDelta(m)
              return (
                <div key={m.key} className="rounded-lg bg-surface-2 px-0.5 py-1.5 text-center" data-readiness={m.key} data-unusual={m.unusual ? '1' : '0'}>
                  <p className="truncate text-[10px] text-ink-3">{m.label}</p>
                  <p className="text-sm font-semibold tabular-nums leading-tight text-ink">{fmtValue(m)}</p>
                  <p className={cn('text-[10.5px] tabular-nums leading-tight', m.unusual ? 'text-warn' : 'text-ink-3')}>{d ?? '\u00a0'}</p>
                </div>
              )
            })}
          </div>
          {r.status && (
            <p className={cn('flex items-start gap-1.5 text-xs leading-snug', STATUS_TONE[r.status.tone])} data-readiness-status={r.status.tone} data-confidence={r.status.confidence}>
              <span className={cn('mt-1 size-1.5 shrink-0 rounded-full', STATUS_DOT[r.status.tone])} aria-hidden />
              <span>
                {r.status.text}
                {r.status.confidence !== 'low' && <span className="text-ink-3"> · keyakinan {CONFIDENCE_LABEL[r.status.confidence].toLowerCase()}</span>}
              </span>
            </p>
          )}
          <p className="text-[11px] text-ink-3">Angka apa adanya dari check-in; tanpa skor gabungan. Ikon di Beranda: ✓ hijau = semua dalam kisaran biasanya, ⚠ kuning = ada yang beda, hati garis putus = baseline belum cukup.</p>
        </>
      )}
      <button type="button" onClick={onCheckin} className="h-11 w-full rounded-xl bg-volt text-sm font-medium text-volt-ink" data-checkin-open>
        {r.checkin ? 'Ubah check-in' : 'Isi check-in'}
      </button>
    </div>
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
        <a href={hrefFor('runs', 'progress', 'prediction')} className="text-xs font-medium text-volt">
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
          const bdm = d.kinds.includes('badminton')
          const hard = d.mark === 'hard'
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => onDay(d.date)}
              aria-label={`${formatDate(d.date)}: ${has ? d.kinds.map((k) => DOT_LABEL[k]).join(' + ') : d.planned ? 'ada rencana' : 'kosong'}${hard ? ' · lari keras' : ''}`}
              className="grid h-9 w-10 place-items-center"
              data-day={d.date}
              data-kinds={d.kinds.join(',')}
              data-planned={d.planned ? '1' : '0'}
              data-mark={d.mark ?? undefined}
            >
              <span
                className={cn('grid place-items-center rounded-full p-[2.5px]', hard && 'cal-fire', d.today && 'ring-[1.5px] ring-volt ring-offset-[3px] ring-offset-surface')}
                data-today={d.today ? '1' : undefined}
                data-fire={hard ? '1' : undefined}
              >
                <span
                  className={cn(
                    'relative grid size-[22px] place-items-center rounded-full',
                    has ? '' : d.planned ? 'border-[1.5px] border-ink-3' : d.future ? 'border-[1.5px] border-dashed border-line-strong' : 'bg-surface-2',
                  )}
                  style={has ? { background: fill(d.kinds) } : undefined}
                >
                  {bdm && <Shuttlecock size={13} strokeWidth={2.4} className="text-white drop-shadow-[0_0_1px_rgba(0,0,0,0.9)]" aria-hidden data-shuttle />}
                </span>
              </span>
            </button>
          )
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-ink-2" data-cal-legend>
        {(['run', 'badminton', 'strength'] as DotKind[]).map((k) => (
          <span key={k} className="flex items-center gap-1">
            <i className="grid size-3 place-items-center rounded-full" style={{ background: DOT_COLOR[k] }}>
              {k === 'badminton' && <Shuttlecock size={8} strokeWidth={3} className="text-white" aria-hidden />}
            </i>
            {DOT_LABEL[k]}
          </span>
        ))}
        <span className="flex items-center gap-1">
          <i className="size-3 rounded-full border border-ink-3" />
          Rencana
        </span>
        {cal.marks.hard > 0 && (
          <span className="flex items-center gap-1" data-legend="hard" title="Tempo/interval/lomba, ≥ 20 menit di Z4–Z5, atau HR rata-rata Z4+">
            <i className="cal-fire grid rounded-full p-[1.5px]">
              <i className="block size-2.5 rounded-full" style={{ background: DOT_COLOR.run }} />
            </i>
            Lari keras
          </span>
        )}
        {/* catat badminton manual (pindah dari menu ＋ agar menu ringkas) */}
        <a href={hrefFor('dashboard', 'badminton')} className="ml-auto inline-flex min-h-8 items-center gap-1 rounded-full border border-line px-2.5 text-[11px] font-medium text-ink" data-cal-add-badminton>
          <Shuttlecock size={11} aria-hidden /> Catat badminton
        </a>
      </div>
    </Card>
  )
}
