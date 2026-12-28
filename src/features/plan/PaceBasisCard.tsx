/**
 * 0.11.5 — kartu dasar pace di Jadwal (lihat paceBasis.ts):
 * belum memilih → usulan "Samakan dengan prediksi 10K" (pace lama → baru, Pakai / Tetap);
 * prediksi → baris dasar pace + Kembali ke acuan lama; acuan lama → tautan Pakai prediksi.
 */
import { Undo2 } from 'lucide-react'
import { formatDate } from '../../lib/format'
import { formatRaceTime, type EffortLevel } from '../../modules/insights'
import { formatPaceRange, pacesFrom, racePace, REPACE_MIN_SEC } from '../../modules/plan'
import type { PlanRace, PlanWorkout, TrainingPlan } from '../../modules/storage/types'
import { CONFIDENCE_LABEL } from '../../modules/streams/monthly'
import { useLiveQuery } from '../../modules/storage/useLiveQuery'
import { hasPaceProposal, loadPaceBasis, paceAction, switchPace } from './paceBasis'

const LEVEL: Record<EffortLevel, string> = { hard: 'usaha keras', moderate: 'usaha sedang', easy: 'santai' }
const kmT = (v: number) => `${v.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km`
const pr = (p: [number, number]) => formatPaceRange(p).replace(' /km', '')
const sec = (d: number) => `${d > 0 ? '+' : '−'}${Math.abs(d)} dtk/km`

export function PaceBasisCard({ plan, workouts, today }: { plan: TrainingPlan; workouts: readonly PlanWorkout[]; today: string }) {
  const q = useLiveQuery(() => loadPaceBasis(today), [today, plan.updatedAt])
  const pb = q.status === 'ready' ? q.data : null
  if (!pb || !plan.start.ref) return null
  const { pred, ref } = pb
  const conf = CONFIDENCE_LABEL[pred.confidence]
  const race: PlanRace | null = plan.races.filter((r) => r.date >= today && r.goal !== 'fun').sort((a, b) => a.date.localeCompare(b.date))[0] ?? null

  if (plan.paceMode === 'prediction') {
    return (
      <div className="mt-2 rounded-xl bg-surface-2 p-2.5 text-xs text-ink-2" data-pace-basis="prediction">
        {ref ? (
          <p>
            Dasar pace: <b className="font-semibold text-ink">prediksi 10K {formatRaceTime(pred.timeSec!)}</b> · {conf} · sama dengan Prediksi di Beranda. Diperbarui otomatis bila prediksi bergeser ≥ {REPACE_MIN_SEC} dtk/km.
          </p>
        ) : (
          <p data-pace-low>
            Dasar pace tetap {pacesFrom(plan.start.ref) ? `setara 10K ${formatRaceTime(pacesFrom(plan.start.ref)!.p10 * 10)}` : ''} — prediksi masih {conf} (hanya lari santai). Tempo atau lomba tes akan memperbaruinya.
          </p>
        )}
        {race?.targetSec && pred.timeSec !== null && Math.abs(race.distanceKm - 10) < 0.3 && (
          <p className="mt-1">
            Target {race.name} {formatRaceTime(race.targetSec)} {race.targetSec < pred.timeSec ? `lebih cepat ${formatRaceTime(pred.timeSec - race.targetSec)} dari prediksi` : race.targetSec > pred.timeSec ? `lebih lambat ${formatRaceTime(race.targetSec - pred.timeSec)} dari prediksi` : 'sama dengan prediksi'}.
          </p>
        )}
        <button type="button" onClick={() => void paceAction('back', today)} className="mt-1.5 inline-flex items-center gap-1 font-medium text-volt" data-pace-back>
          <Undo2 size={12} aria-hidden /> Kembali ke acuan lama
        </button>
      </div>
    )
  }

  if (!ref) return null
  const a = pacesFrom(plan.start.ref)
  const b = pacesFrom(ref)
  if (!a || !b) return null
  const delta = b.p10 - a.p10

  if (plan.paceMode === 'ref')
    return (
      <button type="button" onClick={() => void paceAction('apply', today)} className="mt-1 text-left text-xs font-medium text-volt" data-pace-apply>
        Pakai prediksi 10K {formatRaceTime(pred.timeSec!)} ({conf}) sebagai dasar pace — sama dengan Beranda
      </button>
    )

  if (!hasPaceProposal(plan, ref)) return null
  const { rp } = switchPace(plan, workouts, ref, 'prediction', today)
  const basis = pred.basis!
  const rows: [string, [number, number], [number, number]][] = [
    ['Easy & long', a.easy, b.easy],
    ['Tempo', a.tempo, b.tempo],
    ['Interval', a.interval, b.interval],
  ]
  const rpOld = race ? racePace(race, plan.start.ref) : null
  const rpNew = race ? racePace(race, ref) : null
  return (
    <section className="mt-2 rounded-2xl border border-volt/50 bg-surface p-3" data-pace-basis="pending">
      <p className="flex items-center text-[10px] uppercase tracking-wider text-ink-3">
        Dasar pace program <span className="ml-auto font-semibold normal-case tracking-normal text-volt">Usulan</span>
      </p>
      <p className="mt-1 text-[15px] font-semibold text-ink">Samakan dengan prediksi 10K: {formatRaceTime(pred.timeSec!)}</p>
      <p className="mt-0.5 text-xs text-ink-2">
        Keyakinan <b className={pred.confidence === 'high' ? 'font-semibold text-ok' : 'font-semibold text-warn'}>{conf}</b> · dasar: {basis.kind === 'segment' ? `segmen ${kmT(basis.km)} di ${basis.name}` : `${basis.name} ${kmT(basis.km)}`}, {formatDate(basis.date)} ({LEVEL[basis.level]}) · {pred.considered} lari &amp; segmen dalam 42 hari
      </p>
      <div className="mt-2 rounded-xl bg-surface-2 p-2.5" data-pace-preview>
        <p className="text-xs text-ink-2">
          Pace sesi mendatang (/km) · <b className={delta > 0 ? 'font-semibold text-warn' : 'font-semibold text-ok'} data-pace-delta>{sec(delta)}</b>
        </p>
        <table className="mt-1 w-full text-xs tabular-nums">
          <tbody>
            {rows.map(([label, o, n]) => (
              <tr key={label} className="border-t border-line">
                <td className="py-1 text-ink-2">{label}</td>
                <td className="py-1 text-right text-ink-3 line-through">{pr(o)}</td>
                <td className="py-1 text-right font-semibold text-ink">{pr(n)}</td>
              </tr>
            ))}
            {race && rpNew !== null && (
              <tr className="border-t border-line">
                <td className="py-1 text-ink-2">Pace lomba{race.targetSec ? ` · target ${formatRaceTime(race.targetSec)}` : ''}</td>
                <td className="py-1 text-right text-ink-3">{race.targetSec || rpOld === null ? '' : <span className="line-through">{pr([rpOld, rpOld])}</span>}</td>
                <td className="py-1 text-right font-semibold text-ink">{pr([rpNew, rpNew])}{race.targetSec ? ' · tetap' : ''}</td>
              </tr>
            )}
          </tbody>
        </table>
        <p className="mt-1.5 text-[11px] text-ink-3" data-pace-count>
          {rp?.changed.length ?? 0} sesi berubah. Tidak disentuh: sesi lampau/selesai, sesi yang kamu edit, pace dari target lomba.
        </p>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void paceAction('apply', today)} className="h-9 rounded-full bg-volt text-xs font-semibold text-volt-ink" data-pace-apply>
          Pakai prediksi
        </button>
        <button type="button" onClick={() => void paceAction('keep', today)} className="h-9 rounded-full border border-line text-xs text-ink-2" data-pace-keep>
          Tetap acuan lama
        </button>
      </div>
      <p className="mt-1.5 text-[11px] text-ink-3">Belum dipilih = pace tetap seperti sekarang.</p>
    </section>
  )
}
