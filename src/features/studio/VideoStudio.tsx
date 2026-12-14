import { AlertTriangle, Loader2, X } from 'lucide-react'
import { useMemo } from 'react'
import { MAX_SEGMENT_SEC } from '../../modules/pose/analyzer'
import { evaluateQuality } from '../../modules/video/quality/evaluate'
import { MetadataCard } from './MetadataCard'
import { PlayerPanel, type SkeletonOverlay } from './PlayerPanel'
import { BiomechanicsCard } from './BiomechanicsCard'
import { PoseCard } from './PoseCard'
import { QualityCard } from './QualityCard'
import { SessionDetails } from './SessionDetails'
import { studio, useStudio } from './studioStore'
import { VideoPicker } from './VideoPicker'

export function VideoStudio() {
  const s = useStudio()
  const v = s.video?.info?.video ?? null
  const fps = v?.timing?.nominalFps ?? null

  // Hasil pose hanya dipakai Quality Check bila segmennya sama dengan segmen sekarang.
  const poseForQuality = useMemo(() => {
    const p = s.pose
    if (p.status !== 'done' || !p.summary || !p.segment || !s.segment) return null
    const sameSeg = Math.abs(p.segment.start - s.segment.start) < 0.01 && Math.abs(p.segment.end - Math.min(s.segment.end, s.segment.start + MAX_SEGMENT_SEC)) < 0.01
    return sameSeg ? p.summary : null
  }, [s.pose, s.segment])

  const report = useMemo(() => {
    if (!s.element || !s.segment) return null
    if (s.quality.status !== 'done') return null
    return evaluateQuality({
      info: s.video?.info ?? null,
      displayWidth: s.element.width,
      displayHeight: s.element.height,
      segmentDuration: s.segment.end - s.segment.start,
      cameraAngleChosen: s.cameraAngle !== null,
      samples: s.quality.samples,
      pose: poseForQuality,
      viewConsistent: poseForQuality ? (s.pose.bio?.viewConsistent ?? null) : null,
    })
  }, [s.element, s.segment, s.quality, s.video, s.cameraAngle, poseForQuality, s.pose.bio])

  const overlay = useMemo<SkeletonOverlay | null>(() => {
    const p = s.pose
    if (p.status !== 'done' || !p.frames || !s.poseView.show) return null
    const data = s.poseView.smooth && p.smoothed ? p.smoothed : p.frames.map((f) => f.landmarks)
    return { timestamps: p.frames.map((f) => f.timestamp), data, frameStep: (p.stats?.stride ?? 1) / (fps ?? 30), angles: s.poseView.angles }
  }, [s.pose, s.poseView, fps])

  if (s.phase === 'empty') return <VideoPicker />

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-sm text-ink-2">{s.video?.file.name ?? 'Memuat…'}</p>
        <button
          type="button"
          onClick={() => studio.clear()}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-line px-3 text-sm text-ink-2"
        >
          <X size={16} aria-hidden /> Tutup sesi ini
        </button>
      </div>

      {s.phase === 'error' && (
        <div role="alert" className="flex gap-3 rounded-2xl border border-bad/40 bg-bad/10 p-4">
          <AlertTriangle size={20} className="mt-0.5 shrink-0 text-bad" aria-hidden />
          <div className="text-sm">
            <p className="font-medium text-ink">Video tidak dapat diputar</p>
            <p className="mt-1 text-ink-2">{s.error}</p>
            {s.errorDetail && <p className="mt-2 break-all font-mono text-xs text-ink-3">{s.errorDetail}</p>}
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
              {s.video && (
                <button type="button" onClick={() => studio.retryPlayback()} className="font-medium text-volt">
                  Coba putar lagi
                </button>
              )}
              <button type="button" onClick={() => studio.clear()} className="font-medium text-ink-2">
                Pilih video lain
              </button>
            </div>
          </div>
        </div>
      )}

      {s.phase === 'loading' && !s.video && (
        <p className="flex items-center gap-2 py-8 text-sm text-ink-2">
          <Loader2 size={16} className="animate-spin" aria-hidden /> Menyiapkan video…
        </p>
      )}

      {s.reloading && (
        <p className="flex items-center gap-2 py-8 text-sm text-ink-2">
          <Loader2 size={16} className="animate-spin" aria-hidden /> Menyiapkan ulang video…
        </p>
      )}

      {s.video && s.phase !== 'error' && !s.reloading && (
        <PlayerPanel
          key={s.attempt}
          url={s.video.url}
          fps={fps}
          frameCount={v?.timing?.sampleCount ?? null}
          segment={s.segment}
          duration={s.element?.duration ?? null}
          inMemory={s.video.inMemory}
          overlay={overlay}
          busy={s.pose.status === 'running'}
          events={s.pose.status === 'done' ? (s.pose.bio?.events ?? null) : null}
        />
      )}

      {s.video && s.phase === 'ready' && (
        <>
          <QualityCard s={s} report={report} />
          <SessionDetails s={s} />
          <PoseCard s={s} />
          {s.pose.status === 'done' && <BiomechanicsCard s={s} />}
        </>
      )}
      {s.video && <MetadataCard s={s} />}
    </div>
  )
}
