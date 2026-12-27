import { ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { formatDate } from '../../lib/format'
import { addDays } from '../../lib/dates'
import { cn } from '../../lib/cn'
import { setRunType } from '../../modules/activities'
import { formatPace } from '../../modules/journal'
import { getDb } from '../../modules/storage'
import type { Activity, RunType } from '../../modules/storage/types'
import { RUN_TYPE_LABEL, RUN_TYPES } from '../../modules/streams/classify'
import { CAT_COLOR, runCat } from '../../modules/trainingmap'
import { useHomeData } from '../home/useHomeData'

/** 15G: rentang default daftar = 12 minggu terakhir (sama dengan peta). */
export const UNTYPED_DAYS = 84
const QUICK: RunType[] = ['easy', 'long', 'tempo', 'interval']
const WEEKDAY = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
const nowMs = () => Date.now()
const n1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })

/**
 * Lari yang jenisnya tidak diketahui sama sekali: belum dikonfirmasi dan tanpa rekaman untuk disarankan
 * (mis. dari CSV Strava). Di peta tampil abu-abu.
 */
export function untypedRuns(activities: readonly Activity[], types: ReadonlyMap<string, unknown> | undefined): Activity[] {
  return activities.filter((a) => !a.runType && !types?.has(a.id)).sort((a, b) => b.startTime - a.startTime)
}

/** Tautan "N lari belum diketahui jenisnya · Isi sekarang" + daftar isi sekaligus. Hilang sendiri bila tidak ada. */
export function UntypedRunsLink({ className }: { className?: string }) {
  const { q, today } = useHomeData()
  const cal = q.status === 'ready' ? q.data.calendar : null
  const all = useMemo(() => (cal ? untypedRuns(cal.activities.filter((a) => a.date <= today), cal.types) : []), [cal, today])
  const from = addDays(today, -(UNTYPED_DAYS - 1))
  const recent = all.filter((a) => a.date >= from).length
  const [open, setOpen] = useState(false)
  // daftar dibekukan saat dibuka: baris tidak hilang/pindah selama diisi (biar tidak salah tap)
  const [ids, setIds] = useState<{ recent: string[]; all: string[] } | null>(null)
  if (!all.length && !open) return null
  const show = () => {
    setIds({ recent: all.filter((a) => a.date >= from).map((a) => a.id), all: all.map((a) => a.id) })
    setOpen(true)
  }
  const count = recent || all.length
  return (
    <>
      {all.length > 0 && (
        <button type="button" onClick={show} className={cn('flex w-full items-center gap-2 rounded-xl border border-dashed border-line-strong px-3 py-2 text-left text-xs text-ink-2', className)} data-untyped-open={count}>
          <i className="size-2 shrink-0 rounded-full" style={{ background: CAT_COLOR.unknown }} aria-hidden />
          <span className="min-w-0 flex-1">
            <b className="font-semibold text-ink">{count} lari</b> belum diketahui jenisnya{recent ? '' : ' (semua waktu)'}
          </span>
          <span className="flex shrink-0 items-center font-semibold text-volt">
            Isi sekarang <ChevronRight size={14} aria-hidden />
          </span>
        </button>
      )}
      {cal && ids && <UntypedSheet open={open} ids={ids} startAll={!recent} activities={cal.activities} onClose={() => setOpen(false)} />}
    </>
  )
}

function UntypedSheet({ open, ids, startAll, activities, onClose }: { open: boolean; ids: { recent: string[]; all: string[] }; startAll: boolean; activities: readonly Activity[]; onClose: () => void }) {
  const [all, setAll] = useState(startAll)
  const byId = useMemo(() => new Map(activities.map((a) => [a.id, a])), [activities])
  const list = (all ? ids.all : ids.recent).map((id) => byId.get(id)).filter((a): a is Activity => !!a)
  const left = list.filter((a) => !a.runType).length
  return (
    <BottomSheet open={open} title={`Lari tanpa jenis · ${left}`} onClose={onClose}>
      <div data-untyped-sheet>
        <div className="flex rounded-full bg-surface-2 p-[3px] text-[12px]" role="radiogroup" aria-label="Rentang">
          {[
            { v: false, label: '12 minggu terakhir', n: ids.recent.length },
            { v: true, label: 'Semua', n: ids.all.length },
          ].map((o) => (
            <button key={o.label} type="button" role="radio" aria-checked={all === o.v} onClick={() => setAll(o.v)} className={cn('flex-1 rounded-full px-1 py-1.5', all === o.v ? 'bg-bg font-semibold text-ink' : 'text-ink-2')} data-untyped-range={o.v ? 'all' : 'recent'}>
              {o.label} ({o.n})
            </button>
          ))}
        </div>
        {list.length === 0 ? (
          <p className="mt-3 rounded-xl bg-surface-2 px-3 py-3 text-sm text-ink-2" data-untyped-empty>
            Tidak ada lari tanpa jenis di rentang ini.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {list.map((a) => (
              <UntypedRow key={a.id} a={a} />
            ))}
          </ul>
        )}
        <p className="mt-3 text-center text-[11px] text-ink-3">Tersimpan otomatis di HP ini · bisa diubah lagi di popup hari.</p>
      </div>
    </BottomSheet>
  )
}

function UntypedRow({ a }: { a: Activity }) {
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const cur = a.runType?.type ?? null
  const pace = a.distanceKm && a.movingSec ? formatPace(a.movingSec / a.distanceKm) : null
  const save = async (t: RunType) => {
    setBusy(true)
    try {
      await setRunType(getDb(), a.id, t, nowMs())
      setMore(false)
    } finally {
      setBusy(false)
    }
  }
  const chip = (t: RunType) => (
    <button
      key={t}
      type="button"
      disabled={busy}
      role="radio"
      aria-checked={cur === t}
      onClick={() => void save(t)}
      className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs', cur === t ? 'border-ok bg-ok/15 font-semibold text-ok' : 'border-line-strong text-ink')}
      data-untyped-pick={t}
    >
      <i className="size-2 rounded-full" style={{ background: CAT_COLOR[runCat(t)] }} aria-hidden />
      {RUN_TYPE_LABEL[t]}
    </button>
  )
  const extra = cur && !QUICK.includes(cur) ? cur : null
  return (
    <li className="rounded-xl bg-surface-2 px-3 py-2.5" data-untyped-row={a.id} data-untyped-type={cur ?? ''}>
      <div className="flex items-baseline gap-2">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{a.name || 'Lari'}</p>
        <span className="shrink-0 text-[11px] text-ink-3">
          {WEEKDAY[new Date(`${a.date}T00:00:00Z`).getUTCDay()]}, {formatDate(a.date)}
        </span>
      </div>
      <p className="mt-0.5 text-[11px] text-ink-2">
        {a.distanceKm !== null ? `${n1(a.distanceKm)} km` : '—'} · {pace ? `${pace} /km` : '—'} · HR {a.avgHr ?? '—'}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label={`Jenis lari ${formatDate(a.date)}`}>
        {QUICK.map(chip)}
        {extra && chip(extra)}
        <button type="button" disabled={busy} onClick={() => setMore((m) => !m)} aria-expanded={more} className="rounded-full border border-line-strong px-2.5 py-1 text-xs text-ink-2" data-untyped-more>
          Lainnya…
        </button>
      </div>
      {more && <div className="mt-1.5 flex flex-wrap gap-1.5">{RUN_TYPES.filter((t) => !QUICK.includes(t) && t !== extra).map(chip)}</div>}
    </li>
  )
}
