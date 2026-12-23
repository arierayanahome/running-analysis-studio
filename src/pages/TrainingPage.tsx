import { BookOpen, CalendarDays, Dumbbell, Footprints, Metronome } from 'lucide-react'
import { navigate, useRoute } from '../app/router'
import { PageHeader } from '../components/ui/PageHeader'
import { Tabs, type TabItem } from '../components/ui/Tabs'
import { JournalPanel } from '../features/journal/JournalPanel'
import { MetronomePanel } from '../features/metronome/MetronomePanel'
import { RunFormPanel } from '../features/runform/RunFormPanel'
import { PlanPanel } from '../features/plan/PlanPanel'
import { RacePlanView } from '../features/race/RacePlanView'
import { RaceCalendarShortcut, RaceCalendarView } from '../features/race/RaceCalendar'
import { SeasonView } from '../features/season/SeasonView'
import { StrengthPanel } from '../features/strength/StrengthPanel'
import { HealthShortcut } from '../features/health/HealthShortcut'

type TabKey = 'plan' | 'strength' | 'form' | 'journal' | 'metronome'
const TABS: TabItem<TabKey>[] = [
  { key: 'plan', label: 'Jadwal', icon: <CalendarDays size={15} aria-hidden /> },
  { key: 'strength', label: 'Strength', icon: <Dumbbell size={15} aria-hidden /> },
  { key: 'form', label: 'Form', icon: <Footprints size={15} aria-hidden /> },
  { key: 'journal', label: 'Jurnal', icon: <BookOpen size={15} aria-hidden /> },
  { key: 'metronome', label: 'Metronom', icon: <Metronome size={15} aria-hidden /> },
]
const isTab = (v: string | undefined): v is TabKey => TABS.some((t) => t.key === v)

/** Latihan: program (Jadwal), strength, form lari (animasi), jurnal, metronom. Lari punya tab sendiri di navigasi bawah. */
export default function TrainingPage() {
  const { params } = useRoute()
  const tab: TabKey = isTab(params[0]) ? params[0] : 'plan'
  return (
    <div className="space-y-3">
      <PageHeader title="Latihan" />
      <Tabs items={TABS} value={tab} onChange={(k) => navigate('training', k)} label="Bagian latihan" dense />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'plan' && !params[1] && (
          <div className="mb-3 space-y-2">
            <HealthShortcut />
            <RaceCalendarShortcut />
          </div>
        )}
        {tab === 'plan' && (params[1] === 'race' && params[2] ? <RacePlanView raceId={params[2]} /> : params[1] === 'season' ? <SeasonView /> : params[1] === 'races' ? <RaceCalendarView /> : <PlanPanel />)}
        {tab === 'strength' && <StrengthPanel focus={params[1] === 'prevent' ? params[2] : undefined} />}
        {tab === 'form' && <RunFormPanel />}
        {tab === 'journal' && <JournalPanel runId={params[1] === 'run' ? params[2] : undefined} />}
        {tab === 'metronome' && <MetronomePanel />}
      </div>
    </div>
  )
}
