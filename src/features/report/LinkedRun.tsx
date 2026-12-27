import { CheckCircle2, ChevronLeft, ChevronRight, Link2, AlertTriangle } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { appTime } from '../../lib/tz'
import { formatPace } from '../../modules/journal'
import { cadenceCheck, runCandidates, runSnapshot, type RunCandidate } from '../../modules/progress'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { Session } from '../../modules/storage/types'

const fmt = (v: number, d = 0) => v.toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d })
const clock = (ms: number) => appTime(ms)
const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`

async function link(session: Session, c: RunCandidate | null, at?: number) {
  const db = getDb()
  if (!c) return db.sessions.update(session.id, { run: null })
  const stream = (await db.activityStreams.get(c.activity.id)) ?? null
  await db.sessions.update(session.id, { run: runSnapshot(c, stream, Date.now(), at) })
}

/**
 * v0.10.97: sambungkan sesi video ke lari tercatat di hari yang sama (opsional).
 * Angka disalin ke sesi; cadence video dicek silang dengan cadence jam.
 */
export function LinkedRun({ session, videoCadence }: { session: Session; videoCadence: number | null }) {
  const q = useLiveQuery(() => getDb().activities.where('date').equals(session.date).toArray(), [session.date])
  if (q.status !== 'ready') return null
  const cands = runCandidates(q.data, session.date, session.recordedAt)
  const run = session.run ?? null
  if (!cands.length && !run) return null
  const sel = run ? cands.find((c) => c.activity.id === run.activityId) ?? null : null
  const check = run ? cadenceCheck(videoCadence, run.cad) : null
  const total = sel ? (sel.activity.elapsedSec ?? sel.activity.movingSec ?? 0) : 0
  const shift = (d: number) => sel && run?.atSec != null && void link(session, sel, Math.min(total, Math.max(0, run.atSec + d)))
  return (
    <Card title="Lari saat direkam" icon={<Link2 size={14} aria-hidden />} action={<span className="text-xs text-ink-3">opsional</span>}>
      <div className="space-y-2" data-linked-run={run ? run.basis : 'none'}>
        {cands.map((c) => {
          const on = run?.activityId === c.activity.id
          const a = c.activity
          const end = a.startTime + (a.elapsedSec ?? a.movingSec ?? 0) * 1000
          return (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => void link(session, on ? null : c)}
              className={cn('flex w-full items-center gap-3 rounded-xl border p-2.5 text-left', on ? 'border-volt bg-volt/5' : 'border-line')}
              data-run-option={a.id}
            >
              <span className={cn('size-4 shrink-0 rounded-full border-2', on ? 'border-volt bg-volt shadow-[inset_0_0_0_3px_var(--color-surface)]' : 'border-ink-3')} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">
                  {a.name} · {a.distanceKm !== null ? `${fmt(a.distanceKm, 1)} km` : '—'}
                </span>
                <span className="block text-xs text-ink-2">
                  {clock(a.startTime)}–{clock(end)}
                </span>
              </span>
              {c.covers && <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-ink-2">jam cocok</span>}
            </button>
          )
        })}
        {run && (
          <>
            <div className="flex items-center gap-1 text-xs text-ink-2" data-run-basis>
              {run.basis === 'minute' && run.atSec !== null && sel ? (
                <>
                  <span className="flex-1">
                    Menit rekaman: <b className="text-ink">{clock(sel.activity.startTime + run.atSec * 1000)}</b> (menit ke-{mmss(run.atSec)}) · ±30 dtk
                  </span>
                  <button type="button" onClick={() => shift(-60)} aria-label="Mundur 1 menit" className="grid size-8 place-items-center rounded-lg border border-line">
                    <ChevronLeft size={14} aria-hidden />
                  </button>
                  <button type="button" onClick={() => shift(60)} aria-label="Maju 1 menit" className="grid size-8 place-items-center rounded-lg border border-line">
                    <ChevronRight size={14} aria-hidden />
                  </button>
                </>
              ) : (
                <span>Rata-rata seluruh lari — jam video tidak diketahui atau tidak jatuh di dalam lari ini.</span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2" data-run-stats>
              {[
                [run.paceSec !== null ? formatPace(run.paceSec) : '—', 'pace /km'],
                [run.hr !== null ? fmt(run.hr) : '—', 'HR'],
                [run.cad !== null ? fmt(run.cad) : '—', 'cadence jam'],
              ].map(([v, l]) => (
                <div key={l} className="rounded-xl bg-surface-2 px-2.5 py-2">
                  <p className="text-base font-semibold tabular-nums text-ink">{v}</p>
                  <p className="text-[11px] text-ink-3">{l}</p>
                </div>
              ))}
            </div>
            {check && (
              <p className="flex items-start gap-2 text-xs" data-cadence-check={check.ok ? 'ok' : 'diff'}>
                {check.ok ? <CheckCircle2 size={15} className="mt-px shrink-0 text-ok" aria-hidden /> : <AlertTriangle size={15} className="mt-px shrink-0 text-warn" aria-hidden />}
                <span className="text-ink-2">
                  <b className="text-ink">
                    Cadence video {fmt(videoCadence!)} {check.ok ? '≈' : 'vs'} jam {fmt(run.cad!)}
                  </b>{' '}
                  — selisih {fmt(check.diffPct)}%. {check.ok ? 'Hitungan langkah video bisa dipercaya.' : 'Periksa menit rekaman, atau segmen video terlalu pendek.'}
                </span>
              </p>
            )}
            <p className="text-[11px] text-ink-3">
              Pace dipakai agar sesi hanya dibandingkan dengan sesi ber-pace mirip (selisih ≤ 20 dtk/km).{' '}
              <button type="button" onClick={() => void link(session, null)} className="font-medium text-ink-2 underline" data-run-unlink>
                Lepas sambungan
              </button>
            </p>
          </>
        )}
      </div>
    </Card>
  )
}
