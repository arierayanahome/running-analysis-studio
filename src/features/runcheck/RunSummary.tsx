/** 0.11.42: ringkasan setelah lari — lembar setelah "Cek lari baru" disimpan, dan kartu yang sama di detail lari. */
import { hrefFor } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { useToday } from '../../lib/today'
import type { RunSummary, SummaryTone } from '../../modules/plan'
import { useLiveQuery } from '../../modules/storage'
import type { Activity } from '../../modules/storage/types'
import { loadRunSummary } from './runSummaryLoad'

const TONE: Record<SummaryTone, string> = { ok: 'text-ok', warn: 'text-warn', info: 'text-ink-3' }

function useSummary(id: string) {
  const today = useToday()
  return useLiveQuery(() => loadRunSummary(id, today), [id, today])
}

function SummaryBody({ s }: { s: RunSummary }) {
  return (
    <>
      <p className="text-base font-semibold leading-snug text-ink" data-summary-headline>
        {s.headline}
      </p>
      <dl className="mt-2.5">
        {s.rows.map((r) => (
          <div key={r.key} className="flex items-baseline gap-2 border-t border-line py-2 text-[13px]" data-summary-row={r.key} data-tone={r.tone}>
            <dt className="w-12 shrink-0 text-ink-2">{r.label}</dt>
            <dd className="min-w-0 flex-1 font-semibold tabular-nums text-ink">{r.value}</dd>
            {r.note && <dd className={cn('shrink-0 text-xs', r.tone !== 'info' && 'font-semibold', TONE[r.tone])}>{r.note}</dd>}
          </div>
        ))}
      </dl>
      {s.next && (
        <p className="mt-1.5 rounded-xl border border-volt/35 bg-volt/10 px-3 py-2.5 text-[13px] leading-normal text-ink-2" data-summary-next>
          <b className="font-semibold text-ink">
            {s.next.day}: {s.next.label}.
          </b>{' '}
          {s.next.text}
        </p>
      )}
    </>
  )
}

/** Detail lari: tidak tampil untuk lomba dan lari lama di luar program. */
export function RunSummaryCard({ id }: { id: string }) {
  const q = useSummary(id)
  if (q.status !== 'ready' || !q.data) return null
  return (
    <section className="snap-start rounded-2xl border border-line bg-surface p-4" data-run-summary-card>
      <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-2">Ringkasan lari ini</h3>
      <SummaryBody s={q.data} />
    </section>
  )
}

export function RunSummarySheet({ activity, onClose }: { activity: Activity; onClose: () => void }) {
  const q = useSummary(activity.id)
  if (q.status !== 'ready' || !q.data) return null
  const s = q.data
  return (
    <BottomSheet open title="Ringkasan lari ini" onClose={onClose}>
      <div data-run-summary-sheet={activity.id}>
        <p className="-mt-1 mb-2 text-xs text-ink-3">
          {formatDate(activity.date)} · {s.title ?? 'di luar jadwal'} · tersimpan ✓
        </p>
        <SummaryBody s={s} />
        <button type="button" onClick={onClose} className="mt-3.5 h-12 w-full rounded-full bg-volt text-sm font-semibold text-volt-ink" data-summary-done>
          Selesai
        </button>
        <a href={hrefFor('runs', activity.id)} onClick={onClose} className="mt-1 block py-2.5 text-center text-[13px] text-ink-2" data-summary-detail>
          Lihat detail lari
        </a>
      </div>
    </BottomSheet>
  )
}
