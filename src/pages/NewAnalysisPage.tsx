import { Camera, Film, ShieldCheck } from 'lucide-react'
import { Card } from '../components/ui/Card'
import { PageHeader } from '../components/ui/PageHeader'
import { PhaseNotice } from '../components/ui/PhaseNotice'

const TIPS = [
  'Side view untuk sudut sendi (bidang sagital). Front/rear view untuk alignment & simetri.',
  'Seluruh tubuh — kepala sampai kaki — terlihat sepanjang klip.',
  'Kamera stabil (tripod/diletakkan), setinggi pinggul, tegak lurus arah lari.',
  'Pencahayaan cukup; shutter cepat mengurangi motion blur.',
  'Untuk analisis, rekam 8-bit standar (bukan D-Log M/HLG 10-bit), H.264 jika tersedia.',
]

export default function NewAnalysisPage() {
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Video Analysis Studio" title="Analisis Baru" />

      <PhaseNotice phase={2}>
        Upload video, playback slow motion, timeline, frame-by-frame, pemilihan segmen, dan Video Quality Check
        sedang dibangun. Deteksi pose AI menyusul di Phase 3.
      </PhaseNotice>

      <Card title="Persiapan perekaman" icon={<Camera size={14} aria-hidden />}>
        <ul className="space-y-2 text-sm text-ink-2">
          {TIPS.map((t) => (
            <li key={t} className="flex gap-2">
              <span aria-hidden className="mt-2 size-1 shrink-0 rounded-full bg-volt" />
              <span>{t}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Kamera utama" icon={<Film size={14} aria-hidden />}>
        <p className="text-sm text-ink-2">
          Dioptimalkan untuk DJI Osmo Action 5 Pro (MP4, 1080p–4K, 25 FPS utama). Resolusi, FPS, dan codec akan
          dibaca dari file; nilai yang tidak dapat dipastikan ditandai “tidak diketahui”.
        </p>
      </Card>

      <Card title="Privasi" icon={<ShieldCheck size={14} aria-hidden />}>
        <p className="text-sm text-ink-2">
          Video diproses langsung di perangkat dan tidak pernah diunggah atau diarsipkan. Yang disimpan hanya
          metadata, landmark, dan hasil analisis.
        </p>
      </Card>
    </div>
  )
}
