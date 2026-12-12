import { HeartPulse } from 'lucide-react'
import { Card } from '../components/ui/Card'
import { PageHeader } from '../components/ui/PageHeader'
import { PhaseNotice } from '../components/ui/PhaseNotice'

const FIELDS = ['Tanggal', 'Jarak', 'Pace rata-rata', 'HR rata-rata', 'HR maksimum', 'Cadence', 'RPE', 'Kondisi tubuh', 'Catatan']

export default function JournalPage() {
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Road To 40" title="Performance Journal" />

      <PhaseNotice phase={5}>
        Input manual data latihan yang dapat dikaitkan dengan hasil analisis video. Integrasi Zepp, Amazfit, dan
        Strava tidak termasuk MVP.
      </PhaseNotice>

      <Card title="Data yang akan dicatat" icon={<HeartPulse size={14} aria-hidden />}>
        <div className="flex flex-wrap gap-2">
          {FIELDS.map((f) => (
            <span key={f} className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-xs text-ink-2">
              {f}
            </span>
          ))}
        </div>
      </Card>
    </div>
  )
}
