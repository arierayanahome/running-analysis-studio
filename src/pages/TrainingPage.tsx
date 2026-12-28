import { navigate, useRoute } from '../app/router'
import { PageHeader } from '../components/ui/PageHeader'
import { PillTabs, StickySubNav } from '../components/ui/SubNav'
import { JournalPanel } from '../features/journal/JournalPanel'
import { MetronomePanel } from '../features/metronome/MetronomePanel'
import { RunFormPanel } from '../features/runform/RunFormPanel'
import { PlanPanel } from '../features/plan/PlanPanel'
import { RacePlanView } from '../features/race/RacePlanView'
import { RaceCalendarShortcut, RaceCalendarView } from '../features/race/RaceCalendar'
import { SeasonView } from '../features/season/SeasonView'
import { StrengthPanel } from '../features/strength/StrengthPanel'
import { HealthShortcut } from '../features/health/HealthShortcut'
import { ToolBack, ToolsHub } from '../features/tools/ToolsHub'

// 14W: 4 tab — Teknik lari (dulu "Form") & Metronom pindah ke "Alat"; #training/form & #training/metronome tetap berlaku
type TabKey = 'plan' | 'strength' | 'journal' | 'tools'
const TABS: { key: TabKey; label: string }[] = [
  { key: 'plan', label: 'Jadwal' },
  { key: 'strength', label: 'Strength' },
  { key: 'journal', label: 'Jurnal' },
  { key: 'tools', label: 'Alat' },
]
const TOOLS = ['tools', 'form', 'metronome']
const isTab = (v: string | undefined): v is TabKey => TABS.some((t) => t.key === v)

/** Latihan: program (Jadwal), strength, jurnal, alat (teknik lari & metronom). Lari punya tab sendiri di navigasi bawah. */
export default function TrainingPage() {
  const { params } = useRoute()
  const tab: TabKey = TOOLS.includes(params[0] ?? '') ? 'tools' : isTab(params[0]) ? params[0] : 'plan'
  const tool = params[0] === 'form' || params[0] === 'metronome' ? params[0] : null
  return (
    <div className="space-y-3">
      <PageHeader title="Latihan" />
      <StickySubNav className="-mt-1">
        <PillTabs items={TABS} value={tab} onChange={(k) => navigate('training', k)} label="Bagian latihan" />
      </StickySubNav>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'plan' && !params[1] && (
          // Paket T: dua chip sebaris (jarang diubah) supaya sesi minggu ini naik ke layar pertama
          <div className="mb-3 grid grid-cols-2 gap-2" data-plan-shortcuts>
            <HealthShortcut chip />
            <RaceCalendarShortcut chip />
          </div>
        )}
        {tab === 'plan' && (params[1] === 'race' && params[2] ? <RacePlanView raceId={params[2]} /> : params[1] === 'season' ? <SeasonView /> : params[1] === 'races' ? <RaceCalendarView /> : <PlanPanel manage={params[1] === 'program'} />)}
        {tab === 'strength' && <StrengthPanel focus={params[1] === 'prevent' ? params[2] : undefined} />}
        {tab === 'journal' && <JournalPanel runId={params[1] === 'run' ? params[2] : undefined} />}
        {tab === 'tools' && !tool && <ToolsHub />}
        {tool === 'form' && (
          <>
            <ToolBack title="Teknik lari" />
            <RunFormPanel />
          </>
        )}
        {tool === 'metronome' && (
          <>
            <ToolBack title="Metronom" />
            <MetronomePanel />
          </>
        )}
      </div>
    </div>
  )
}
