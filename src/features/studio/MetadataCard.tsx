import { Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card } from '../../components/ui/Card'
import { formatBytes, formatDate, orUnknown } from '../../lib/format'
import { capsText } from '../../modules/video/capabilities'
import { formatClock } from '../../modules/video/frameClock'
import type { StudioState } from './studioStore'

const fmtFps = (v: number) => `${v.toLocaleString('id-ID', { maximumFractionDigits: 3 })} FPS`

export function MetadataCard({ s }: { s: StudioState }) {
  const f = s.video?.file
  const info = s.video?.info ?? null
  const v = info?.video ?? null
  const el = s.element
  if (!f) return null
  const width = el?.width ?? v?.displayWidth
  const height = el?.height ?? v?.displayHeight
  const decode = s.decode

  return (
    <Card title="Metadata video" icon={<Info size={14} aria-hidden />}>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
        <Row k="File">{f.name}</Row>
        <Row k="Ukuran">{formatBytes(f.sizeBytes)}</Row>
        <Row k="Container">{[f.mimeType, info?.majorBrand ? `brand ${info.majorBrand}` : null].filter(Boolean).join(' · ')}</Row>
        <Row k="Resolusi">{width && height ? `${width}×${height}` : 'Tidak diketahui'}</Row>
        <Row k="Orientasi">
          {width && height ? (height > width ? 'Potret' : 'Lanskap') : 'Tidak diketahui'}
          {v && v.rotation !== 0 ? ` (rotasi ${v.rotation}°)` : ''}
        </Row>
        <Row k="FPS sumber">{v?.timing ? `${fmtFps(v.timing.nominalFps)} · ${v.timing.constant ? 'konstan' : 'variabel'}` : 'Tidak diketahui'}</Row>
        <Row k="Jumlah frame">{orUnknown(v?.timing?.sampleCount, (n) => n.toLocaleString('id-ID'))}</Row>
        <Row k="Durasi">{el ? formatClock(el.duration) : orUnknown(info?.durationSec, formatClock)}</Row>
        <Row k="Codec">
          {v ? [v.codecString ?? v.codecTag, v.profileLabel, v.bitDepth ? `${v.bitDepth}-bit` : null].filter(Boolean).join(' · ') : 'Tidak diketahui'}
        </Row>
        <Row k="Keyframe">{v?.averageGop ? `tiap ±${Math.round(v.averageGop)} frame` : 'Tidak diketahui'}</Row>
        <Row k="Tanggal rekam">{info?.creationTime ? formatDate(info.creationTime.getTime()) : 'Tidak diketahui'}</Row>
        <Row k="Encoder">{v?.encoderName ?? 'Tidak diketahui'}</Row>
        <Row k="Pengaturan kamera">Tidak diketahui</Row>
        <Row k="Dekode HP">
          {!decode
            ? '…'
            : decode.canPlay === 'unknown'
              ? 'Tidak diketahui'
              : decode.canPlay === 'no'
                ? 'Tidak didukung'
                : [decode.smooth ? 'lancar' : decode.smooth === false ? 'mungkin tersendat' : null, decode.powerEfficient ? 'hardware' : null]
                    .filter(Boolean)
                    .join(' · ') || 'Didukung'}
        </Row>
        <Row k="Kemampuan HP">
          <span data-codec-caps>{s.caps ? capsText(s.caps) : '…'}</span>
        </Row>
      </dl>
      {s.video?.metadataNote && <p className="mt-3 text-xs text-warn">{s.video.metadataNote}</p>}
    </Card>
  )
}

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-ink-3">{k}</dt>
      <dd className="text-right tabular-nums break-words text-ink">{children}</dd>
    </>
  )
}
