import { BookOpen, CalendarDays, Dumbbell, Footprints } from 'lucide-react'
import { navigate, useRoute } from '../app/router'
import { PageHeader } from '../components/ui/PageHeader'
import { PhaseNotice } from '../components/ui/PhaseNotice'
import { Tabs, type TabItem } from '../components/ui/Tabs'
import { RunsPanel } from '../features/activities/RunsPanel'
import { JournalPanel } from '../features/journal/JournalPanel'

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
        {tab === 'runs' && <RunsPanel />}
        {tab === 'journal' && <JournalPanel />}
        {tab === 'strength' && <PhaseNotice phase={7}>Strength training (library latihan, template sesi, catat set/rep/beban) — tahap 2 Phase 7.</PhaseNotice>}
        {tab === 'plan' && <PhaseNotice phase={7}>Program & jadwal latihan berdasarkan target dan kondisi saat ini — tahap 3 Phase 7.</PhaseNotice>}
      </div>
    </div>
  )
}
