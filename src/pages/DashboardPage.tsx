import { TaperNote } from '../features/home/TaperNote'
import { List, Move } from 'lucide-react'
import { useCallback, useState, type ReactNode } from 'react'
import { hrefFor, navigate, useRoute } from '../app/router'
import { HomeInlineEditor } from '../features/home/HomeInlineEditor'
import { HomeLayoutEditor } from '../features/home/HomeLayoutEditor'
import type { HomeCardAvailability, HomeCardId } from '../modules/layout'
import { BadmintonSheet, DaySheet } from '../features/home/DaySheet'
import { FitnessCard, InjuryChip, MonthCard, StartCard, VolumeCard } from '../features/home/HomeCards'
import { RaceStatusCard } from '../features/home/RaceStatusCard'
import { DotCalendarCard, RaceTilesCard } from '../features/home/HomeTop'
import { WEEKLY_DISMISSED_KEY } from '../features/home/homeData'
import { useHomeData } from '../features/home/useHomeData'
import { FamilyHomeCard } from '../features/family/FamilyCards'
import { FamilyPage } from '../features/family/FamilyPage'
import { WeeklyCard } from '../features/home/WeeklySummary'
import { ZonesCard } from '../features/home/ZonesCard'
import { TodayCard } from '../features/plan/TodayCard'
import { AiConsultTab } from '../features/coach/AiConsultTab'
import { WidgetNudge } from '../features/widget/WidgetNudge'
import { RekapChip } from '../features/rekap/RekapChip'
import { ChallengeCard, ChallengeStrip } from '../features/tantangan/ChallengeHome'
import { FullStatsLink, NoRaceHint, RaceChipsRow, WeekStripCard, WeekTiles } from '../features/home/RingkasView'
import { HOME_VIEW_KEY, type ViewMode } from '../modules/ringkas'
import { formatDate } from '../lib/format'
import { getDb, setSetting } from '../modules/storage'

/** Beranda: layar pertama ringkas. Header (sapaan, total, kesiapan, insight) ada di header global (10D); data dari HomeDataProvider. */
export default function DashboardPage() {
  const { q, today } = useHomeData()
  const d = q.status === 'ready' ? q.data : null
  // #dashboard/badminton membuka sheet "Catat badminton" (aksi cepat ＋, 10I); #dashboard/checkin ditangani header global
  const { name: routeName, params } = useRoute()
  const [day, setDay] = useState<string | null>(null)
  const setView = useCallback((v: ViewMode) => {
    void setSetting(getDb(), HOME_VIEW_KEY, v)
    window.scrollTo({ top: 0 })
  }, [])
  const closeDay = useCallback(() => setDay(null), [])
  const closeBadminton = useCallback(() => {
    if (window.location.hash.startsWith('#dashboard/badminton')) navigate('dashboard')
  }, [])
  const checkin = () => navigate('dashboard', 'checkin')

  // Kartu mana yang punya isi sekarang (10H) — dipakai Beranda & kedua mode atur, supaya nomor di daftar = posisi di Beranda
  const avail: HomeCardAvailability | null = d && {
    family: d.hasRuns,
    tiles: d.hasRuns,
    calendar: true,
    challenge: true,
    volume: d.hasRuns || d.hasPlan,
    zones: d.hasRuns,
    weekly: !!d.weekly,
    fitness: d.hasRuns,
    month: d.runMonths.length > 0,
  }
  // Isi tiap kartu yang bisa diatur; dipakai di Beranda biasa & mode atur langsung (10G, #dashboard/edit)
  const cards: Record<HomeCardId, ReactNode> | null = d && {
    family: <FamilyHomeCard />,
    tiles: <RaceTilesCard tiles={d.home.tiles} />,
    calendar: <DotCalendarCard input={d.calendar} today={today} onDay={setDay} />,
    challenge: <ChallengeCard items={d.challenges.items} rest={d.challenges.rest} />,
    volume: <VolumeCard home={d.home} fitness={d.fitness} hasPlan={d.hasPlan} monthly={d.monthly} weeks={d.weeks} yearly={d.yearly} today={today} />,
    zones: <ZonesCard stats={d.zoneStats} />,
    weekly: d.weekly && <WeeklyCard r={d.weekly} mix={d.weeklyMix} load={d.weeklyLoad} onDismiss={() => void setSetting(getDb(), WEEKLY_DISMISSED_KEY, d.weekly!.week)} />,
    fitness: <FitnessCard s={d.fitness} />,
    month: <MonthCard months={d.runMonths} report={d.monthReport} today={today} />,
  }

  // 11E: #dashboard/family = kelola Keluarga; #dashboard/family/<RAF1…> = tautan dari anggota keluarga
  if (params[0] === 'family') return <FamilyPage raw={params[1] ?? null} />
  if (params[0] === 'layout') return d && avail ? <HomeLayoutEditor layout={d.layout} avail={avail} /> : null
  if (params[0] === 'edit') return d && cards ? <HomeInlineEditor layout={d.layout} cards={cards} avail={avail!} /> : null

  return (
    <div className="space-y-2.5 [&>*]:snap-start">
      {q.status === 'error' && (
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad">
          Gagal membaca database lokal: {q.error.message}
        </p>
      )}

      {d && (
        <>
          {/* Paket R: layar pertama = Hari ini (apa yang dilakukan) → Status lomba (satu kartu sesuai fase) → kartu lain */}
          {!d.hasRuns && !d.hasPlan && <StartCard />}
          {d.hasPlan && (
            <div data-home-top="today">
              <TodayCard zones={d.zoneStats?.zones ?? null} />
            </div>
          )}
          <div data-home-top="race">
            <RaceStatusCard
              recovery={d.recovery}
              raceDone={d.raceDone}
              race={d.home.race}
              taper={d.taper}
              showNext={d.homeView !== 'compact'}
              checkedInToday={!!d.checkinToday}
              onCheckin={checkin}
            />
          </div>
          {d.activeInjuries.length > 0 && <InjuryChip injuries={d.activeInjuries} />}
          {/* 10V: widget Android ketinggalan dari lari yang baru di-import */}
          {d.rekapChip && <RekapChip year={d.rekapChip} />}
          {d.hasRuns && <WidgetNudge />}
          {/* Paket A: Ringkas | Lengkap — data & perhitungan sama, hanya tampilan */}
          {d.homeView === 'compact' ? (
            <div className="space-y-2.5" data-home-view="compact">
              {d.ringkas.chips.length ? <RaceChipsRow chips={d.ringkas.chips} /> : <NoRaceHint />}
              {d.taper && <TaperNote t={d.taper} />}
              <WeekStripCard w={d.ringkas.week} onDay={setDay} />
              <WeekTiles w={d.ringkas.week} />
              {d.challenges.items.length > 0 && <ChallengeStrip items={d.challenges.items} rest={d.challenges.rest} />}
              <FullStatsLink onClick={() => setView('full')} />
            </div>
          ) : (
          <div className="space-y-2.5" data-home-view="full">
          {/* Kartu lain mengikuti tata letak yang disimpan (10F): urutan & yang disembunyikan */}
          {d.layout.order
            .filter((id) => !d.layout.hidden.includes(id) && avail?.[id])
            .map((id) => {
              return cards?.[id] ? (
                <div key={id} data-home-card={id}>
                  {cards[id]}
                </div>
              ) : null
            })}
          <div className="flex gap-2">
            <a href={hrefFor('dashboard', 'edit')} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong py-2.5 text-sm text-ink-2" data-home-edit-open>
              <Move size={15} aria-hidden /> Atur Beranda{d.layout.hidden.length ? ` · ${d.layout.hidden.length} disembunyikan` : ''}
            </a>
            <a href={hrefFor('dashboard', 'layout')} aria-label="Atur Beranda (tampilan daftar)" className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong px-3 py-2.5 text-sm text-ink-2" data-home-layout-open>
              <List size={15} aria-hidden /> Daftar
            </a>
          </div>
          </div>
          )}
        </>
      )}

      {d?.home.lastRunDate && (
        <p className="text-center text-[11px] text-ink-3" data-home-data>
          Lari terakhir tercatat {formatDate(d.home.lastRunDate)} · data tersimpan di perangkat ini
        </p>
      )}

      {d && <DaySheet date={day} data={d.calendar} today={today} onClose={closeDay} onNavigate={setDay} />}
      <BadmintonSheet open={params[0] === 'badminton'} today={today} onClose={closeBadminton} />
      {routeName === 'dashboard' && <AiConsultTab />}
    </div>
  )
}
