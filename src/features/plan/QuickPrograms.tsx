/** 12C: pilihan program cepat sekali ketuk (tanpa isi asesmen). */
import { Zap } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { QUICK_PROGRAMS, type QuickId } from '../../modules/plan'

export function QuickPrograms({ onPick }: { onPick: (id: QuickId) => void }) {
  return (
    <Card title="Program cepat" icon={<Zap size={14} aria-hidden />}>
      <p className="mb-2 text-xs text-ink-2">Malas isi asesmen? Pilih satu — volume, VDOT, zona HR, cedera & umur dibaca otomatis dari riwayat. Coach tetap mengecek sebelum disimpan.</p>
      <div className="grid grid-cols-2 gap-2" data-quick-programs>
        {QUICK_PROGRAMS.map((p) => (
          <button key={p.id} type="button" onClick={() => onPick(p.id)} className="rounded-xl border border-line bg-surface-2 p-2.5 text-left" data-quick-program={p.id}>
            <p className="text-sm font-medium text-ink">{p.title}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-ink-3">{p.hint}</p>
          </button>
        ))}
      </div>
    </Card>
  )
}
