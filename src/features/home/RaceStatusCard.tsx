import { Flag } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card } from '../../components/ui/Card'
import type { HomeRace } from '../../modules/insights'
import type { TaperStatus } from '../../modules/race'
import type { Readiness, Recovery } from '../../modules/recovery'
import { RecoveryCard } from '../recovery/RecoveryCard'
import { RaceChip, RaceDoneChip, type RaceDone } from './HomeCards'
import { TaperNote } from './TaperNote'

export type RaceStatusPhase = 'recovery' | 'taper' | 'done' | 'next'

/**
 * Paket R: satu kartu "Status lomba" menggantikan tiga kartu terpisah (lomba selesai, pemulihan, lomba berikutnya).
 * Isi mengikuti fase: pemulihan (H+n) → hasil lomba → masa taper → lomba berikutnya. Data & tautan sama dengan kartu lama.
 * `showNext` = false di tampilan Ringkas (lomba berikutnya sudah tampil sebagai deretan chip).
 */
export function RaceStatusCard({
  recovery,
  raceDone,
  race,
  taper,
  showNext,
  checkedInToday,
  onCheckin,
}: {
  recovery: { r: Recovery; readiness: Readiness } | null
  raceDone: RaceDone | null
  race: HomeRace | null
  taper: TaperStatus | null
  showNext: boolean
  checkedInToday: boolean
  onCheckin: () => void
}) {
  const parts: ReactNode[] = []
  if (recovery) parts.push(<RecoveryCard key="rec" r={recovery.r} readiness={recovery.readiness} checkedInToday={checkedInToday} onCheckin={onCheckin} flat />)
  if (raceDone) parts.push(<RaceDoneChip key="done" race={raceDone} flat />)
  if (showNext && taper) parts.push(<div key="taper" className="py-2"><TaperNote t={taper} /></div>)
  if (showNext && race) parts.push(<RaceChip key="next" race={race} flat />)
  if (!parts.length) return null
  const phase: RaceStatusPhase = recovery ? 'recovery' : showNext && taper ? 'taper' : raceDone ? 'done' : 'next'
  return (
    <Card title="Status lomba" icon={<Flag size={14} aria-hidden />}>
      <div className="-my-1 divide-y divide-line" data-race-status={phase} data-race-status-parts={parts.length}>
        {parts}
      </div>
    </Card>
  )
}
