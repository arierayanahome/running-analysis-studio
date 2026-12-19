import { Camera, ShieldCheck } from 'lucide-react'
import { hrefFor } from '../app/router'
import { Card } from '../components/ui/Card'
import { PageHeader } from '../components/ui/PageHeader'
import { useStudio } from '../features/studio/studioStore'
import { VideoStudio } from '../features/studio/VideoStudio'

const TIPS = [
  'Side view untuk sudut sendi (bidang sagital). Front/rear view untuk alignment & simetri.',
  'Seluruh tubuh — kepala sampai kaki — terlihat sepanjang klip.',
  'Kamera diam (tripod/diletakkan), setinggi pinggul; biarkan pelari melintas.',
  'Pencahayaan cukup; shutter cepat mengurangi motion blur.',
  'Rekam 8-bit standar (bukan D-Log M/HLG 10-bit), H.264 jika tersedia.',
  'Pindahkan file asli (USB/DJI Mimo/Drive) — aplikasi chat mengompres & mengubah FPS.',
]

/** #analysis — 11C: tanpa sub-menu; kembali ke daftar Video lewat tautan di judul. Tips perekaman (+ info kamera DJI) terlipat. */
export default function NewAnalysisPage() {
  const { phase } = useStudio()
  return (
    <div className="space-y-3">
      <PageHeader
        eyebrow="Video"
        title="Analisa video baru"
        action={
          <a href={hrefFor('history')} className="text-sm text-ink-2" data-analysis-back>
            ← Riwayat
          </a>
        }
      />

      <VideoStudio />

      {phase === 'empty' && (
        <>
          <Card>
            <details data-recording-tips>
              <summary className="flex cursor-pointer list-none items-center gap-2 text-[12px] font-medium uppercase tracking-wide text-ink-2">
                <Camera size={14} aria-hidden /> Persiapan perekaman
                <span className="ml-auto text-[11px] font-normal normal-case tracking-normal text-ink-3">6 tips · kamera</span>
              </summary>
              <ul className="mt-3 space-y-2 text-sm text-ink-2">
                {TIPS.map((t) => (
                  <li key={t} className="flex gap-2">
                    <span aria-hidden className="mt-2 size-1 shrink-0 rounded-full bg-volt" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 border-t border-line pt-3" data-camera-info>
                <p className="text-xs font-medium text-ink-3">Kamera utama</p>
                <p className="mt-1 text-sm text-ink-2">
                  Dioptimalkan untuk DJI Osmo Action 5 Pro (MP4, 1080p–4K, 25 FPS utama). Resolusi, FPS, dan codec dibaca dari file; nilai yang
                  tidak dapat dipastikan ditandai “tidak diketahui”.
                </p>
              </div>
            </details>
          </Card>

          <Card title="Privasi" icon={<ShieldCheck size={14} aria-hidden />}>
            <p className="text-sm text-ink-2">
              Video diproses langsung di perangkat dan tidak pernah diunggah atau diarsipkan. Yang disimpan hanya
              metadata, landmark, dan hasil analisa.
            </p>
          </Card>
        </>
      )}
    </div>
  )
}
