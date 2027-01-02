import { BrainCircuit, CheckCircle2, Download, Loader2, Trash2, WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Card } from '../../components/ui/Card'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { formatBytes } from '../../lib/format'
import { AI_TOTAL_APPROX_BYTES, MEDIAPIPE_VERSION } from '../../modules/pose/assets'
import { useOnlineStatus } from '../../modules/pwa/useOnlineStatus'
import { ai, useAi } from './aiStore'

/**
 * Pasang / hapus model AI. `compact` dipakai di Video Studio (tanpa tombol hapus).
 */
export function AiModelCard({ compact = false }: { compact?: boolean }) {
  const s = useAi()
  const online = useOnlineStatus()
  const [confirmRemove, setConfirmRemove] = useState(false)

  useEffect(() => {
    if (s.status === 'checking') void ai.refresh()
  }, [s.status])

  const pct = s.progress && s.progress.totalBytes > 0 ? Math.min(100, (s.progress.loadedBytes / s.progress.totalBytes) * 100) : 0
  const badge =
    s.status === 'installed' ? (
      <StatusBadge tone="ok">Terpasang</StatusBadge>
    ) : s.status === 'installing' ? (
      <StatusBadge tone="volt">Memasang…</StatusBadge>
    ) : s.status === 'checking' ? (
      <StatusBadge tone="none">Memeriksa…</StatusBadge>
    ) : s.status === 'unsupported' ? (
      <StatusBadge tone="bad">Tidak didukung</StatusBadge>
    ) : (
      <StatusBadge tone="warn">Belum terpasang</StatusBadge>
    )

  return (
    <Card title="Model AI" icon={<BrainCircuit size={14} aria-hidden />} action={badge}>
      {s.status === 'installed' ? (
        <div className="space-y-3 text-sm">
          <p className="flex items-start gap-2 text-ink-2">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-ok" aria-hidden />
            Pose Landmarker Lite tersimpan di HP. Deteksi pose berjalan sepenuhnya offline.
          </p>
          {!compact && (
            <>
              <p className="text-xs text-ink-3">
                MediaPipe {MEDIAPIPE_VERSION} · ±{formatBytes(AI_TOTAL_APPROX_BYTES)}
              </p>
              {confirmRemove ? (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="text-ink-2">Hapus model? Analisa AI tidak bisa dipakai sampai dipasang lagi.</span>
                  <button type="button" onClick={() => void ai.remove().then(() => setConfirmRemove(false))} className="font-medium text-bad">
                    Ya, hapus
                  </button>
                  <button type="button" onClick={() => setConfirmRemove(false)} className="font-medium text-ink-2">
                    Batal
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmRemove(true)} className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2">
                  <Trash2 size={13} aria-hidden /> Hapus model dari HP
                </button>
              )}
            </>
          )}
        </div>
      ) : s.status === 'installing' ? (
        <div className="space-y-2" aria-live="polite">
          <p className="flex items-center gap-2 text-sm text-ink-2">
            <Loader2 size={16} className="animate-spin" aria-hidden />
            {s.progress ? `${s.progress.current} · ${formatBytes(s.progress.loadedBytes)} / ${formatBytes(s.progress.totalBytes)}` : 'Menyiapkan…'}
          </p>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full bg-volt transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          <button type="button" onClick={() => ai.cancelInstall()} className="text-xs font-medium text-ink-2 underline">
            Batalkan
          </button>
        </div>
      ) : s.status === 'unsupported' ? (
        <p className="text-sm text-ink-2">Browser ini tidak mendukung penyimpanan model (Cache Storage). Perbarui browser atau sistem HP ke versi terbaru.</p>
      ) : (
        <div className="space-y-3 text-sm">
          <p className="text-ink-2">
            Deteksi pose membutuhkan model AI ±{formatBytes(AI_TOTAL_APPROX_BYTES)}. Diunduh sekali, lalu tersimpan di HP dan bekerja tanpa
            internet. Disarankan memakai Wi-Fi.
          </p>
          {s.status === 'error' && <p className="text-bad">{s.error}</p>}
          {!online && (
            <p className="flex items-center gap-1.5 text-xs text-warn">
              <WifiOff size={13} aria-hidden /> Sedang offline. Sambungkan internet untuk memasang.
            </p>
          )}
          <button
            type="button"
            disabled={!online || s.status === 'checking'}
            onClick={() => void ai.install()}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-volt font-semibold text-volt-ink disabled:opacity-40"
          >
            <Download size={17} aria-hidden /> Pasang model AI
          </button>
        </div>
      )}
    </Card>
  )
}
