import { History } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { useRoute } from '../app/router'
import { SessionList } from '../components/SessionList'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'
import { PhaseNotice } from '../components/ui/PhaseNotice'
import { getDb } from '../modules/storage/db'
import { listSessions } from '../modules/storage/sessionsRepo'
import { useLiveQuery } from '../modules/storage/useLiveQuery'

const SessionReport = lazy(() =>
  import('../features/report/SessionReport').then((m) => ({
    default: m.SessionReport,
  })),
)

export default function HistoryPage() {
  const route = useRoute()
  const id = route.params[0]
  if (id)
    return (
      <Suspense fallback={<p className="py-10 text-center text-sm text-ink-3">Memuat laporan…</p>}>
        <SessionReport id={id} />
      </Suspense>
    )
  return <SessionHistory />
}

function SessionHistory() {
  const sessions = useLiveQuery(() => listSessions(getDb()), [])

  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Progress Tracker" title="Riwayat" />

      <Card>
        {sessions.status === 'loading' && <p className="py-6 text-center text-sm text-ink-3">Memuat…</p>}
        {sessions.status === 'error' && (
          <p role="alert" className="text-sm text-bad">
            Gagal membaca database: {sessions.error.message}
          </p>
        )}
        {sessions.status === 'ready' &&
          (sessions.data.length > 0 ? (
            <SessionList sessions={sessions.data} />
          ) : (
            <EmptyState
              icon={<History size={22} />}
              title="Belum ada sesi"
              description="Sesi analisis yang selesai akan muncul di sini, tersimpan lokal di perangkat."
            />
          ))}
      </Card>

      <PhaseNotice phase={5}>
        Segera: filter tanggal & sudut kamera, perbandingan dua sesi, dan grafik perubahan parameter. Ketuk sesi untuk membuka laporannya.
      </PhaseNotice>
    </div>
  )
}
