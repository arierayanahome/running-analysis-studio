import { ClipboardCheck, TriangleAlert } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import { DIST_LABEL, formatDuration, PHASE_LABEL, type PlanAssessment } from '../../modules/plan'
import type { PlanPhase } from '../../modules/storage/types'

const VERDICT: Record<string, { label: string; tone: string }> = {
  ok: { label: 'Target dalam jangkauan', tone: 'bg-ok/15 text-ok' },
  ambitious: { label: 'Target ambisius', tone: 'bg-warn/15 text-warn' },
  short: { label: 'Persiapan pendek', tone: 'bg-warn/15 text-warn' },
  unknown: { label: 'Tidak bisa dicek', tone: 'bg-line text-ink-2' },
  'no-target': { label: 'Tanpa target waktu', tone: 'bg-line text-ink-2' },
  fun: { label: 'Santai', tone: 'bg-sky-400/15 text-sky-300' },
}
export const PHASE_TONE: Record<PlanPhase, string> = {
  base: 'bg-sky-400/70',
  build: 'bg-volt/80',
  peak: 'bg-orange-400/80',
  taper: 'bg-violet-400/70',
  race: 'bg-rose-400/80',
  recovery: 'bg-ink-3/60',
}

/** Pratinjau sebelum disimpan: cek realistis per lomba + grafik volume mingguan. */
export function PlanPreview({ assessment, weeks, workouts }: { assessment: PlanAssessment; weeks: { week: string; phase: PlanPhase; km: number }[]; workouts: number }) {
  const max = Math.max(1, ...weeks.map((w) => w.km))
  return (
    <Card title="Pratinjau program" icon={<ClipboardCheck size={14} aria-hidden />}>
      <div data-plan-preview className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-surface-2 p-2">
          <p className="text-xs text-ink-3">Minggu</p>
          <p className="text-lg font-semibold tabular-nums">{weeks.length}</p>
        </div>
        <div className="rounded-xl bg-surface-2 p-2">
          <p className="text-xs text-ink-3">Puncak / minggu</p>
          <p className="text-lg font-semibold tabular-nums">{assessment.peakWeekKm.toLocaleString('id-ID')} km</p>
        </div>
        <div className="rounded-xl bg-surface-2 p-2">
          <p className="text-xs text-ink-3">Long run maks</p>
          <p className="text-lg font-semibold tabular-nums">{assessment.maxLongKm ? `${assessment.maxLongKm.toLocaleString('id-ID')} km` : '—'}</p>
        </div>
      </div>

      <div className="mt-3 flex h-20 items-end gap-px" aria-label="Volume rencana per minggu" role="img">
        {weeks.map((w) => (
          <div key={w.week} title={`${formatDate(w.week)} · ${PHASE_LABEL[w.phase]} · ${w.km} km`} className={`flex-1 rounded-t-sm ${PHASE_TONE[w.phase]}`} style={{ height: `${Math.max(4, (w.km / max) * 100)}%` }} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-2">
        {(Object.keys(PHASE_LABEL) as PlanPhase[]).map((p) => (
          <li key={p} className="flex items-center gap-1">
            <span className={`size-2 rounded-sm ${PHASE_TONE[p]}`} aria-hidden /> {PHASE_LABEL[p]}
          </li>
        ))}
      </ul>

      <ul className="mt-4 space-y-3">
        {assessment.races.map((r) => {
          const v = VERDICT[r.verdict]!
          return (
            <li key={r.race.id} data-race-assessment={r.verdict} className="rounded-xl bg-surface-2 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{r.race.name}</p>
                  <p className="text-xs text-ink-2">
                    {formatDate(r.race.date)} · {r.race.distanceKm.toLocaleString('id-ID')} km ({DIST_LABEL[r.cls]}){r.verdict === 'fun' ? '' : ` · ${r.weeks} minggu persiapan`}
                    {r.race.targetSec ? ` · target ${formatDuration(r.race.targetSec)}` : ''}
                  </p>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${v.tone}`}>{v.label}</span>
              </div>
              {r.messages.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-ink-2">
                  {r.messages.map((m) => (
                    <li key={m}>• {m}</li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>

      {assessment.warnings.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {assessment.warnings.map((w) => (
            <li key={w} className="flex gap-2 text-xs text-warn">
              <TriangleAlert size={13} className="mt-0.5 shrink-0" aria-hidden /> {w}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-ink-3">
        {workouts} sesi terjadwal. Perkiraan waktu dihitung dari satu lari acuan (rumus Riegel) dan tidak memperhitungkan hasil latihan — bukan prediksi pasti. Program ini panduan
        umum, bukan pengganti pelatih atau saran medis.
      </p>
    </Card>
  )
}
