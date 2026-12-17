import { Camera, Film, ShieldCheck } from 'lucide-react'
import { Card } from '../components/ui/Card'
import { PageHeader } from '../components/ui/PageHeader'
import { useStudio } from '../features/studio/studioStore'
import { VideoStudio } from '../features/studio/VideoStudio'
import { VideoNav } from '../features/studio/VideoNav'

const TIPS = [
  'Side view untuk sudut sendi (bidang sagital). Front/rear view untuk alignment & simetri.',
  'Seluruh tubuh — kepala sampai kaki — terlihat sepanjang klip.',
  'Kamera diam (tripod/diletakkan), setinggi pinggul; biarkan pelari melintas.',
  'Pencahayaan cukup; shutter cepat mengurangi motion blur.',
  'Rekam 8-bit standar (bukan D-Log M/HLG 10-bit), H.264 jika tersedia.',
  'Pindahkan file asli (USB/DJI Mimo/Drive) — aplikasi chat mengompres & mengubah FPS.',
]

export default function NewAnalysisPage() {
  const { phase } = useStudio()
  return (
    <div className="space-y-3">
      <PageHeader eyebrow="Analisa video" title="Analisis Baru" />
      <VideoNav active="analysis" />

      <VideoStudio />

      {phase === 'empty' && (
        <>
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
              Dioptimalkan untuk DJI Osmo Action 5 Pro (MP4, 1080p–4K, 25 FPS utama). Resolusi, FPS, dan codec dibaca dari
              file; nilai yang tidak dapat dipastikan ditandai “tidak diketahui”.
            </p>
          </Card>

          <Card title="Privasi" icon={<ShieldCheck size={14} aria-hidden />}>
            <p className="text-sm text-ink-2">
              Video diproses langsung di perangkat dan tidak pernah diunggah atau diarsipkan. Yang disimpan hanya
              metadata, landmark, dan hasil analisis.
            </p>
          </Card>
        </>
      )}
    </div>
  )
}
