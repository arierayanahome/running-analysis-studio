import { ChevronDown, Gauge, ListOrdered, TriangleAlert } from 'lucide-react'
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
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
import { WeeklyPanel } from '../home/WeeklySummary'
import { LoadPanel } from '../load/LoadPanel'
import { IntensityPanel, PhysioPanel } from '../physio/PhysioPanel'
import { MonthlyCard } from './MonthlyCard'
import { RaporCard } from '../rapor/RaporCard'
import { RekapCard } from '../rekap/RekapCard'
import { ChallengeManager } from '../tantangan/ChallengeManager'
import { PredictionPanel } from './PredictionPanel'
import { TargetTrendCard } from './TargetTrendCard'
import { WeeklyChart } from './WeeklyChart'

const ProgressCard = lazy(() => import('./ProgressCard'))

const km = (v: number | null, d = 1) => (v === null ? '—' : `${v.toLocaleString('id-ID', { maximumFractionDigits: d })} km`)
const n1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const dur = (sec: number) => {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.round(sec % 60)
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

/** Bagian detail Progres (urutan tampil). id dipakai tautan #runs/progress/<id>. */
export const PROGRESS_SECTIONS = ['rekap', 'tantangan', 'rapor', 'monthly', 'load', 'physio', 'prediction', 'intensity', 'trend', 'target', 'best', 'volume', 'habit', 'weekly', 'widget'] as const
export type ProgressSection = (typeof PROGRESS_SECTIONS)[number]
const OPEN_KEY = 'rt40-progress-open'

function readOpen(): ProgressSection[] {
  try {
    const v = JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((x): x is ProgressSection => (PROGRESS_SECTIONS as readonly string[]).includes(x)) : []
  } catch {
    return []
  }
}

/**
 * Lari › Progres (11B): 4 angka utama di atas, kartu detail terlipat di bawahnya.
 * Kartu yang dibuka diingat (localStorage). #runs/progress/<bagian> membuka bagian itu & menggulir ke sana.
 */
export function ProgressView({ summary, hasStreams, section }: { summary: FitnessSummary; hasStreams: boolean; section?: string }) {
  const [open, setOpen] = useState<ProgressSection[]>(() => {
    const o = readOpen()
    return section && (PROGRESS_SECTIONS as readonly string[]).includes(section) && !o.includes(section as ProgressSection) ? [...o, section as ProgressSection] : o
  })
  useEffect(() => {
    try {
      localStorage.setItem(OPEN_KEY, JSON.stringify(open))
    } catch {
      /* penyimpanan penuh/diblokir: tidak apa, hanya tidak diingat */
    }
  }, [open])
  useEffect(() => {
    if (!section) return
    const t = setTimeout(() => document.querySelector(`[data-fold="${section}"]`)?.scrollIntoView({ block: 'start' }), 150)
    return () => clearTimeout(t)
  }, [section])
  const toggle = (id: ProgressSection) => setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]))

  const items: { id: ProgressSection; label: string; hint: string; body: ReactNode; show?: boolean }[] = [
    { id: 'rekap', label: 'Rekap tahunan', hint: 'Satu tahun lari, bisa dibagikan sebagai Story', body: <RekapCard /> },
    { id: 'tantangan', label: 'Tantangan bulanan', hint: 'Target pribadi bulan ini, progres otomatis', body: <ChallengeManager /> },
    { id: 'rapor', label: 'Rapor bulanan', hint: 'Satu bulan dalam satu halaman, bisa dibagikan', body: <RaporCard /> },
    { id: 'monthly', label: 'Laporan bulanan', hint: 'Km, HR, & catatan per bulan', body: <MonthlyCard /> },
    { id: 'load', label: 'Beban latihan', hint: 'Akut vs kronis, lonjakan volume', body: <LoadPanel /> },
    { id: 'physio', label: 'Profil fisiologis', hint: 'VO2max, ambang laktat, zona HR', body: <PhysioPanel /> },
    { id: 'prediction', label: 'Prediksi waktu lomba', hint: 'Lomba berikutnya + 5K/10K/21K', body: <PredictionPanel /> },
    { id: 'intensity', label: 'Distribusi intensitas', hint: 'Porsi waktu per zona HR', body: <IntensityPanel /> },
    {
      id: 'trend',
      label: 'Tren efisiensi',
      hint: 'Pace di HR sama, decoupling, cadence',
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
    { id: 'target', label: 'Target vs real', hint: 'HR & pace easy/long per minggu vs target jadwal', body: <TargetTrendCard /> },
    { id: 'best', label: 'Lari tercepat per jarak', hint: '12 minggu terakhir', body: <BestCard s={summary} />, show: summary.best.length > 0 },
    { id: 'volume', label: 'Volume mingguan', hint: 'Grafik km per minggu', body: <VolumeCard s={summary} /> },
    { id: 'habit', label: 'Kebiasaan lari', hint: 'Lari per minggu, terpanjang, pace tipikal', body: <FitnessCard s={summary} /> },
    { id: 'weekly', label: 'Ringkasan per minggu', hint: 'Tinjau minggu-minggu yang sudah lewat', body: <WeeklyPanel /> },
    { id: 'widget', label: 'Widget Android', hint: 'Kirim ringkasan ke layar utama', body: <WidgetCard /> },
  ]

  return (
    <>
      <KeyNumbers summary={summary} />
      <div className="space-y-2" data-progress-folds>
        {items
          .filter((i) => i.show !== false)
          .map((i) => {
            const isOpen = open.includes(i.id)
            return (
              <div key={i.id} data-fold={i.id} data-open={isOpen ? 'true' : 'false'} className="scroll-mt-20">
                <button
                  type="button"
                  onClick={() => toggle(i.id)}
                  aria-expanded={isOpen}
                  className={cn('flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left', isOpen ? 'border-line-strong bg-surface-2' : 'border-line bg-surface')}
                  data-fold-toggle={i.id}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-ink">{i.label}</span>
                    <span className="block truncate text-xs text-ink-3">{i.hint}</span>
                  </span>
                  <ChevronDown size={16} className={cn('shrink-0 text-ink-3 transition-transform', isOpen && 'rotate-180')} aria-hidden />
                </button>
                {isOpen && <div className="mt-2">{i.body}</div>}
              </div>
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
        <Tile data="lt" label="Pace ambang" value={s?.lt.pace ? `${formatPace(s.lt.pace)} /km` : '—'} delta={lt?.text} good={lt?.good} sub={s?.lt.hr ? `LTHR ${s.lt.hr} bpm` : undefined} />
        <Tile
          data="pred"
          label={predLabel}
          value={pr ? `${formatRaceTime(pr[0])}–${formatRaceTime(pr[1])}` : '—'}
          delta={rp?.target ? (rp.target.status === 'behind' ? 'di belakang target' : 'sesuai/di depan target') : null}
          good={rp?.target ? rp.target.status !== 'behind' : null}
          sub={pr ? `keyakinan ${CONFIDENCE_LABEL[rp!.prediction.confidence].toLowerCase()}` : 'butuh lari cepat 6 mg terakhir'}
          extra={{ 'data-confidence': rp?.prediction.confidence ?? 'none', ...(rp?.target ? { 'data-prediction-target': rp.target.status } : {}) }}
        />
        <Tile
          data="volume"
          label="Volume / minggu (4 mg)"
          value={km(summary.avg4Km)}
          delta={ch === null ? null : ch === 0 ? 'sama dgn 4 mg sebelumnya' : `${ch > 0 ? '+' : '−'}${Math.abs(ch)}% vs 4 mg sebelumnya`}
          good={null}
        />
      </div>
      <p className="mt-2 text-[11px] text-ink-3">Estimasi dari data lari di HP ini — bukan hasil tes lab. Buka bagian di bawah untuk detail & tingkat keyakinan.</p>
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
        <Stat label="Rata-rata / minggu (4 mg)" value={km(s.avg4Km)} hint={s.avg8Km !== null ? `8 minggu: ${km(s.avg8Km)}` : undefined} />
        <Stat label="Lari / minggu (4 mg)" value={s.runsPerWeek4 === null ? '—' : `${s.runsPerWeek4.toLocaleString('id-ID')}×`} hint={s.activeWeeks8 !== null ? `${s.activeWeeks8} dari 8 minggu ada lari` : undefined} />
        <Stat label="Terpanjang (8 mg)" value={km(s.longest8?.km ?? null)} hint={s.longest8 ? formatDate(s.longest8.date) : undefined} />
        <Stat label="Pace tipikal (8 mg)" value={s.typicalPaceSec === null ? '—' : `${formatPace(s.typicalPaceSec)} /km`} hint={s.typicalPaceSec !== null ? `median ${s.typicalPaceRuns} lari ≥ 3 km` : undefined} />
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

function BestCard({ s }: { s: FitnessSummary }) {
  if (!s.best.length) return null
  return (
    <Card title="Lari tercepat per jarak (12 minggu)" icon={<ListOrdered size={14} aria-hidden />}>
      <ul data-best className="divide-y divide-line text-sm">
        {s.best.map((b) => (
          <li key={b.label} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="font-medium text-ink">{b.label}</p>
              <p className="text-xs tabular-nums text-ink-2">
                {km(b.distanceKm, 2)} · {dur(b.timeSec)} · {formatDate(b.date)}
              </p>
            </div>
            <span className="shrink-0 text-base font-semibold tabular-nums text-ink">{formatPace(b.paceSec)} /km</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-3">Dari rata-rata seluruh aktivitas yang jaraknya mendekati, bukan segmen terbaik di dalam lari. Rute, cuaca & elevasi tidak diperhitungkan.</p>
    </Card>
  )
}
