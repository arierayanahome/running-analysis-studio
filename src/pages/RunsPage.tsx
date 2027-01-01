import { lazy, Suspense } from 'react'
import { useRoute } from '../app/router'
import { PageHeader } from '../components/ui/PageHeader'
import { RunsPanel } from '../features/activities/RunsPanel'

const RunDetail = lazy(() => import('../features/activities/RunDetail'))
const RunCompare = lazy(() => import('../features/activities/RunCompare'))

/**
 * #runs                      → Ringkasan
 * #runs/history[/<filter>]   → Riwayat
 * #runs/progress[/<bagian>]  → Progres (11B: ringkasan + kartu terlipat; <bagian> dibuka & digulir)
 * #runs/battle               → Battle mode (9F)
 * #runs/import               → Ringkasan + panduan import terbuka (dari menu cepat ＋)
 * #runs/shared               → file dari menu Bagikan Android langsung diimpor (0.11.40)
 * #runs/compare/<a>/<b>      → bandingkan 2 lari
 * #runs/<id>                 → detail lari
 */
export default function RunsPage() {
  const { params } = useRoute()
  const [first, ...rest] = params
  const list = !first || first === 'history' || first === 'progress' || first === 'battle' || first === 'import' || first === 'shared'
  return (
    <div className="space-y-3">
      <PageHeader title="Lari" />
      {list ? (
        <RunsPanel
          key={!first || first === 'shared' ? 'summary' : first}
          view={first === 'history' ? 'history' : first === 'progress' ? 'progress' : first === 'battle' ? 'battle' : 'summary'}
          filter={rest[0]}
          openImport={first === 'import'}
          shared={first === 'shared'}
        />
      ) : (
        <Suspense fallback={<p className="py-6 text-center text-sm text-ink-3">Memuat…</p>}>
          {first === 'compare' ? <RunCompare a={rest[0] ?? ''} b={rest[1] ?? ''} /> : <RunDetail id={first!} from={rest[0]} />}
        </Suspense>
      )}
    </div>
  )
}
