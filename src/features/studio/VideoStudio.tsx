import { AlertTriangle, BarChart3, ClipboardCheck, Info, Loader2, RotateCcw, X } from 'lucide-react'
import { useMemo } from 'react'
import { MAX_SEGMENT_SEC } from '../../modules/pose/analyzer'
import { evaluateQuality } from '../../modules/video/quality/evaluate'
import { MetadataCard } from './MetadataCard'
import { PlayerPanel, type SkeletonOverlay } from './PlayerPanel'
import { Tabs, TabPanel } from '../../components/ui/Tabs'
import { BiomechanicsCard } from './BiomechanicsCard'
import { OverlayToggles } from './OverlayToggles'
import { SetupSteps } from './SetupSteps'
import { PoseCard } from './PoseCard'
import { QualityCard } from './QualityCard'
import { SessionDetails } from './SessionDetails'
import { studio, useStudio, type StudioState } from './studioStore'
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

  const poseDone = s.pose.status === 'done'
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

      {s.video && s.phase === 'ready' && poseDone && <OverlayToggles s={s} />}

      {s.video && s.phase === 'ready' && (
        <>
          <Tabs
            label="Bagian studio"
            value={s.tab}
            onChange={(t) => studio.setTab(t)}
            items={[
              { key: 'hasil', label: 'Hasil', icon: <BarChart3 size={15} aria-hidden /> },
              {
                key: 'kualitas',
                label: 'Kualitas',
                icon: <ClipboardCheck size={15} aria-hidden />,
                badge: report && report.overall !== 'ready' ? <span className="size-1.5 rounded-full bg-warn" aria-label="ada peringatan" /> : undefined,
              },
              { key: 'sesi', label: 'Sesi', icon: <Info size={15} aria-hidden /> },
            ]}
          />
          <TabPanel id="hasil" active={s.tab === 'hasil'}>
            {poseDone ? (
              <>
                <PoseDoneBar s={s} />
                <BiomechanicsCard s={s} />
              </>
            ) : (
              <SetupSteps s={s} report={report} />
            )}
          </TabPanel>
          <TabPanel id="kualitas" active={s.tab === 'kualitas'}>
            <QualityCard s={s} report={report} />
            {poseDone && <PoseCard s={s} />}
          </TabPanel>
          <TabPanel id="sesi" active={s.tab === 'sesi'}>
            <SessionDetails s={s} />
            <MetadataCard s={s} />
          </TabPanel>
        </>
      )}
      {s.video && s.phase !== 'ready' && <MetadataCard s={s} />}
    </div>
  )
}

const fmt = (v: number, d = 0) => v.toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d })

/** Ringkasan satu baris hasil AI di tab Hasil (detail lengkap di tab Kualitas). */
function PoseDoneBar({ s }: { s: StudioState }) {
  const p = s.pose
  const seg = s.segment
  const stale =
    seg && p.segment && (Math.abs(p.segment.start - seg.start) > 0.01 || Math.abs(p.segment.end - Math.min(seg.end, seg.start + MAX_SEGMENT_SEC)) > 0.01)
  return (
    <div className="rounded-2xl border border-line bg-surface p-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 text-xs text-ink-2">
          <p className="text-sm font-medium text-ink">Analisis AI selesai</p>
          <p className="tabular-nums">
            {p.summary ? `${fmt(p.summary.analyzed)} frame · pose ${p.summary.poseDetectedPct === null ? '—' : `${fmt(p.summary.poseDetectedPct)}%`}` : ''}
            {p.stats ? ` · ${fmt(p.stats.elapsedMs / 1000, 1)} s · ${p.stats.delegate ?? ''}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void studio.startPose()}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-line px-3 text-sm text-ink-2"
        >
          <RotateCcw size={15} aria-hidden /> Ulangi
        </button>
      </div>
      {stale && <p className="mt-2 text-xs text-warn">Segmen sudah diubah — ketuk Ulangi agar hasil sesuai segmen sekarang.</p>}
    </div>
  )
}
