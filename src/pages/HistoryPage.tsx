import { History } from 'lucide-react'
import { SessionList } from '../components/SessionList'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'
import { PhaseNotice } from '../components/ui/PhaseNotice'
import { getDb } from '../modules/storage/db'
import { listSessions } from '../modules/storage/sessionsRepo'
import { useLiveQuery } from '../modules/storage/useLiveQuery'

export default function HistoryPage() {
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
        Detail laporan, filter tanggal, perbandingan dua sesi, grafik perubahan parameter, dan catatan pribadi.
      </PhaseNotice>
    </div>
  )
}
