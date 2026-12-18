import { useCallback, useState } from 'react'
import { navigate, useRoute } from '../app/router'
import { DaySheet } from '../features/home/DaySheet'
import { FitnessCard, InjuryChip, MonthCard, MonthlyVolumeCard, RaceChip, RaceDoneChip, StartCard, WeekCard } from '../features/home/HomeCards'
import { DotCalendarCard, RaceTilesCard } from '../features/home/HomeTop'
import { WEEKLY_DISMISSED_KEY } from '../features/home/homeData'
import { useHomeData } from '../features/home/useHomeData'
import { WeeklyCard } from '../features/home/WeeklySummary'
import { TodayCard } from '../features/plan/TodayCard'
import { RecoveryCard } from '../features/recovery/RecoveryCard'
import { formatDate } from '../lib/format'
import { getDb, setSetting } from '../modules/storage'

/** Beranda: layar pertama ringkas. Header (sapaan, total, kesiapan, insight) ada di header global (10D); data dari HomeDataProvider. */
export default function DashboardPage() {
  const { q, today } = useHomeData()
  const d = q.status === 'ready' ? q.data : null
  // #dashboard/badminton membuka detail hari ini (catat badminton); #dashboard/checkin ditangani header global
  const { params } = useRoute()
  const [day, setDay] = useState<string | null>(null)
  const dayOpen = day ?? (params[0] === 'badminton' ? today : null)
  const closeDay = useCallback(() => {
    setDay(null)
    if (window.location.hash.startsWith('#dashboard/badminton')) navigate('dashboard')
  }, [])
  const checkin = () => navigate('dashboard', 'checkin')

  return (
    <div className="space-y-2.5 [&>*]:snap-start">
      {q.status === 'error' && (
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad">
          Gagal membaca database lokal: {q.error.message}
        </p>
      )}

      {d && (
        <>
          {/* Layar pertama: lomba → prediksi 4 jarak → kalender → latihan hari ini → minggu ini */}
          {!d.hasRuns && !d.hasPlan && <StartCard />}
          {d.recovery ? <RecoveryCard r={d.recovery.r} readiness={d.recovery.readiness} checkedInToday={!!d.checkinToday} onCheckin={checkin} /> : d.raceDone && <RaceDoneChip race={d.raceDone} />}
          {d.activeInjuries.length > 0 && <InjuryChip injuries={d.activeInjuries} />}
          {d.home.race && <RaceChip race={d.home.race} />}
          {d.hasRuns && <RaceTilesCard tiles={d.home.tiles} />}
          <DotCalendarCard input={d.calendar} today={today} onDay={setDay} />
          <TodayCard />
          {(d.hasRuns || d.hasPlan) && <WeekCard home={d.home} fitness={d.fitness} hasPlan={d.hasPlan} />}
          {/* Di bawah layar pertama: grafik progres */}
          {d.weekly && <WeeklyCard r={d.weekly} mix={d.weeklyMix} load={d.weeklyLoad} onDismiss={() => void setSetting(getDb(), WEEKLY_DISMISSED_KEY, d.weekly!.week)} />}
          {d.hasRuns && <MonthlyVolumeCard v={d.monthly} />}
          {d.hasRuns && <FitnessCard s={d.fitness} />}
          <MonthCard home={d.home} />
        </>
      )}

      {d?.home.lastRunDate && (
        <p className="text-center text-[11px] text-ink-3" data-home-data>
          Lari terakhir tercatat {formatDate(d.home.lastRunDate)} · data tersimpan di perangkat ini
        </p>
      )}

      {d && <DaySheet date={dayOpen} data={d.calendar} today={today} onClose={closeDay} />}
    </div>
  )
}
