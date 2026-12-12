import { Construction } from 'lucide-react'

/** Penanda eksplisit bahwa fitur belum berfungsi (aturan kerja §17 butir 12). */
export function PhaseNotice({ phase, children }: { phase: number; children: string }) {
  return (
    <div className="flex gap-3 rounded-2xl border border-dashed border-line-strong bg-surface/60 p-4">
      <Construction size={20} className="mt-0.5 shrink-0 text-warn" aria-hidden />
      <div className="text-sm">
        <p className="font-medium text-ink">Belum tersedia — Phase {phase}</p>
        <p className="mt-1 text-ink-2">{children}</p>
      </div>
    </div>
  )
}
