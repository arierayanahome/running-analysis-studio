import { CONF_TONE, dd } from '../../components/ui/confTone'
import { EFFORT_LABEL, formatRaceTime, type Prediction, type TargetCheck } from '../../modules/insights'
import { formatPace } from '../../modules/journal'
import { CONFIDENCE_LABEL } from '../../modules/streams'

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

