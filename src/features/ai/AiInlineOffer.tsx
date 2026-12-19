import { BrainCircuit, Download, Loader2 } from 'lucide-react'
import { useEffect } from 'react'
import { formatBytes } from '../../lib/format'
import { AI_TOTAL_APPROX_BYTES } from '../../modules/pose/assets'
import { useOnlineStatus } from '../../modules/pwa/useOnlineStatus'
import { ai, useAi } from './aiStore'

/**
 * Tawaran pasang model AI satu baris di halaman Video (11C) — pengganti kartu "Kesiapan offline".
 * Tidak tampil bila model sudah terpasang atau browser tidak mendukung.
 */
export function AiInlineOffer() {
  const s = useAi()
  const online = useOnlineStatus()
  useEffect(() => {
    if (s.status === 'checking') void ai.refresh()
  }, [s.status])
  if (s.status === 'installed' || s.status === 'unsupported' || s.status === 'checking') return null
  const pct = s.progress && s.progress.totalBytes > 0 ? Math.min(100, (s.progress.loadedBytes / s.progress.totalBytes) * 100) : 0
  return (
    <div className="rounded-2xl border border-line bg-surface px-3 py-2.5" data-ai-offer={s.status}>
      {s.status === 'installing' ? (
        <div className="space-y-1.5" aria-live="polite">
          <p className="flex items-center gap-2 text-sm text-ink-2">
            <Loader2 size={15} className="animate-spin" aria-hidden /> Memasang model AI… {Math.round(pct)}%
          </p>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full bg-volt transition-[width]" style={{ width: `${pct}%` }} />
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <BrainCircuit size={18} className="shrink-0 text-ink-3" aria-hidden />
          <p className="min-w-0 flex-1 text-xs text-ink-2">
            Model AI belum terpasang — dibutuhkan untuk analisa, lalu jalan offline.
            {s.status === 'error' && <span className="block text-bad">{s.error}</span>}
            {!online && <span className="block text-warn">Sambungkan internet untuk memasang.</span>}
          </p>
          <button
            type="button"
            disabled={!online}
            onClick={() => void ai.install()}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-volt px-2.5 py-1.5 text-xs font-semibold text-volt-ink disabled:opacity-40"
            data-ai-install
          >
            <Download size={13} aria-hidden /> Pasang (±{formatBytes(AI_TOTAL_APPROX_BYTES)})
          </button>
        </div>
      )}
    </div>
  )
}
