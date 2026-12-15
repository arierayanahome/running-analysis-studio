import { Camera } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import type { CameraAngle } from '../../modules/storage/types'
import { studio, type StudioState } from './studioStore'

const ANGLES: { value: CameraAngle; label: string; hint: string }[] = [
  { value: 'side-left', label: 'Samping kiri', hint: 'sisi kiri tubuh menghadap kamera' },
  { value: 'side-right', label: 'Samping kanan', hint: 'sisi kanan tubuh menghadap kamera' },
  { value: 'front', label: 'Depan', hint: 'pelari berlari ke arah kamera' },
  { value: 'rear', label: 'Belakang', hint: 'pelari menjauhi kamera' },
]

const DATE_SOURCE = { metadata: 'dari metadata kamera', file: 'dari tanggal file', today: 'hari ini' } as const

/** Pilihan sudut kamera (dipakai di langkah persiapan dan tab Sesi). */
export function CameraAnglePicker({ s, compact = false }: { s: StudioState; compact?: boolean }) {
  return (
    <>
      <div role="radiogroup" aria-label="Sudut kamera" className="grid grid-cols-2 gap-2">
        {ANGLES.map((a) => (
          <button
            key={a.value}
            type="button"
            role="radio"
            aria-checked={s.cameraAngle === a.value}
            onClick={() => studio.setCameraAngle(a.value)}
            className={cn(
              'rounded-xl border px-3 py-2.5 text-left',
              s.cameraAngle === a.value ? 'border-volt/50 bg-volt/10' : 'border-line bg-surface-2',
            )}
          >
            <span className={cn('block text-sm font-medium', s.cameraAngle === a.value ? 'text-volt' : 'text-ink')}>{a.label}</span>
            {!compact && <span className="block text-[11px] leading-tight text-ink-3">{a.hint}</span>}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-ink-3">Samping = terbaik untuk sudut sendi. Depan/belakang = alignment & simetri.</p>
    </>
  )
}

export function SessionDetails({ s }: { s: StudioState }) {
  return (
    <Card title="Detail sesi" icon={<Camera size={14} aria-hidden />}>
      <p className="mb-2 text-sm text-ink">Sudut kamera</p>
      <CameraAnglePicker s={s} />

      <label className="mt-4 block text-sm text-ink" htmlFor="session-date">
        Tanggal sesi <span className="text-xs text-ink-3">({DATE_SOURCE[s.dateSource]})</span>
      </label>
      <input
        id="session-date"
        type="date"
        value={s.sessionDate}
        onChange={(e) => studio.setSessionDate(e.currentTarget.value)}
        className="mt-1.5 h-11 w-full rounded-xl border border-line-strong bg-surface-2 px-3 text-base text-ink [color-scheme:dark]"
      />
    </Card>
  )
}
