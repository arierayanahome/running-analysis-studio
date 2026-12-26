import { Download, Loader2, Video } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { formatBytes } from '../../lib/format'
import { AI_TOTAL_APPROX_BYTES } from '../../modules/pose/assets'
import { useOnlineStatus } from '../../modules/pwa/useOnlineStatus'
import { ai, useAi } from '../ai/aiStore'

export const RECORD_TIPS = [
  'Dari samping untuk sudut sendi, atau depan/belakang untuk simetri',
  'Seluruh badan terlihat, kamera diam setinggi pinggul',
  'Cahaya cukup · rekam H.264, Video HDR/10-bit mati',
]

function Step({ n, on, title, children, action }: { n: number; on?: boolean; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <li className="flex gap-3 border-t border-line py-2.5 first:border-t-0 first:pt-0 last:pb-0" data-start-step={n}>
      <span className={cn('grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold', on ? 'bg-volt text-volt-ink' : 'bg-surface-2 text-ink-2')}>{n}</span>
      <div className="min-w-0 flex-1 text-sm text-ink">
        {title}
        {children}
      </div>
      {action}
    </li>
  )
}

/** 14X: pengguna baru — urutan pasang model → rekam → pilih video dalam satu kartu (tips rekam terlihat sebelum merekam). */
export function StartSteps() {
  const s = useAi()
  const online = useOnlineStatus()
  useEffect(() => {
    if (s.status === 'checking') void ai.refresh()
  }, [s.status])
  const needModel = s.status !== 'installed' && s.status !== 'unsupported' && s.status !== 'checking'
  const pct = s.progress && s.progress.totalBytes > 0 ? Math.min(100, (s.progress.loadedBytes / s.progress.totalBytes) * 100) : 0
  const first = needModel ? 1 : 0
  return (
    <Card title="Mulai analisa teknik lari" icon={<Video size={14} aria-hidden />}>
      <ol data-start-steps>
        {needModel && (
          <Step
            n={1}
            on
            title="Pasang model AI"
            action={
              s.status === 'installing' ? undefined : (
                <button type="button" disabled={!online} onClick={() => void ai.install()} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-volt px-3 text-xs font-semibold text-volt-ink disabled:opacity-40" data-ai-install>
                  <Download size={13} aria-hidden /> Pasang
                </button>
              )
            }
          >
            {s.status === 'installing' ? (
              <span className="mt-1 block" aria-live="polite">
                <span className="flex items-center gap-1.5 text-xs text-ink-2">
                  <Loader2 size={13} className="animate-spin" aria-hidden /> Memasang… {Math.round(pct)}%
                </span>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <span className="block h-full bg-volt" style={{ width: `${pct}%` }} />
                </span>
              </span>
            ) : (
              <span className="mt-0.5 block text-xs text-ink-3">
                ±{formatBytes(AI_TOTAL_APPROX_BYTES)}, sekali saja. Setelah itu analisa jalan offline.
                {s.status === 'error' && <span className="block text-bad">{s.error}</span>}
                {!online && <span className="block text-warn">Sambungkan internet untuk memasang.</span>}
              </span>
            )}
          </Step>
        )}
        <Step n={first + 1} on={!needModel} title="Rekam lari 10–20 detik">
          <ul className="mt-1 space-y-0.5 text-xs text-ink-2" data-start-tips>
            {RECORD_TIPS.map((t) => (
              <li key={t} className="flex gap-1.5">
                <span aria-hidden className="mt-1.5 size-1 shrink-0 rounded-full bg-volt" />
                {t}
              </li>
            ))}
          </ul>
        </Step>
        <Step n={first + 2} title="Pilih video dari galeri">
          <span className="mt-0.5 block text-xs text-ink-3">Diproses di HP ini — video tidak diunggah dan tidak disimpan.</span>
        </Step>
      </ol>
    </Card>
  )
}
