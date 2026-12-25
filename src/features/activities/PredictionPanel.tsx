import { Timer } from 'lucide-react'
import { useToday } from '../../lib/today'
import { useMemo } from 'react'
import { Card } from '../../components/ui/Card'
import { bestSegments, checkTarget, formatRaceTime, predict, predictionSeries, type PredictInput } from '../../modules/insights'
import { getActivePlan, pacesFrom } from '../../modules/plan'
import { EMPTY_PHYSIO, PHYSIO_KEY, type PhysioSettings } from '../../modules/physio'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'
import type { PlanRace, RunType } from '../../modules/storage/types'
import { classifyRun, CONFIDENCE_LABEL, paceReference, shiftMonth } from '../../modules/streams'
import { CONF_TONE, PredictionBody } from '../home/PredictionCard'

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const DISTANCES = [5, 10, 21.1]

async function load(today: string) {
  const db = getDb()
  const [activities, streams, active, physio] = await Promise.all([db.activities.toArray(), db.activityStreams.toArray(), getActivePlan(db), getSetting<PhysioSettings>(db, PHYSIO_KEY, EMPTY_PHYSIO)])
  const ref = paceReference(active ? pacesFrom(active.plan.start.ref) : null, activities, Date.now())
  const byId = new Map(streams.map((s) => [s.activityId, s]))
  const types = new Map<string, RunType>()
  activities.forEach((a) => {
    if (a.runType) types.set(a.id, a.runType.type)
    else if (byId.has(a.id)) types.set(a.id, classifyRun(byId.get(a.id)!, ref).type)
  })
  const from = Date.parse(`${shiftMonth(today.slice(0, 7), -6)}-01T00:00:00Z`) - 42 * 86_400_000
  const race: PlanRace | null = active?.plan.races.filter((r) => r.date >= today && r.goal !== 'fun').sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
  return { activities, types, segments: bestSegments(streams, from), race, maxHr: physio?.maxHr ?? null }
}

/** Prediksi waktu lomba: jarak lomba berikutnya + 5K/10K/21K + arah per bulan. */
export function PredictionPanel() {
  const today = useToday()
  const q = useLiveQuery(() => load(today), [today])
  const d = q.status === 'ready' ? q.data : null
  const view = useMemo(() => {
    if (!d) return null
    const base: Omit<PredictInput, 'asOf' | 'distanceKm'> = { activities: d.activities, types: d.types, segments: d.segments, maxHr: d.maxHr }
    const D = d.race?.distanceKm ?? 10
    const main = predict({ ...base, asOf: today, distanceKm: D })
    const target = d.race?.targetSec && main.confidence !== 'low' ? checkTarget(main, d.race.targetSec) : null
    const table = DISTANCES.map((km) => predict({ ...base, asOf: today, distanceKm: km }))
    const months = [5, 4, 3, 2, 1, 0].map((i) => shiftMonth(today.slice(0, 7), -i))
    const series = predictionSeries({ ...base, distanceKm: D }, months, today)
    return { main, target, table, series, D }
  }, [d, today])
  if (!d || !view) return null
  const { main, target, table, series, D } = view
  return (
    <Card title={`Prediksi ${d.race ? d.race.name : '10K'}`} icon={<Timer size={14} aria-hidden />}>
      <div className="space-y-3" data-prediction-panel>
        <PredictionBody p={main} target={target} hasTarget={!!d.race?.targetSec} />

        <details className="rounded-xl border border-line px-3 py-2" data-prediction-table>
          <summary className="cursor-pointer text-xs font-medium text-ink-2">Jarak lain (5K · 10K · 21K)</summary>
          <table className="mt-2 w-full text-xs">
            <tbody>
              {table.map((p) => (
                <tr key={p.distanceKm} className="border-t border-line first:border-0">
                  <td className="py-1.5 text-ink-3">{p.distanceKm.toLocaleString('id-ID')} km</td>
                  <td className="py-1.5 tabular-nums text-ink">{p.range ? `${formatRaceTime(p.range[0])}–${formatRaceTime(p.range[1])}` : '—'}</td>
                  <td className="py-1.5 text-right">
                    {p.range && <span className={`rounded-full border px-1.5 text-[10px] ${CONF_TONE[p.confidence]}`}>{CONFIDENCE_LABEL[p.confidence]}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>

        <details className="rounded-xl border border-line px-3 py-2" data-prediction-series>
          <summary className="cursor-pointer text-xs font-medium text-ink-2">Arah 6 bulan ({D.toLocaleString('id-ID')} km)</summary>
          <ul className="mt-2 space-y-1 text-xs">
            {series.map((s) => (
              <li key={s.ym} className="flex justify-between gap-2" data-series-month={s.ym}>
                <span className="text-ink-3">
                  {SHORT[Number(s.ym.slice(5, 7)) - 1]} {s.ym.slice(2, 4)}
                </span>
                <span className="tabular-nums text-ink">{s.timeSec !== null ? `±${formatRaceTime(s.timeSec)}` : '—'}</span>
                <span className="w-16 text-right">
                  {s.timeSec !== null && <span className={`rounded-full border px-1.5 text-[10px] ${CONF_TONE[s.confidence]}`}>{CONFIDENCE_LABEL[s.confidence]}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-ink-3">Tiap bulan memakai usaha tercepat 6 minggu sampai akhir bulan itu. Perubahan karena bulan itu tidak ada lari keras bukan berarti kemampuan turun.</p>
        </details>

        <ul className="space-y-1 text-[11px] text-ink-3">
          {main.notes.filter((n) => !n.includes('kemungkinan lebih cepat')).map((n) => (
            <li key={n}>• {n}</li>
          ))}
          <li>• Rumus Riegel (T₂ = T₁ × (D₂/D₁)^1,06) dari usaha tercepat. Usaha keras = lomba/tempo/interval atau HR rata-rata ≥ 88% HR maks tercatat.</li>
        </ul>
      </div>
    </Card>
  )
}
