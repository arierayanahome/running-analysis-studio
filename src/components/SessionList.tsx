import { ChevronRight, Video } from 'lucide-react'
import { hrefFor } from '../app/router'
import { formatDate } from '../lib/format'
import { ANALYSIS_STATUS_LABEL, CAMERA_ANGLE_LABEL } from '../lib/labels'
import type { SessionSummary } from '../modules/storage/sessionsRepo'
import { StatusBadge, type Tone } from './ui/StatusBadge'

const STATUS_TONE: Record<SessionSummary['analysisStatus'], Tone> = {
  draft: 'none',
  processing: 'warn',
  'pose-ready': 'volt',
  completed: 'ok',
  cancelled: 'none',
  failed: 'bad',
}

export function SessionList({ sessions }: { sessions: SessionSummary[] }) {
  return (
    <ul className="-mx-1 divide-y divide-line">
      {sessions.map((s) => (
        <li key={s.id}>
          <a href={hrefFor('history', s.id)} data-session={s.id} className="flex items-center gap-3 px-1 py-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2">
              <Video size={18} aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">{s.videoName}</p>
              <p className="truncate text-xs text-ink-2">
                {formatDate(s.date)} · {CAMERA_ANGLE_LABEL[s.cameraAngle]}
              </p>
            </div>
            <StatusBadge tone={STATUS_TONE[s.analysisStatus]}>{ANALYSIS_STATUS_LABEL[s.analysisStatus]}</StatusBadge>
            <ChevronRight size={16} className="shrink-0 text-ink-3" aria-hidden />
          </a>
        </li>
      ))}
    </ul>
  )
}
