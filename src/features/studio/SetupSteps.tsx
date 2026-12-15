import { Check, ChevronRight, Loader2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { QualityBadge } from '../../components/ui/QualityBadge'
import { cn } from '../../lib/cn'
import type { QualityReport } from '../../modules/video/quality/evaluate'
import { CameraAnglePicker } from './SessionDetails'
import { PoseCard } from './PoseCard'
import { studio, type StudioState } from './studioStore'

function Step({ n, title, done, active, children }: { n: number; title: string; done: boolean; active: boolean; children: ReactNode }) {
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      <span className="absolute bottom-0 left-[15px] top-8 w-px bg-line last:hidden" aria-hidden />
      <span
        className={cn(
          'relative grid size-8 shrink-0 place-items-center rounded-full border text-sm font-semibold',
          done ? 'border-ok/50 bg-ok/15 text-ok' : active ? 'border-volt bg-volt text-volt-ink' : 'border-line text-ink-3',
        )}
        aria-hidden
      >
        {done ? <Check size={16} /> : n}
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <p className={cn('text-sm font-medium', active || done ? 'text-ink' : 'text-ink-3')}>
          {title}
          <span className="sr-only">{done ? ' — selesai' : active ? ' — langkah sekarang' : ''}</span>
        </p>
        <div className="mt-2">{children}</div>
      </div>
    </li>
  )
}

/** Alur sebelum analisis: ① kualitas video → ② sudut kamera → ③ analisis AI. */
export function SetupSteps({ s, report }: { s: StudioState; report: QualityReport | null }) {
  const q = s.quality
  const stale =
    q.status === 'done' &&
    !!s.segment &&
    !!q.sampledSegment &&
    (Math.abs(q.sampledSegment.start - s.segment.start) > 0.01 || Math.abs(q.sampledSegment.end - s.segment.end) > 0.01)
  const qualityDone = q.status === 'done' && !!report && !stale
  const angleDone = s.cameraAngle !== null
  return (
    <ol aria-label="Langkah analisis" className="rounded-2xl border border-line bg-surface p-4">
      <Step n={1} title="Kualitas video" done={qualityDone} active={!qualityDone}>
        <div data-testid="step-quality" className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
          {q.status === 'running' && (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 size={14} className="animate-spin" aria-hidden /> Memeriksa… {Math.round(q.progress * 100)}%
            </span>
          )}
          {q.status === 'done' && report && <QualityBadge status={report.overall} />}
          {q.status === 'error' && <span className="text-bad">Pemeriksaan gagal</span>}
          {q.status === 'idle' && <span>Belum diperiksa</span>}
          {stale ? (
            <button type="button" onClick={() => void studio.runQuality()} className="inline-flex items-center font-medium text-volt">
              Periksa ulang untuk segmen ini <ChevronRight size={15} aria-hidden />
            </button>
          ) : q.status === 'idle' || q.status === 'error' ? (
            <button type="button" onClick={() => void studio.runQuality()} className="inline-flex items-center font-medium text-volt">
              Periksa kualitas <ChevronRight size={15} aria-hidden />
            </button>
          ) : (
            <button type="button" onClick={() => studio.setTab('kualitas')} className="inline-flex items-center font-medium text-volt">
              Lihat detail <ChevronRight size={15} aria-hidden />
            </button>
          )}
        </div>
      </Step>
      <Step n={2} title="Sudut kamera" done={angleDone} active={qualityDone && !angleDone}>
        <CameraAnglePicker s={s} compact />
      </Step>
      <Step n={3} title="Analisis AI" done={false} active={angleDone}>
        <PoseCard s={s} bare />
      </Step>
    </ol>
  )
}
