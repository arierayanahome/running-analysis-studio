import { Activity, ArrowRight, History, LineChart, ScanLine, Wifi, WifiOff } from 'lucide-react'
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

      <Card title="Ringkasan biomekanika" icon={<Activity size={14} aria-hidden />}>
        <EmptyState
          icon={<Activity size={22} />}
          title="Belum ada metrik"
          description="Metrik postur, tungkai, lengan, dan gait muncul setelah analisis pertama selesai — lengkap dengan label confidence."
        />
      </Card>

      <Card title="Perkembangan teknik" icon={<LineChart size={14} aria-hidden />}>
        <EmptyState
          icon={<LineChart size={22} />}
          title="Butuh minimal dua sesi"
          description="Perbandingan hanya ditampilkan bila sudut kamera dan kualitas data antar-sesi sebanding."
        />
      </Card>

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
