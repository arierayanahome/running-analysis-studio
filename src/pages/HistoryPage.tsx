import { lazy, Suspense } from 'react'
import { useRoute } from '../app/router'
import { SessionHistory } from '../features/progress/SessionHistory'

const SessionReport = lazy(() => import('../features/report/SessionReport').then((m) => ({ default: m.SessionReport })))
const ComparePage = lazy(() => import('../features/progress/ComparePage').then((m) => ({ default: m.ComparePage })))
// Recharts hanya dimuat di halaman Progres (keputusan B1).
const ProgressPage = lazy(() => import('../features/progress/ProgressPage').then((m) => ({ default: m.ProgressPage })))

const Loading = () => <p className="py-10 text-center text-sm text-ink-3">Memuat…</p>

/**
 * #history                 → daftar sesi
 * #history/progress        → grafik progres
 * #history/compare/<a>/<b> → bandingkan dua sesi
 * #history/<id>            → laporan sesi
 */
export default function HistoryPage() {
  const [first, ...rest] = useRoute().params
  let page = <SessionHistory />
  if (first === 'progress') page = <ProgressPage />
  else if (first === 'compare' && rest[0] && rest[1]) page = <ComparePage a={rest[0]} b={rest[1]} />
  else if (first) page = <SessionReport id={first} />
  return <Suspense fallback={<Loading />}>{page}</Suspense>
}
