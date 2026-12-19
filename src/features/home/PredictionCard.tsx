import { Timer } from 'lucide-react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { EFFORT_LABEL, formatRaceTime, type Prediction, type TargetCheck } from '../../modules/insights'
import { formatPace } from '../../modules/journal'
import { CONFIDENCE_LABEL, type Confidence } from '../../modules/streams'

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
export const dd = (iso: string) => `${Number(iso.slice(8, 10))} ${SHORT[Number(iso.slice(5, 7)) - 1]}`
export const CONF_TONE: Record<Confidence, string> = { high: 'border-ok/40 text-ok', medium: 'border-warn/40 text-warn', low: 'border-line text-ink-3' }
const kmLabel = (km: number) => `${km.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km`

/** Isi prediksi (dipakai Beranda & Progres). */
export function PredictionBody({ p, target, hasTarget }: { p: Prediction; target: TargetCheck | null; hasTarget: boolean }) {
  if (p.timeSec === null || !p.range) return <p className="text-sm text-ink-2">{p.notes[0]}</p>
  const b = p.basis!
  return (
    <div className="space-y-2" data-prediction data-confidence={p.confidence}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-2xl font-semibold tabular-nums text-ink" data-prediction-range>
            {formatRaceTime(p.range[0])}–{formatRaceTime(p.range[1])}
          </p>
          <p className="text-xs text-ink-2">
            pace {formatPace(p.range[0] / p.distanceKm)}–{formatPace(p.range[1] / p.distanceKm)} /km
          </p>
        </div>
        <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] ${CONF_TONE[p.confidence]}`} title="Tingkat keyakinan">
          {CONFIDENCE_LABEL[p.confidence]}
        </span>
      </div>
      {target ? (
        <p className={`rounded-lg px-2 py-1 text-xs ${target.status === 'behind' ? 'bg-warn/10 text-ink' : 'bg-ok/10 text-ink'}`} data-prediction-target={target.status}>
          {target.text}
        </p>
      ) : (
        hasTarget && <p className="text-xs text-ink-3">Keyakinan rendah — perbandingan dengan target belum ditampilkan.</p>
      )}
      <p className="text-xs text-ink-3" data-prediction-basis>
        Dasar: {b.name} · {dd(b.date)} · {b.kind === 'segment' ? `segmen ${kmLabel(b.km)} tercepat` : kmLabel(b.km)} {formatRaceTime(b.timeSec)} · {EFFORT_LABEL[b.level]}
      </p>
      {p.basis?.level === 'easy' && <p className="text-xs text-ink-2">{p.notes[0]}</p>}
    </div>
  )
}

export function PredictionCard({ p, target, raceName, hasTarget }: { p: Prediction; target: TargetCheck | null; raceName: string | null; hasTarget: boolean }) {
  return (
    <Card
      title={`Prediksi ${raceName ?? `${p.distanceKm.toLocaleString('id-ID')}K`}`}
      icon={<Timer size={14} aria-hidden />}
      action={
        <a href={hrefFor('runs', 'progress', 'prediction')} className="text-xs font-medium text-volt">
          Detail
        </a>
      }
    >
      <div data-home-prediction>
        <PredictionBody p={p} target={target} hasTarget={hasTarget} />
      </div>
    </Card>
  )
}
