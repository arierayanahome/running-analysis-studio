import { Check, Shapes } from 'lucide-react'
import { useState } from 'react'
import { Card } from '../../components/ui/Card'
import { ConfidenceBadge } from '../../components/ui/ConfidenceBadge'
import { formatPace } from '../../modules/journal'
import { setRunType } from '../../modules/activities'
import { getDb } from '../../modules/storage'
import type { Activity, PlanWorkout, RunType } from '../../modules/storage/types'
import { comparePlan, RUN_TYPE_HINT, RUN_TYPE_LABEL, RUN_TYPES, VERDICT_LABEL, type RunClassification } from '../../modules/streams'
import { clock } from '../../lib/format'

const nowMs = () => Date.now()

/**
 * Jenis lari: saran dari data (bila ada rekaman) → pengguna konfirmasi atau ganti.
 * Tanpa rekaman: pilih manual saja.
 */
export function RunTypeCard({ activity, cls, planned }: { activity: Activity; cls: RunClassification | null; planned: PlanWorkout[] }) {
  const confirmed = activity.runType?.type ?? null
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const save = async (t: RunType | null) => {
    setBusy(true)
    try {
      await setRunType(getDb(), activity.id, t, nowMs())
      setPicking(false)
    } finally {
      setBusy(false)
    }
  }
  const effective = confirmed ?? cls?.type ?? null
  const plannedRun = planned.find((w) => w.kind !== 'strength')
  const verdict = plannedRun && effective ? comparePlan(plannedRun, effective) : null

  // 11B: sudah dikonfirmasi → satu baris ringkas; alasan, dorongan cepat & batalkan ada di lipatan
  if (confirmed && !picking)
    return (
      <section className="snap-start rounded-2xl border border-line bg-surface px-3 py-2" data-run-type={confirmed} data-run-type-confirmed="true" data-run-type-compact>
        <div className="flex items-center gap-2">
          <Shapes size={14} className="shrink-0 text-ink-3" aria-hidden />
          <p className="min-w-0 flex-1 truncate text-sm text-ink">
            <span className="text-ink-3">Jenis: </span>
            <b className="font-semibold">{RUN_TYPE_LABEL[confirmed]}</b> <Check size={14} className="inline text-ok" aria-label="dikonfirmasi" />
            {plannedRun && verdict && <span className={verdict === 'match' ? 'text-ok' : 'text-warn'} data-plan-verdict={verdict}> · {VERDICT_LABEL[verdict]}</span>}
          </p>
          <button type="button" disabled={busy} onClick={() => setPicking(true)} className="shrink-0 rounded-full border border-line px-3 py-1 text-xs text-ink" data-change-run-type>
            Ganti
          </button>
        </div>
        <details className="mt-1 text-xs text-ink-2" data-run-type-more>
          <summary className="cursor-pointer text-ink-3">Detail{plannedRun ? ' & jadwal' : ''}</summary>
          {cls && cls.type !== confirmed && <p className="mt-1 text-ink-3">Saran app waktu itu: {RUN_TYPE_LABEL[cls.type]}.</p>}
          {plannedRun && (
            <p className="mt-1">
              Jadwal: <b className="text-ink">{plannedRun.title}</b>
              {plannedRun.distanceKm !== null ? ` ${plannedRun.distanceKm.toLocaleString('id-ID')} km` : ''}. Catatan saja, bukan penilaian.
            </p>
          )}
          {cls && (
            <ul className="mt-1 list-disc space-y-0.5 pl-5" data-run-type-reasons>
              {cls.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          {cls && cls.surges.length > 0 && <SurgeTable cls={cls} />}
          <button type="button" disabled={busy} onClick={() => save(null)} className="mt-1 py-1 text-ink-3 underline">
            Batalkan konfirmasi
          </button>
        </details>
      </section>
    )

  // 14U: belum dikonfirmasi tapi ada saran → banner 1 baris (Ringkasan lari tetap di atas lipatan); alasan & jadwal di lipatan
  if (!confirmed && cls && !picking)
    return (
      <section className="snap-start rounded-2xl border border-warn/40 bg-warn/10 px-3 py-2" data-run-type={cls.type} data-run-type-confirmed="false" data-run-type-banner>
        <div className="flex items-center gap-2">
          <Shapes size={14} className="shrink-0 text-ink-3" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-ink">
            <span className="text-ink-3">Saran jenis: </span>
            <b className="font-semibold">{RUN_TYPE_LABEL[cls.type]}</b> <ConfidenceBadge level={cls.confidence} lang="id" />
          </p>
          <button type="button" disabled={busy} onClick={() => save(cls.type)} className="shrink-0 rounded-full bg-volt px-3 py-1.5 text-xs font-semibold text-volt-ink" data-confirm-run-type>
            Konfirmasi
          </button>
          <button type="button" disabled={busy} onClick={() => setPicking(true)} className="shrink-0 rounded-full border border-line px-3 py-1.5 text-xs text-ink" data-change-run-type>
            Ganti
          </button>
        </div>
        {plannedRun && verdict && (
          <p className="mt-1 text-xs text-ink-2" data-plan-verdict={verdict}>
            Jadwal: <b className="text-ink">{plannedRun.title}</b> → <span className={verdict === 'match' ? 'text-ok' : 'text-warn'}>{VERDICT_LABEL[verdict]}</span> (saran, bukan penilaian)
          </p>
        )}
        <details className="mt-1 text-xs text-ink-2" data-run-type-more>
          <summary className="cursor-pointer text-ink-3">Kenapa {RUN_TYPE_LABEL[cls.type].toLowerCase()}?</summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-5" data-run-type-reasons>
            {cls.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          {cls.surges.length > 0 && <SurgeTable cls={cls} />}
        </details>
      </section>
    )

  return (
    <Card title="Jenis lari" icon={<Shapes size={14} aria-hidden />} action={!confirmed && cls ? <ConfidenceBadge level={cls.confidence} lang="id" /> : undefined}>
      <div data-run-type={effective ?? ''} data-run-type-confirmed={confirmed ? 'true' : 'false'}>
        {confirmed ? (
          <p className="flex items-center gap-2 text-base font-semibold text-ink">
            <Check size={16} className="text-ok" aria-hidden /> {RUN_TYPE_LABEL[confirmed]}
            <span className="text-xs font-normal text-ink-3">dikonfirmasi</span>
          </p>
        ) : cls ? (
          <p className="text-base text-ink">
            Saran: <b>{RUN_TYPE_LABEL[cls.type]}</b>
            <span className="ml-1 text-xs text-ink-3">— dari pola data, mohon dikonfirmasi</span>
          </p>
        ) : (
          <p className="text-sm text-ink-2">Belum ada rekaman detail untuk disarankan. Pilih jenis lari secara manual bila ingin dicatat.</p>
        )}
        {confirmed && cls && cls.type !== confirmed && <p className="mt-0.5 text-xs text-ink-3">Saran app waktu itu: {RUN_TYPE_LABEL[cls.type]}.</p>}

        {cls && (
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-ink-2" data-run-type-reasons>
            {cls.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}

        {cls && cls.surges.length > 0 && <SurgeTable cls={cls} />}

        {plannedRun && effective && verdict && (
          <p className="mt-3 rounded-xl bg-surface-2 p-3 text-sm text-ink" data-plan-verdict={verdict}>
            Jadwal: <b>{plannedRun.title}</b>
            {plannedRun.distanceKm !== null ? ` ${plannedRun.distanceKm.toLocaleString('id-ID')} km` : ''} → Aktual: <b>{RUN_TYPE_LABEL[effective]}</b>
            {activity.distanceKm !== null ? ` ${activity.distanceKm.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km` : ''}
            {confirmed ? '' : ' (saran)'} — <span className={verdict === 'match' ? 'text-ok' : 'text-warn'}>{VERDICT_LABEL[verdict]}</span>.
            <span className="mt-1 block text-xs text-ink-3">Catatan saja, bukan penilaian. Mengganti jenis sesi kadang memang perlu.</span>
          </p>
        )}

        {!picking ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {!confirmed && cls && (
              <button type="button" disabled={busy} onClick={() => save(cls.type)} className="rounded-full bg-volt px-4 py-2 text-sm font-medium text-volt-ink" data-confirm-run-type>
                Konfirmasi {RUN_TYPE_LABEL[cls.type]}
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => setPicking(true)} className="rounded-full border border-line px-4 py-2 text-sm text-ink" data-change-run-type>
              {confirmed || cls ? 'Ganti jenis' : 'Pilih jenis'}
            </button>
            {confirmed && (
              <button type="button" disabled={busy} onClick={() => save(null)} className="rounded-full px-3 py-2 text-xs text-ink-3">
                Batalkan konfirmasi
              </button>
            )}
          </div>
        ) : (
          <div className="mt-3" data-run-type-picker>
            <p className="mb-2 text-xs text-ink-3">Pilih jenis lari yang sebenarnya:</p>
            <div className="grid grid-cols-2 gap-2">
              {RUN_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  disabled={busy}
                  onClick={() => save(t)}
                  data-pick={t}
                  className={`rounded-xl border p-2 text-left ${t === effective ? 'border-volt bg-surface-2' : 'border-line'}`}
                >
                  <span className="block text-sm font-medium text-ink">
                    {RUN_TYPE_LABEL[t]}
                    {cls?.type === t ? <span className="ml-1 text-xs font-normal text-ink-3">(saran)</span> : null}
                  </span>
                  <span className="block text-xs text-ink-3">{RUN_TYPE_HINT[t]}</span>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setPicking(false)} className="mt-2 text-xs text-ink-3">
              Batal
            </button>
          </div>
        )}
      </div>
    </Card>
  )
}

function SurgeTable({ cls }: { cls: RunClassification }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <p className="text-xs font-medium text-ink-3">{cls.strides ? 'Akselerasi (strides)' : 'Dorongan cepat'} terdeteksi</p>
      <table className="mt-1 w-full text-sm tabular-nums" data-surges>
        <thead>
          <tr className="text-left text-xs text-ink-3">
            <th className="py-1 font-normal">#</th>
            <th className="font-normal">Menit</th>
            <th className="font-normal">Durasi</th>
            <th className="font-normal">Pace</th>
            <th className="font-normal">Cad</th>
            <th className="font-normal">HR↑</th>
            <th className="font-normal">Recovery</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {cls.surges.map((s, i) => (
            <tr key={s.atSec}>
              <td className="py-1 text-ink-3">{i + 1}</td>
              <td className="text-ink-2">{clock(s.atSec)}</td>
              <td className="text-ink">{s.durSec} dtk</td>
              <td className="font-medium text-ink">{formatPace(s.paceSec)}</td>
              <td className="text-ink-2">{s.cad ?? '—'}</td>
              <td className="text-ink-2">{s.hrPeak ?? '—'}</td>
              <td className="text-ink-2">{s.recovery ? `${s.recovery === 'walk' ? 'jalan' : 'jog'} ${clock(s.recoverySec ?? 0)}` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-ink-3">Menit = waktu jam sejak mulai. Pace dorongan dari GPS bisa meleset untuk dorongan pendek (&lt; 30 dtk). HR↑ termasuk ±30 dtk sesudahnya (HR tertinggal).</p>
    </div>
  )
}
