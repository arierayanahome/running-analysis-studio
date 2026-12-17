import { Activity, ArrowRight, History, LineChart, ScanLine, Settings, Wifi, WifiOff } from 'lucide-react'
import { hrefFor } from '../app/router'
import { BrandMark } from '../components/BrandMark'
import { OfflineReadinessCard } from '../components/OfflineReadinessCard'
import { SessionList } from '../components/SessionList'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { StatTile } from '../components/ui/StatTile'
import { StatusBadge } from '../components/ui/StatusBadge'
import { formatDate } from '../lib/format'
import { useOnlineStatus } from '../modules/pwa/useOnlineStatus'
import { useReadiness } from '../modules/pwa/useReadiness'
import { getDb } from '../modules/storage/db'
import { getDashboardSummary } from '../modules/storage/sessionsRepo'
import { useLiveQuery } from '../modules/storage/useLiveQuery'
import { useMemo } from 'react'
import { hrefFor as href, navigate } from '../app/router'
import { SUMMARY, SummaryTile, toItems } from '../components/metrics/MetricItems'
import { CAMERA_ANGLE_LABEL } from '../lib/labels'
import { buildSeries, loadSessionsWithMetrics, type AngleGroup } from '../modules/progress'
import { fmtWithUnit, KEY_METRICS, viewOfAngle } from '../features/progress/shared'
import { Sparkline } from '../features/progress/Sparkline'
import { TodayCard } from '../features/plan/TodayCard'

export default function DashboardPage() {
  const summary = useLiveQuery(() => getDashboardSummary(getDb()), [])
  const { report } = useReadiness()
  const online = useOnlineStatus()

  const data = summary.status === 'ready' ? summary.data : null
  const hasSessions = (data?.totalSessions ?? 0) > 0

  return (
    <div className="space-y-4">
      <header className="flex items-center gap-3 pb-1 pt-4">
        <BrandMark size={40} />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-volt">Road To 40</p>
          <h1 className="truncate text-lg font-semibold tracking-tight">Running Analysis Studio</h1>
        </div>
        <StatusBadge tone={online ? 'ok' : 'none'}>
          {online ? <Wifi size={12} aria-hidden /> : <WifiOff size={12} aria-hidden />}
          {online ? 'Online' : 'Offline'}
        </StatusBadge>
        <a href={hrefFor('settings')} aria-label="Setelan" className="grid size-10 place-items-center rounded-xl border border-line text-ink-2" data-settings-link>
          <Settings size={18} aria-hidden />
        </a>
      </header>

      <a
        href={hrefFor('analysis')}
        className="group flex items-center gap-4 rounded-2xl bg-volt p-4 text-volt-ink transition-transform active:scale-[0.99]"
      >
        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-volt-ink/10">
          <ScanLine size={22} strokeWidth={2.25} aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Analisis Baru</p>
          <p className="text-sm text-volt-ink/70">Pilih video lari dari galeri</p>
        </div>
        <ArrowRight size={20} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
      </a>

      {summary.status === 'error' && (
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad">
          Gagal membaca database lokal: {summary.error.message}
        </p>
      )}

      <TodayCard />

      <div className="grid grid-cols-2 gap-3">
        <StatTile
          label="Total sesi"
          value={data ? data.totalSessions : '—'}
          hint={data ? `${data.completedSessions} selesai dianalisis` : 'Memuat…'}
        />
        <StatTile
          label="Sesi terakhir"
          value={data?.latest ? formatDate(data.latest.date) : '—'}
          hint={data?.latest ? data.latest.videoName : 'Belum ada sesi'}
        />
      </div>

      <LatestBiomechanics />

      <TechniqueTrend />

      <Card
        title="Riwayat"
        icon={<History size={14} aria-hidden />}
        action={
          hasSessions ? (
            <a href={hrefFor('history')} className="text-xs font-medium text-volt">
              Lihat semua
            </a>
          ) : undefined
        }
      >
        {hasSessions && data ? (
          <SessionList sessions={data.recent} />
        ) : (
          <EmptyState
            icon={<History size={22} />}
            title="Riwayat masih kosong"
            description="Hasil analisis tersimpan lokal di perangkat ini. Video asli tidak pernah disimpan."
          />
        )}
      </Card>

      <OfflineReadinessCard
        report={report}
        compact
        action={
          <a href={hrefFor('settings')} className="text-xs font-medium text-volt">
            Detail
          </a>
        }
      />
    </div>
  )
}

/** Sesi terakhir yang punya metrik — dipakai kartu biomekanika & tren. */
function useRecent() {
  return useLiveQuery(() => loadSessionsWithMetrics(getDb(), {}, 60), [])
}

function LatestBiomechanics() {
  const q = useRecent()
  const latest = q.status === 'ready' ? (q.data.find((s) => s.metrics.length > 0) ?? null) : null
  const items = useMemo(() => (latest ? toItems(latest.metrics) : []), [latest])
  const view = latest ? viewOfAngle(latest.session.cameraAngle) : null
  return (
    <Card
      title="Biomekanika sesi terakhir"
      icon={<Activity size={14} aria-hidden />}
      action={
        latest ? (
          <a href={href('history', latest.session.id)} className="text-xs font-medium text-volt">
            Laporan
          </a>
        ) : undefined
      }
    >
      {latest && view ? (
        <>
          <p className="mb-2 text-xs text-ink-2">
            {formatDate(latest.session.date)} · {CAMERA_ANGLE_LABEL[latest.session.cameraAngle]}
          </p>
          <div className="grid grid-cols-2 gap-2" data-dashboard-latest>
            {SUMMARY[view].map((t) => (
              <SummaryTile key={t.key} title={t.title} it={items.find((it) => it.key === t.key)} onOpen={() => navigate('history', latest.session.id)} />
            ))}
          </div>
        </>
      ) : (
        <EmptyState
          icon={<Activity size={22} />}
          title="Belum ada metrik"
          description="Metrik postur, tungkai, lengan, dan gait muncul setelah analisis pertama selesai — lengkap dengan label confidence."
        />
      )}
    </Card>
  )
}

function TechniqueTrend() {
  const q = useRecent()
  const list = useMemo(() => (q.status === 'ready' ? q.data.filter((s) => s.metrics.length > 0) : []), [q])
  const latest = list[0]
  const angle = latest && latest.session.cameraAngle !== 'unknown' ? (latest.session.cameraAngle as AngleGroup) : null
  const view = angle ? viewOfAngle(angle) : null
  const trends = useMemo(
    () =>
      angle && view
        ? KEY_METRICS[view].slice(0, 2).map((k) => {
            const pts = buildSeries(list, k.key, angle).filter((p) => p.usable && p.value !== null)
            const unit = list.flatMap((s) => s.metrics).find((m) => m.key === k.key)?.unit ?? ''
            return { ...k, values: pts.map((p) => p.value!), unit }
          })
        : [],
    [list, angle, view],
  )
  const enough = trends.some((t) => t.values.length >= 2)
  return (
    <Card
      title="Perkembangan teknik"
      icon={<LineChart size={14} aria-hidden />}
      action={
        enough ? (
          <a href={href('history', 'progress')} className="text-xs font-medium text-volt">
            Grafik
          </a>
        ) : undefined
      }
    >
      {enough && angle ? (
        <div className="space-y-3" data-dashboard-trend>
          {trends.map((t) => (
            <div key={t.key} className="flex items-center gap-3">
              <div className="w-28 shrink-0">
                <p className="text-xs text-ink-3">{t.short}</p>
                <p className="text-sm font-medium tabular-nums text-ink">{t.values.length ? fmtWithUnit(t.values.at(-1)!, t.unit) : '—'}</p>
              </div>
              <div className="min-w-0 flex-1">
                {t.values.length >= 2 ? (
                  <Sparkline values={t.values} label={`${t.short}: ${t.values.length} sesi`} />
                ) : (
                  <p className="text-xs text-ink-3">Belum cukup data</p>
                )}
              </div>
              <span className="w-12 shrink-0 text-right text-[11px] text-ink-3">{t.values.length} sesi</span>
            </div>
          ))}
          <p className="text-[11px] text-ink-3">
            Hanya sesi {CAMERA_ANGLE_LABEL[angle].toLowerCase()} dengan confidence High/Medium. Garis naik/turun belum tentu berarti teknik membaik.
          </p>
        </div>
      ) : (
        <EmptyState
          icon={<LineChart size={22} />}
          title="Butuh minimal dua sesi"
          description="Tren muncul setelah ada dua sesi dengan sudut kamera yang sama dan confidence High/Medium."
        />
      )}
    </Card>
  )
}
