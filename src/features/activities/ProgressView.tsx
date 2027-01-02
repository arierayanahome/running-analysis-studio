import { isIos } from '../../modules/pwa/storage'
import { Activity, ArrowLeft, CalendarDays, CalendarRange, ChartColumn, ChartLine, ChartPie, ChevronLeft, ChevronRight, Crosshair, FileText, Gauge, HeartPulse, Map as MapIcon, Repeat, Scale, Smartphone, Target, Thermometer, Timer, TrendingUp, TriangleAlert, Trophy } from 'lucide-react'
import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { formatRaceTime } from '../../modules/insights'
import { CONFIDENCE_LABEL } from '../../modules/streams'
import { formatPace } from '../../modules/journal'
import type { FitnessSummary } from '../../modules/training'
import { useWidgetLine } from '../widget/SendToWidget'
import { useToday } from '../../lib/today'
import { useLiveQuery } from '../../modules/storage'
import { loadRacePrediction } from './racePrediction'
import { WidgetCard } from '../widget/WidgetCard'
import { RaceWidgetCard } from '../widget/RaceWidgetCard'
import { WeeklyPanel } from '../home/WeeklySummary'
import { LoadPanel } from '../load/LoadPanel'
import { CheckinTrendCard } from '../checkin/CheckinTrendCard'
import { IntensityPanel, PhysioPanel } from '../physio/PhysioPanel'
import { WeeklyFitnessCard } from '../physio/WeeklyFitnessCard'
import { HeatEffectCard } from '../physio/HeatEffectCard'
import { MonthlyCard } from './MonthlyCard'
import { RaporCard } from '../rapor/RaporCard'
import { RekapCard } from '../rekap/RekapCard'
import { ChallengeManager } from '../tantangan/ChallengeManager'
import { PredictionPanel } from './PredictionPanel'
import { RecordsCard } from './RecordsCard'
import { TargetTrendCard } from './TargetTrendCard'
import { WeeklyChart } from './WeeklyChart'
import { TrainingMapSection } from '../trainingmap/TrainingMapSection'

const ProgressCard = lazy(() => import('./ProgressCard'))

const km = (v: number | null, d = 1) => (v === null ? '—' : `${v.toLocaleString('id-ID', { maximumFractionDigits: d })} km`)
const n1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })

/** Bagian detail Progres (urutan tampil = urutan menu). id dipakai tautan #runs/progress/<id>. */
export const PROGRESS_SECTIONS = ['rekap', 'tantangan', 'rapor', 'widget', 'peta', 'volume', 'habit', 'weekly', 'monthly', 'load', 'physio', 'checkin', 'intensity', 'panas', 'target', 'prediction', 'trend', 'best'] as const
export type ProgressSection = (typeof PROGRESS_SECTIONS)[number]

/** Paket D: 4 kelompok menu Progres */
const GROUPS: { title: string; ids: ProgressSection[] }[] = [
  // 14U: tab Progres dibuka dengan performa; berbagi & tantangan di paling bawah
  { title: 'Performa', ids: ['prediction', 'trend', 'best', 'target'] },
  { title: 'Fisiologi & beban', ids: ['load', 'physio', 'checkin', 'intensity', 'panas'] },
  { title: 'Volume & kebiasaan', ids: ['volume', 'habit', 'peta', 'weekly', 'monthly'] },
  { title: 'Bagikan & target', ids: ['rapor', 'rekap', 'tantangan', 'widget'] },
]

interface SectionItem {
  id: ProgressSection
  label: string
  /** keterangan singkat di ubin menu */
  short: string
  icon: ReactNode
  body: ReactNode
  show?: boolean
}

/**
 * Lari › Progres. Paket D: 4 angka utama + menu ubin per kelompok (#runs/progress);
 * tiap bagian punya halaman sendiri (#runs/progress/<bagian>) dengan "← Progres" dan ‹ › ke bagian sebelum/berikutnya.
 */
export function ProgressView({ summary, hasStreams, section }: { summary: FitnessSummary; hasStreams: boolean; section?: string }) {
  const ic = (I: typeof Gauge) => <I size={16} aria-hidden />
  const items: SectionItem[] = [
    { id: 'rekap', label: 'Rekap tahunan', short: 'Story tahunan', icon: ic(CalendarRange), body: <RekapCard /> },
    { id: 'tantangan', label: 'Tantangan bulanan', short: 'Target pribadi', icon: ic(Target), body: <ChallengeManager /> },
    { id: 'rapor', label: 'Rapor bulanan', short: 'Bisa dibagikan', icon: ic(FileText), body: <RaporCard /> },
    { id: 'widget', label: 'Widget Android', short: 'Progres & lomba', icon: ic(Smartphone), show: !isIos(), body: (
        <div className="space-y-3">
          <WidgetCard />
          <RaceWidgetCard />
        </div>
      ) },
    { id: 'peta', label: 'Peta latihan', short: '12 minggu', icon: ic(MapIcon), body: <TrainingMapSection /> },
    { id: 'volume', label: 'Volume mingguan', short: 'Km per minggu', icon: ic(ChartColumn), body: <VolumeCard s={summary} /> },
    { id: 'habit', label: 'Kebiasaan lari', short: 'Lari & pace tipikal', icon: ic(Repeat), body: <FitnessCard s={summary} /> },
    { id: 'weekly', label: 'Ringkasan per minggu', short: 'Minggu lalu', icon: ic(CalendarDays), body: <WeeklyPanel /> },
    { id: 'monthly', label: 'Laporan bulanan', short: 'Km, HR, catatan', icon: ic(ChartLine), body: <MonthlyCard /> },
    { id: 'load', label: 'Beban latihan', short: 'Akut vs kronis', icon: ic(Scale), body: <LoadPanel /> },
    { id: 'physio', label: 'Profil fisiologis', short: 'VO2max, ambang, zona', icon: ic(HeartPulse), body: <PhysioPanel /> },
    { id: 'checkin', label: 'Tren check-in pagi', short: 'HRV, RHR, tidur', icon: ic(Activity), body: <CheckinTrendCard /> },
    { id: 'intensity', label: 'Distribusi intensitas', short: 'Porsi per zona HR', icon: ic(ChartPie), body: <IntensityPanel /> },
    { id: 'panas', label: 'Pengaruh panas', short: 'Pace di hari panas', icon: ic(Thermometer), body: <HeatEffectCard /> },
    { id: 'target', label: 'Target vs real', short: 'HR & pace vs jadwal', icon: ic(Crosshair), body: <TargetTrendCard /> },
    { id: 'prediction', label: 'Prediksi waktu lomba', short: '5K/10K/21K', icon: ic(Timer), body: <PredictionPanel /> },
    {
      id: 'trend',
      label: 'Tren efisiensi',
      short: 'Pace di HR sama',
      icon: ic(TrendingUp),
      body: hasStreams ? (
        <Suspense fallback={<p className="py-6 text-center text-sm text-ink-3">Memuat…</p>}>
          <ProgressCard />
        </Suspense>
      ) : (
        <Card title="Tren progres">
          <p className="text-sm text-ink-2">Import file GPX per lari (mis. dari Zepp) untuk melihat pace di HR yang sama, HR di pace yang sama, decoupling, cadence, dan segmen tercepat.</p>
        </Card>
      ),
    },
    // Paket L: "Lari tercepat per jarak (12 minggu)" diganti Rekor pribadi sepanjang waktu
    { id: 'best', label: 'Rekor pribadi', short: '1K–10K', icon: ic(Trophy), body: <RecordsCard /> },
  ]
  // ‹ › mengikuti urutan menu (14U)
  const order = GROUPS.flatMap((g) => g.ids)
  const shown = items.filter((i) => i.show !== false).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  const cur = shown.find((i) => i.id === section) ?? null
  useEffect(() => {
    if (cur) window.scrollTo({ top: 0 })
  }, [cur])

  if (cur) {
    const g = GROUPS.find((x) => x.ids.includes(cur.id))!
    const gi = g.ids.filter((id) => shown.some((i) => i.id === id))
    const idx = shown.indexOf(cur)
    const prev = shown[idx - 1] ?? null
    const next = shown[idx + 1] ?? null
    const nav = 'grid size-9 place-items-center rounded-xl border border-line text-ink-2'
    return (
      <div className="space-y-3" data-progress-detail={cur.id}>
        <div className="flex items-center justify-between">
          <a href={hrefFor('runs', 'progress')} className="inline-flex items-center gap-1 text-sm font-medium text-volt" data-progress-back>
            <ArrowLeft size={15} aria-hidden /> Progres
          </a>
          <div className="flex gap-1.5">
            {prev ? (
              <a href={hrefFor('runs', 'progress', prev.id)} aria-label={`Sebelumnya: ${prev.label}`} className={nav} data-progress-prev={prev.id}>
                <ChevronLeft size={16} aria-hidden />
              </a>
            ) : (
              <span className={cn(nav, 'opacity-30')} aria-hidden>
                <ChevronLeft size={16} />
              </span>
            )}
            {next ? (
              <a href={hrefFor('runs', 'progress', next.id)} aria-label={`Berikutnya: ${next.label}`} className={nav} data-progress-next={next.id}>
                <ChevronRight size={16} aria-hidden />
              </a>
            ) : (
              <span className={cn(nav, 'opacity-30')} aria-hidden>
                <ChevronRight size={16} />
              </span>
            )}
          </div>
        </div>
        <div>
          <h2 className="text-xl font-bold text-ink" data-progress-title>
            {cur.label}
          </h2>
          <p className="text-xs text-ink-3">
            {g.title} · {gi.indexOf(cur.id) + 1} dari {gi.length}
          </p>
        </div>
        {/* data-fold/data-open dipertahankan: tautan & tes lama yang mencari bagian yang terbuka tetap berlaku */}
        <div data-fold={cur.id} data-open="true">
          {cur.body}
        </div>
      </div>
    )
  }

  return (
    <>
      <WeeklyFitnessCard />
      <KeyNumbers summary={summary} />
      <div className="space-y-3" data-progress-menu>
        {GROUPS.map((g) => {
          const its = g.ids.map((id) => shown.find((i) => i.id === id)).filter((i): i is SectionItem => !!i)
          return (
            <section key={g.title} aria-label={g.title} data-progress-group={g.title}>
              <h2 className="mb-2 px-0.5 text-[11px] font-medium uppercase tracking-wider text-ink-3">{g.title}</h2>
              <div className="grid grid-cols-2 gap-2">
                {its.map((i) => (
                  <a key={i.id} href={hrefFor('runs', 'progress', i.id)} className="flex min-h-[58px] items-center gap-2.5 rounded-2xl border border-line bg-surface px-2.5 py-2 active:bg-surface-2" data-progress-tile={i.id}>
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-volt/10 text-volt">{i.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 block text-[13px] font-medium leading-tight text-ink">{i.label}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-3">{i.short}</span>
                    </span>
                  </a>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </>
  )
}

// ---------- 4 angka utama ----------

function Tile({ label, value, sub, delta, good, data, extra }: { label: string; value: string; sub?: string; delta?: string | null; good?: boolean | null; data: string; extra?: Record<string, string> }) {
  return (
    <div className="min-w-0 rounded-xl bg-surface-2 p-3" data-key-number={data} {...extra}>
      <p className="truncate text-xs text-ink-3">{label}</p>
      <p className={cn('mt-0.5 font-semibold tabular-nums text-ink', value.length > 9 ? 'text-base' : 'text-lg')}>{value}</p>
      {delta && <p className={cn('text-[11px] tabular-nums', good === null || good === undefined ? 'text-ink-2' : good ? 'text-ok' : 'text-warn')}>{delta}</p>}
      {sub && <p className="text-[11px] text-ink-3">{sub}</p>}
    </div>
  )
}

/** Selisih vs akhir bulan lalu. lowerBetter: pace & waktu — angka turun = membaik. */
function diff(now: number | null, prev: number | null, fmt: (v: number) => string, lowerBetter = false): { text: string | null; good: boolean | null } {
  if (now === null || prev === null) return { text: null, good: null }
  const d = now - prev
  if (Math.abs(d) < 1e-9) return { text: 'sama dgn bulan lalu', good: null }
  return { text: `${d > 0 ? '+' : '−'}${fmt(Math.abs(d))} vs bulan lalu`, good: lowerBetter ? d < 0 : d > 0 }
}

function KeyNumbers({ summary }: { summary: FitnessSummary }) {
  const { s } = useWidgetLine()
  const vo2 = s?.vo2.now !== null && s?.vo2.now !== undefined ? { label: 'VO2max (HR)', now: s.vo2.now, prev: s.vo2.prev } : s?.vdot.now != null ? { label: 'VDOT', now: s.vdot.now, prev: s.vdot.prev } : null
  const vo2d = vo2 ? diff(vo2.now, vo2.prev, n1) : null
  const lt = s ? diff(s.lt.pace, s.lt.prevPace, (v) => `${Math.round(v)} dtk/km`, true) : null
  const today = useToday()
  const rq = useLiveQuery(() => loadRacePrediction(today), [today])
  const rp = rq.status === 'ready' ? rq.data : null
  const pr = rp?.prediction.range ?? null
  const predLabel = `Prediksi ${rp?.raceName ?? `${(rp?.prediction.distanceKm ?? 10).toLocaleString('id-ID')}K`}`
  const ch = summary.change4Pct
  return (
    <Card title="Ringkasan progres" icon={<Gauge size={14} aria-hidden />}>
      <div className="grid grid-cols-2 gap-2" data-key-numbers>
        <Tile data="vo2" label={vo2?.label ?? 'VO2max'} value={vo2 ? n1(vo2.now) : '—'} delta={vo2d?.text} good={vo2d?.good} sub={vo2 ? undefined : 'butuh lari 12–150 menit'} />
        <Tile data="lt" label="Pace ambang" value={s?.lt.pace ? `${formatPace(s.lt.pace)} /km` : '—'} delta={lt?.text} good={lt?.good} sub={s?.lt.pace ? `${s.lt.src === 'jam' ? 'dari jam' : 'dari pace lari'}${s.lt.hr ? ` · LTHR ${s.lt.hr} bpm` : ''}` : s?.lt.hr ? `LTHR ${s.lt.hr} bpm` : undefined} />
        <Tile
          data="pred"
          label={predLabel}
          value={pr ? `${formatRaceTime(pr[0])}–${formatRaceTime(pr[1])}` : '—'}
          delta={rp?.target ? (rp.target.status === 'behind' ? 'di belakang target' : 'sesuai/di depan target') : null}
          good={rp?.target ? rp.target.status !== 'behind' : null}
          sub={pr ? `keyakinan ${CONFIDENCE_LABEL[rp!.prediction.confidence].toLowerCase()}` : 'butuh lari cepat 6 minggu terakhir'}
          extra={{ 'data-confidence': rp?.prediction.confidence ?? 'none', ...(rp?.target ? { 'data-prediction-target': rp.target.status } : {}) }}
        />
        <Tile
          data="volume"
          label="Volume / minggu"
          sub="rata-rata 4 minggu"
          value={km(summary.avg4Km)}
          delta={ch === null ? null : ch === 0 ? 'sama dgn 4 minggu sebelumnya' : `${ch > 0 ? '+' : '−'}${Math.abs(ch)}% vs 4 minggu sebelumnya`}
          good={null}
        />
      </div>
      <p className="mt-2 text-[11px] text-ink-3">Estimasi dari data lari di HP ini — bukan hasil tes lab. Ketuk menu di bawah untuk detail & tingkat keyakinan.</p>
    </Card>
  )
}

// ---------- kartu detail (dipindah dari Ringkasan/Progres lama) ----------

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <p className="text-xs text-ink-3">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums text-ink">{value}</p>
      {hint && <p className="text-xs text-ink-2">{hint}</p>}
    </div>
  )
}

function FitnessCard({ s }: { s: FitnessSummary }) {
  return (
    <Card title="Kebiasaan lari" icon={<Gauge size={14} aria-hidden />}>
      <div data-fitness className="grid grid-cols-2 gap-2">
        <Stat label="Rata-rata / minggu (4 minggu)" value={km(s.avg4Km)} hint={s.avg8Km !== null ? `8 minggu: ${km(s.avg8Km)}` : undefined} />
        <Stat label="Lari / minggu (4 minggu)" value={s.runsPerWeek4 === null ? '—' : `${s.runsPerWeek4.toLocaleString('id-ID')}×`} hint={s.activeWeeks8 !== null ? `${s.activeWeeks8} dari 8 minggu ada lari` : undefined} />
        <Stat label="Terpanjang (8 minggu)" value={km(s.longest8?.km ?? null)} hint={s.longest8 ? formatDate(s.longest8.date) : undefined} />
        <Stat label="Pace tipikal (8 minggu)" value={s.typicalPaceSec === null ? '—' : `${formatPace(s.typicalPaceSec)} /km`} hint={s.typicalPaceSec !== null ? `median ${s.typicalPaceRuns} lari ≥ 3 km` : undefined} />
      </div>
      {s.notes.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {s.notes.map((n) => (
            <li key={n} className="flex gap-2 text-xs text-warn">
              <TriangleAlert size={13} className="mt-0.5 shrink-0" aria-hidden /> {n}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-ink-3">Gambaran volume & kebiasaan dari ringkasan aktivitas — bukan penilaian kebugaran.</p>
    </Card>
  )
}

function VolumeCard({ s }: { s: FitnessSummary }) {
  return (
    <Card title="Volume mingguan" icon={<Gauge size={14} aria-hidden />}>
      {s.change4Pct !== null && (
        <p className="mb-3 text-xs text-ink-2">
          Volume 4 minggu terakhir {s.change4Pct === 0 ? 'sama dengan' : `${Math.abs(s.change4Pct)}% ${s.change4Pct > 0 ? 'lebih tinggi' : 'lebih rendah'} dari`} 4 minggu sebelumnya.
        </p>
      )}
      <WeeklyChart weeks={s.weeks} current={s.thisWeek} />
      <p className="mt-3 text-xs text-ink-3">HR tersedia di {s.hrCoveragePct ?? 0}% lari 8 minggu terakhir.</p>
    </Card>
  )
}

