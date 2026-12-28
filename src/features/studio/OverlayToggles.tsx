import { Eye, EyeOff, Footprints, Spline, Triangle, Waves } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'
import { studio, type StudioState } from './studioStore'

function Chip({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon: ReactNode; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm',
        on ? 'border-volt/50 bg-volt/10 text-volt' : 'border-line text-ink-3',
      )}
    >
      {icon}
      {children}
    </button>
  )
}

/** Pengaturan tampilan overlay AI, tepat di bawah pemutar. Hanya mengubah tampilan, bukan data. */
export function OverlayToggles({ s }: { s: StudioState }) {
  const v = s.poseView
  return (
    <div data-no-swipe role="group" aria-label="Tampilan overlay" className="flex flex-wrap items-center gap-2">
      <Chip on={v.show} onClick={() => studio.setPoseView({ show: !v.show })} icon={v.show ? <Eye size={15} aria-hidden /> : <EyeOff size={15} aria-hidden />}>
        Skeleton
      </Chip>
      <Chip on={v.smooth} onClick={() => studio.setPoseView({ smooth: !v.smooth })} icon={<Waves size={15} aria-hidden />}>
        Penghalus
      </Chip>
      <Chip on={v.angles} onClick={() => studio.setPoseView({ angles: !v.angles })} icon={<Triangle size={15} aria-hidden />}>
        Sudut
      </Chip>
      {/* 0.11.15: hanya tampak samping */}
      {s.pose.bio?.view === 'side' && (
        <>
          <Chip on={v.plumb} onClick={() => studio.setPoseView({ plumb: !v.plumb })} icon={<Footprints size={15} aria-hidden />}>
            Garis plumb
          </Chip>
          <Chip on={v.trail} onClick={() => studio.setPoseView({ trail: !v.trail })} icon={<Spline size={15} aria-hidden />}>
            Jejak pinggul
          </Chip>
        </>
      )}
    </div>
  )
}
