import { ArrowRight, CalendarDays, Check, TriangleAlert, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { hrefFor } from '../../app/router'
import { cn } from '../../lib/cn'
import { mondayOf } from '../../lib/dates'
import { useToday } from '../../lib/today'
import { applyProposal, proposalLive, ProposalError, shortDate, shortDay, undoProposal, type Proposal } from '../../modules/coach'
import { getDb, useLiveQuery } from '../../modules/storage'
import { CalendarNotice } from '../plan/CalendarSend'
import { loadSchedule } from './schedule'

const km = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 })

/** 0.11.51: kartu usulan jadwal di bawah jawaban AI. Jadwal hanya berubah lewat tombol Terapkan. */
export function ProposalCard({ p, onChange }: { p: Proposal; onChange?: (p: Proposal) => void }) {
  const today = useToday()
  const q = useLiveQuery(() => loadSchedule(today), [today])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const ready = q.status === 'ready'
  const live = ready && proposalLive(p, q.data)
  const stale = p.status === 'open' && ready && !live && !busy
  const off = p.status === 'cancelled' || stale
  const done = p.status === 'applied'
  const run = async (f: () => Promise<Proposal>) => {
    if (busy || !onChange) return
    setBusy(true)
    setErr(null)
    try {
      onChange(await f())
    } catch (e) {
      setErr(e instanceof ProposalError ? e.message : 'Gagal menyimpan ke jadwal. Coba lagi.')
    }
    setBusy(false)
  }
  const title = p.status === 'cancelled' ? 'Usulan dibatalkan' : stale ? 'Usulan sudah tidak berlaku' : done ? 'Diterapkan ke jadwal' : p.rows.every((r) => r.add) ? `Usulan tambah ${p.rows.length > 1 ? `${p.rows.length} ` : ''}sesi` : p.rows.length > 1 ? `Usulan ubah ${p.rows.length} sesi` : 'Usulan ubah jadwal'
  const thisWeek = mondayOf(today)
  const weekName = (m: string) => (m === thisWeek ? 'minggu ini' : m > thisWeek ? 'minggu depan' : `minggu ${shortDate(m)}`)
  return (
    <section aria-label={title} className={cn('mt-2.5 rounded-2xl border bg-surface-2 p-3', off ? 'border-line' : done ? 'border-ok/50' : 'border-volt/45')} data-proposal={stale ? 'stale' : p.status}>
      <p className={cn('flex items-center gap-1.5 text-xs font-semibold', off ? 'text-ink-3' : done ? 'text-ok' : 'text-volt')}>
        {done ? <Check size={14} aria-hidden /> : <CalendarDays size={14} aria-hidden />} {title}
      </p>
      <ul className={cn('divide-y divide-line', off && 'opacity-60')}>
        {p.rows.map((r) => (
          <li key={r.before.id} className="flex gap-3 py-2" data-proposal-row>
            <span className="w-11 shrink-0 text-[11px] leading-snug text-ink-3">
              {shortDay(r.before.date)}
              <b className="block whitespace-nowrap font-semibold text-ink">{shortDate(r.before.date)}</b>
            </span>
            <span className="min-w-0 flex-1">
              {r.add ? <span className="block text-xs text-ink-3">{r.from}</span> : <s className="block text-xs text-ink-3">{r.from}</s>}
              <span className="flex items-start gap-1.5 font-semibold text-ink">
                <ArrowRight size={13} className="mt-1 shrink-0 text-volt" aria-label="menjadi" /> {r.to}
              </span>
              {r.sub && <span className="block text-xs text-ink-2">{r.sub}</span>}
            </span>
          </li>
        ))}
      </ul>
      {p.status === 'open' && !stale && (
        <>
          {p.weeks.map((w) => (
            <p key={w.monday} className="border-t border-line pt-2 text-xs text-ink-2" data-proposal-km>
              Total {weekName(w.monday)} {w.fromKm === w.toKm ? `tetap ${km(w.toKm)} km` : `${km(w.fromKm)} → ${km(w.toKm)} km`}
            </p>
          ))}
          {p.warnings.map((t) => (
            <p key={t} role="alert" className="mt-2 flex gap-1.5 rounded-xl bg-warn/10 px-2.5 py-2 text-xs text-warn" data-proposal-warning>
              <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden /> {t}
            </p>
          ))}
          <div className="mt-2.5 flex gap-2">
            <button type="button" disabled={!live || busy || !onChange} onClick={() => void run(() => applyProposal(getDb(), p, Date.now()))} className="h-11 flex-[1.6] rounded-xl bg-volt text-sm font-semibold text-volt-ink disabled:opacity-40" data-proposal-apply>
              Terapkan
            </button>
            <button type="button" disabled={busy || !onChange} onClick={() => onChange?.({ ...p, status: 'cancelled' })} className="h-11 flex-1 rounded-xl border border-line-strong text-sm font-semibold text-ink-2" data-proposal-cancel>
              Batal
            </button>
          </div>
        </>
      )}
      {done && (
        <div className="flex items-center justify-between border-t border-line pt-1 text-xs font-semibold">
          <a href={hrefFor('training', 'plan')} className="inline-flex min-h-10 items-center text-volt" data-proposal-open>
            Lihat jadwal
          </a>
          {live && (
            <button type="button" disabled={busy || !onChange} onClick={() => void run(() => undoProposal(getDb(), p))} className="inline-flex min-h-10 items-center gap-1.5 text-ink-2" data-proposal-undo>
              <Undo2 size={13} aria-hidden /> Urungkan
            </button>
          )}
        </div>
      )}
      {done && q.status === 'ready' && q.data && <CalendarNotice workouts={q.data.workouts} done={q.data.doneIds} today={today} ids={p.rows.map((r) => r.after.id)} />}
      {off && <p className="border-t border-line pt-2 text-xs text-ink-3">{stale ? 'Jadwal atau sesinya sudah berubah sejak diusulkan. Tanya lagi untuk usulan baru.' : 'Jadwal tidak berubah.'}</p>}
      {err && (
        <p role="alert" className="mt-2 text-xs text-bad">
          {err}
        </p>
      )}
    </section>
  )
}
