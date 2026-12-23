import { Combine, Split } from 'lucide-react'
import { useState } from 'react'
import { navigate } from '../../app/router'
import { MERGE_SUGGEST_GAP_SEC, hardestType, mergeOffer, mergePreview, mergeRuns, runDisplayName, unmergeRun } from '../../modules/activities'
import { formatPace } from '../../modules/journal'
import { formatDuration } from '../../modules/plan'
import { getDb } from '../../modules/storage'
import type { Activity, PlanWorkout, RunType } from '../../modules/storage/types'
import { comparePlan, RUN_TYPE_LABEL, RUN_TYPES } from '../../modules/streams/classify'

const n1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 })
const hm = (ms: number) => new Date(ms).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
const gapText = (s: number) => (s < 60 ? `${s} dtk` : `${Math.round(s / 60)} mnt`)
const nowMs = () => Date.now()

/**
 * Tawaran "Gabungkan jadi 1 sesi" untuk lari-lari di satu hari (v0.10.48). Tidak otomatis: pengguna memilih
 * jenis tiap bagian, melihat ringkasan, lalu menekan Gabungkan. Lari asli tersimpan → bisa dipisah lagi.
 */
export function MergeOffer({
  runs,
  date,
  hasStream,
  typeOf,
  planned,
}: {
  runs: readonly Activity[]
  date: string
  hasStream: (id: string) => boolean
  typeOf: (a: Activity) => RunType | null
  planned: readonly PlanWorkout[]
}) {
  const offer = mergeOffer(runs, date, hasStream)
  const [open, setOpen] = useState(false)
  const [types, setTypes] = useState<Record<string, RunType | null>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!offer) return null
  const parts = offer.runs
  const typeFor = (a: Activity) => (a.id in types ? types[a.id]! : typeOf(a))
  const p = mergePreview(parts, offer.gapsSec)
  const session = hardestType(parts.map(typeFor))
  const plan = planned.find((w) => w.kind !== 'strength' && w.date === date) ?? null
  const verdict = plan && session ? comparePlan(plan, session) : null
  const gapAll = offer.gapsSec.map(gapText).join(', ')

  const merge = async () => {
    setBusy(true)
    setError(null)
    try {
      const id = await mergeRuns(getDb(), parts.map((a) => a.id), parts.map(typeFor), nowMs())
      navigate('runs', id)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (!open)
    return (
      <div className="flex items-center gap-2 rounded-xl border border-line px-3 py-2" data-merge-offer={parts.length}>
        <Combine size={15} className="shrink-0 text-ink-2" aria-hidden />
        <p className="min-w-0 flex-1 text-xs text-ink-2">
          {parts.length} lari, jeda {gapAll}. Satu sesi?
        </p>
        <button type="button" onClick={() => setOpen(true)} className="shrink-0 rounded-full border border-line px-3 py-1 text-xs font-medium text-ink" data-merge-open>
          Gabungkan
        </button>
      </div>
    )

  return (
    <div className="rounded-xl border border-volt/50 bg-volt/5 p-3" data-merge-form>
      <p className="text-sm font-semibold text-ink">Gabungkan jadi 1 sesi</p>
      <p className="mt-0.5 text-xs text-ink-2">Tiap bagian tetap punya jenis sendiri. Lari asli disimpan, bisa dipisah lagi.</p>
      <ol className="mt-2 space-y-2">
        {parts.map((a, i) => (
          <li key={a.id}>
            {i > 0 && (
              <p className="mb-2 text-center text-[11px] text-ink-3" data-merge-gap={offer.gapsSec[i - 1]}>
                jeda {gapText(offer.gapsSec[i - 1]!)} · tidak dihitung waktu bergerak
              </p>
            )}
            <div className="rounded-lg bg-surface px-2.5 py-2" data-merge-part={a.id}>
              <p className="text-xs text-ink">
                <b>Bagian {i + 1}</b> · {hm(a.startTime)} · {a.distanceKm !== null ? `${n1(a.distanceKm)} km` : 'jarak —'}
                {a.movingSec !== null ? ` · ${formatDuration(a.movingSec)}` : ''}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {RUN_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypes((s) => ({ ...s, [a.id]: t }))}
                    aria-pressed={typeFor(a) === t}
                    className={`rounded-full border px-2 py-0.5 text-[11px] ${typeFor(a) === t ? 'border-volt bg-volt/15 font-semibold text-volt' : 'border-line text-ink-2'}`}
                    data-merge-type={`${i + 1}:${t}`}
                  >
                    {RUN_TYPE_LABEL[t]}
                  </button>
                ))}
              </div>
            </div>
          </li>
        ))}
      </ol>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center" data-merge-preview={`${p.km ?? ''}|${p.movingSec ?? ''}`}>
        <div>
          <dt className="text-[11px] text-ink-3">Jarak</dt>
          <dd className="text-sm font-semibold text-ink">{p.km !== null ? `${n1(p.km)} km` : '—'}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-ink-3">Waktu bergerak</dt>
          <dd className="text-sm font-semibold text-ink">{p.movingSec !== null ? formatDuration(p.movingSec) : '—'}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-ink-3">Pace</dt>
          <dd className="text-sm font-semibold text-ink">{p.paceSec !== null ? formatPace(p.paceSec) : '—'}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-ink-2" data-merge-session={session ?? ''}>
        Jenis sesi: <b className="text-ink">{session ? RUN_TYPE_LABEL[session] : '—'}</b> (bagian terberat)
        {plan && verdict && verdict !== 'match' && (
          <span className={verdict === 'harder' ? 'text-warn' : 'text-ink-2'} data-merge-plan={verdict}>
            {' '}
            · {verdict === 'harder' ? 'lebih berat dari' : verdict === 'easier' ? 'lebih ringan dari' : 'beda dengan'} jadwal ({plan.title})
          </span>
        )}
      </p>
      {offer.longGap && (
        <p className="mt-1 text-[11px] text-ink-3" data-merge-long-gap>
          Jeda lebih dari {Math.round(MERGE_SUGGEST_GAP_SEC / 60)} menit — biasanya dihitung 2 sesi. Gabung kalau memang satu latihan.
        </p>
      )}
      <p className="mt-1 text-[11px] text-ink-3">Rekor 1/5/10 km tidak dihitung melewati jeda.</p>
      {error && (
        <p role="alert" className="mt-2 text-xs text-bad" data-merge-error>
          {error}
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-lg border border-line text-sm text-ink-2" data-merge-cancel>
          Batal
        </button>
        <button type="button" disabled={busy} onClick={() => void merge()} className="h-10 rounded-lg bg-volt text-sm font-semibold text-volt-ink" data-merge-confirm>
          Gabungkan
        </button>
      </div>
    </div>
  )
}

/** Di detail lari gabungan: daftar bagian (jenis, jarak, waktu, jeda) + "Pisahkan lagi". */
export function MergedParts({ activity }: { activity: Activity }) {
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const m = activity.merged
  if (!m) return null
  const split = async () => {
    setBusy(true)
    setError(null)
    try {
      const ids = await unmergeRun(getDb(), activity.id)
      navigate('runs', ids[0]!)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  const gap = m.gapsSec.reduce((s, g) => s + g, 0)
  return (
    <div className="rounded-xl border border-line p-3" data-merged-parts={m.parts.length}>
      <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        <Combine size={15} aria-hidden /> Sesi gabungan · {m.parts.length} bagian
      </p>
      <ol className="mt-2 space-y-1.5">
        {m.parts.map((p, i) => {
          const a = p.activity
          const t = a.runType?.type ?? null
          const pace = a.distanceKm && a.movingSec ? Math.round(a.movingSec / a.distanceKm) : null
          return (
            <li key={a.id}>
              {i > 0 && (
                <p className="py-0.5 text-[11px] text-ink-3" data-merged-gap={m.gapsSec[i - 1]}>
                  ↳ jeda {gapText(m.gapsSec[i - 1]!)}
                </p>
              )}
              <div className="flex items-baseline gap-2 text-xs" data-merged-part={i + 1} data-merged-part-type={t ?? ''}>
                <span className="w-16 shrink-0 font-semibold text-ink">{t ? RUN_TYPE_LABEL[t] : `Bagian ${i + 1}`}</span>
                <span className="min-w-0 flex-1 text-ink-2">
                  {hm(a.startTime)} · {a.distanceKm !== null ? `${n1(a.distanceKm)} km` : '—'}
                  {a.movingSec !== null ? ` · ${formatDuration(a.movingSec)}` : ''}
                  {pace ? ` · ${formatPace(pace)}` : ''}
                  {a.avgHr !== null ? ` · HR ${a.avgHr}` : ''}
                </span>
              </div>
            </li>
          )
        })}
      </ol>
      <p className="mt-2 text-[11px] text-ink-3">Jeda {gapText(gap)} tidak dihitung waktu bergerak; rekor tidak dihitung melewati jeda.</p>
      {!ask ? (
        <button type="button" onClick={() => setAsk(true)} className="mt-2 inline-flex items-center gap-1 text-xs text-ink-2 underline" data-unmerge>
          <Split size={13} aria-hidden /> Pisahkan lagi
        </button>
      ) : (
        <div className="mt-2 rounded-lg bg-surface-2 p-2.5" data-unmerge-ask>
          <p className="text-xs text-ink-2">
            Kembali jadi {m.parts.length} lari terpisah ({m.parts.map((p) => runDisplayName(p.activity)).join(', ')}), lengkap dengan rekamannya.
          </p>
          {error && (
            <p role="alert" className="mt-1 text-xs text-bad" data-unmerge-error>
              {error}
            </p>
          )}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setAsk(false)} className="h-9 rounded-lg border border-line text-xs text-ink-2" data-unmerge-cancel>
              Batal
            </button>
            <button type="button" disabled={busy} onClick={() => void split()} className="h-9 rounded-lg border border-ink-3 text-xs font-semibold text-ink" data-unmerge-confirm>
              Pisahkan
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
