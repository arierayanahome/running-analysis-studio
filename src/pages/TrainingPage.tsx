import { BookOpen, CalendarDays, Dumbbell, Footprints } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { navigate, useRoute } from '../app/router'
import { PageHeader } from '../components/ui/PageHeader'
import { Tabs, type TabItem } from '../components/ui/Tabs'
import { RunsPanel } from '../features/activities/RunsPanel'
import { JournalPanel } from '../features/journal/JournalPanel'
import { PlanPanel } from '../features/plan/PlanPanel'
import { StrengthPanel } from '../features/strength/StrengthPanel'

const RunDetail = lazy(() => import('../features/activities/RunDetail'))
const RunCompare = lazy(() => import('../features/activities/RunCompare'))

type TabKey = 'runs' | 'journal' | 'strength' | 'plan'
const TABS: TabItem<TabKey>[] = [
  { key: 'runs', label: 'Lari', icon: <Footprints size={15} aria-hidden /> },
  { key: 'journal', label: 'Jurnal', icon: <BookOpen size={15} aria-hidden /> },
  { key: 'strength', label: 'Strength', icon: <Dumbbell size={15} aria-hidden /> },
  { key: 'plan', label: 'Jadwal', icon: <CalendarDays size={15} aria-hidden /> },
]
const isTab = (v: string | undefined): v is TabKey => TABS.some((t) => t.key === v)

export default function TrainingPage() {
  const { params } = useRoute()
  const tab: TabKey = isTab(params[0]) ? params[0] : 'runs'
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Road To 40" title="Latihan" />
      <Tabs items={TABS} value={tab} onChange={(k) => navigate('training', k)} label="Bagian latihan" />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'runs' &&
          (params[1] && params[1] !== 'history' && params[1] !== 'progress' ? (
            <Suspense fallback={<p className="py-6 text-center text-sm text-ink-3">Memuat…</p>}>
              {params[1] === 'compare' ? <RunCompare a={params[2] ?? ''} b={params[3] ?? ''} /> : <RunDetail id={params[1]} />}
            </Suspense>
          ) : (
            <RunsPanel view={params[1] === 'history' ? 'history' : params[1] === 'progress' ? 'progress' : 'summary'} filter={params[2]} />
          ))}
        {tab === 'journal' && <JournalPanel />}
        {tab === 'strength' && <StrengthPanel />}
        {tab === 'plan' && <PlanPanel />}
      </div>
    </div>
  )
}
