import { appDate } from '../../lib/tz'
import { CheckSquare, ChevronRight, GitCompareArrows, History, Plus, Square, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { hrefFor, navigate } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { StatusBadge, type Tone } from '../../components/ui/StatusBadge'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { ANALYSIS_STATUS_LABEL, CAMERA_ANGLE_LABEL } from '../../lib/labels'
import { chronological, loadSessionsWithMetrics, type SessionFilter, type SessionWithMetrics } from '../../modules/progress'
import { getDb, useLiveQuery } from '../../modules/storage'
import { HistoryNav, KEY_METRICS, MetricChip, viewOfAngle } from './shared'
import { AiInlineOffer } from '../ai/AiInlineOffer'
import { LatestCompare } from './LatestCompare'
import { RerecordCard } from './RerecordCard'
import { StartSteps } from './StartSteps'

type AngleFilter = 'all' | 'side' | 'frontal'
type RangeFilter = 'all' | '30' | '90' | '365'

const CHIP_SHORT: Record<string, string> = { Simetri: 'Sim', 'Condong samping': 'Condong' }
const STATUS_TONE: Record<string, Tone> = { draft: 'none', processing: 'warn', 'pose-ready': 'volt', completed: 'ok', cancelled: 'none', failed: 'bad' }

// Filter bertahan selama aplikasi terbuka (kembali dari laporan tidak mereset).
/** Pilihan bertahan selama aplikasi terbuka. */
const saved: { angle: AngleFilter; range: RangeFilter } = { angle: 'all', range: 'all' }
const remember = (patch: Partial<typeof saved>) => Object.assign(saved, patch)

function fromDate(range: RangeFilter): string | null {
  if (range === 'all') return null
  return appDate(Date.now() - Number(range) * 86_400_000)
}

export function SessionHistory() {
  const [angle, setAngleState] = useState<AngleFilter>(saved.angle)
  const [range, setRangeState] = useState<RangeFilter>(saved.range)
  const setAngle = (a: AngleFilter) => {
    remember({ angle: a })
    setAngleState(a)
  }
  const setRange = (r: RangeFilter) => {
    remember({ range: r })
    setRangeState(r)
  }
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<string[]>([])

  const filter: SessionFilter = useMemo(() => ({ angle: angle === 'all' ? null : angle, from: fromDate(range) }), [angle, range])
  const q = useLiveQuery(() => loadSessionsWithMetrics(getDb(), filter), [filter])
  const list = q.status === 'ready' ? q.data : []
  const tq = useLiveQuery(() => getDb().sessions.toArray(), [])
  const total = tq.status === 'ready' ? tq.data.length : 0
  const counts = useMemo(() => {
    const all = tq.status === 'ready' ? tq.data : []
    return { side: all.filter((x) => viewOfAngle(x.cameraAngle) === 'side').length, frontal: all.filter((x) => viewOfAngle(x.cameraAngle) === 'frontal').length }
  }, [tq])

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 2 ? [p[1]!, id] : [...p, id]))
  const compare = () => {
    const [a, b] = picked.map((id) => list.find((x) => x.session.id === id)!)
    if (!a || !b) return
    const [older, newer] = chronological(a, b)
    navigate('history', 'compare', older.session.id, newer.session.id)
  }

  return (
    <div className="space-y-3">
      <PageHeader
        title="Analisa video"
        action={
          list.length >= 2 ? (
            <button
              type="button"
              onClick={() => {
                setSelecting((s) => !s)
                setPicked([])
              }}
              className={cn('inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-sm', selecting ? 'border-volt/50 text-volt' : 'border-line text-ink-2')}
            >
              {selecting ? <X size={16} aria-hidden /> : <GitCompareArrows size={16} aria-hidden />}
              {selecting ? 'Batal' : 'Bandingkan'}
            </button>
          ) : undefined
        }
      />
      {/* 14X: tab Sesi | Progres di atas; pengguna baru → kartu 3 langkah + satu tombol */}
      {total > 0 && <HistoryNav active="sessions" />}
      {tq.status === 'ready' && total === 0 && <StartSteps />}
      {tq.status === 'ready' && (
        <a href={hrefFor('analysis')} className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-volt font-semibold text-volt-ink" data-new-analysis>
          <Plus size={18} aria-hidden /> {total === 0 ? 'Pilih video lari' : 'Analisa video baru'}
        </a>
      )}
      {total > 0 && <AiInlineOffer />}
      {total > 0 && <RerecordCard />}
      {total > 0 && <LatestCompare />}

      {total > 1 && (
        <div data-no-swipe className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1" role="group" aria-label="Filter" data-session-filters>
          {(
            [
              ['all', 'Semua', total],
              ['side', 'Samping', counts.side],
              ['frontal', 'Depan/belakang', counts.frontal],
            ] as const
          ).map(([k, label, n]) => (
            <button
              key={k}
              type="button"
              aria-pressed={angle === k}
              onClick={() => setAngle(k)}
              className={cn('h-8 shrink-0 rounded-full border px-3 text-xs', angle === k ? 'border-volt bg-volt font-semibold text-volt-ink' : 'border-line text-ink-2')}
            >
              {label}
              {k !== 'all' && <span className="opacity-70"> · {n}</span>}
            </button>
          ))}
          <label className="sr-only" htmlFor="range-filter">
            Rentang tanggal
          </label>
          <select
            id="range-filter"
            value={range}
            onChange={(e) => setRange(e.target.value as RangeFilter)}
            className="h-8 shrink-0 rounded-full border border-line bg-surface px-2.5 text-xs text-ink-2"
          >
            <option value="all">Semua waktu</option>
            <option value="30">30 hari</option>
            <option value="90">90 hari</option>
            <option value="365">1 tahun</option>
          </select>
        </div>
      )}

      {selecting && (
        <p className="rounded-xl bg-volt/10 p-3 text-sm text-volt">Pilih 2 sesi untuk dibandingkan ({picked.length}/2).</p>
      )}

      {(total > 0 || q.status !== 'ready') && (
      <Card>
        {q.status === 'loading' && <p className="py-6 text-center text-sm text-ink-3">Memuat…</p>}
        {q.status === 'error' && (
          <p role="alert" className="text-sm text-bad">
            Gagal membaca database: {q.error.message}
          </p>
        )}
        {q.status === 'ready' &&
          (list.length ? (
            <ul className="-mx-1 divide-y divide-line">
              {list.map((s) => (
                <SessionRow key={s.session.id} s={s} selecting={selecting} picked={picked.includes(s.session.id)} onToggle={() => toggle(s.session.id)} />
              ))}
            </ul>
          ) : (
            <EmptyState icon={<History size={22} />} title="Tidak ada sesi untuk filter ini" description="Ubah sudut kamera atau rentang tanggal." />
          ))}
      </Card>
      )}

      {selecting && picked.length === 2 && (
        <div className="fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-md px-4">
          <button type="button" onClick={compare} className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-volt font-medium text-volt-ink shadow-lg">
            <GitCompareArrows size={18} aria-hidden /> Bandingkan 2 sesi
          </button>
        </div>
      )}
    </div>
  )
}

function SessionRow({ s, selecting, picked, onToggle }: { s: SessionWithMetrics; selecting: boolean; picked: boolean; onToggle: () => void }) {
  const { session, metrics } = s
  const view = viewOfAngle(session.cameraAngle)
  const keys = view ? KEY_METRICS[view] : []
  const body = (
    <>
      {selecting && (
        <div className="grid size-8 shrink-0 place-items-center text-ink-2">{picked ? <CheckSquare size={18} className="text-volt" aria-hidden /> : <Square size={18} aria-hidden />}</div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm font-medium text-ink">
            {formatDate(session.date)} · {CAMERA_ANGLE_LABEL[session.cameraAngle]}
          </p>
          {session.analysisStatus !== 'completed' && <StatusBadge tone={STATUS_TONE[session.analysisStatus] ?? 'none'}>{ANALYSIS_STATUS_LABEL[session.analysisStatus]}</StatusBadge>}
        </div>
        {/* 14X: satu baris chip (nama file ada di laporan) */}
        {metrics.length > 0 ? (
          <div className="no-scrollbar mt-1 flex gap-1 overflow-hidden">
            {keys.map((k) => (
              <MetricChip key={k.key} short={CHIP_SHORT[k.short] ?? k.short} m={metrics.find((m) => m.key === k.key)} />
            ))}
          </div>
        ) : (
          <p className="truncate text-xs text-ink-3">{session.videoName}</p>
        )}
      </div>
    </>
  )
  return (
    <li>
      {selecting ? (
        <button type="button" onClick={onToggle} aria-pressed={picked} data-session={session.id} className={cn('flex w-full items-center gap-3 rounded-xl px-1 py-3 text-left', picked && 'bg-volt/5')}>
          {body}
        </button>
      ) : (
        <a href={hrefFor('history', session.id)} data-session={session.id} className="flex items-center gap-3 px-1 py-2.5">
          {body}
          <ChevronRight size={16} className="shrink-0 text-ink-3" aria-hidden />
        </a>
      )}
    </li>
  )
}
