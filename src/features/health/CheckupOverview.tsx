import { ArrowDown, ArrowRight, ArrowUp, CalendarClock, ChevronRight, CircleCheck, CircleDashed, ClipboardList, Info, Pencil, Plus, Stethoscope, TriangleAlert } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { hrefFor } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { cn } from '../../lib/cn'
import { checkupDue, checkupSummary, compareCheckups, formatRef, formatResult, GROUP_LABEL, REF_LABEL, refStatus, sortCheckups, type CheckupSummary, type Indicator, type ItemRow, type RefStatus } from '../../modules/health'
import type { Checkup } from '../../modules/storage/types'
import { Sparkline } from './Sparkline'

const fmtDate = (d: string, month: 'long' | 'short' = 'long') => new Date(`${d}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month, year: 'numeric', timeZone: 'UTC' })
const fmtNum = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 3 })
const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmtNum(Math.abs(v))}`

type Filter = 'all' | 'outside' | 'changed'
const FILTERS: { k: Filter; label: string }[] = [
  { k: 'all', label: 'Semua' },
  { k: 'outside', label: 'Di luar rujukan' },
  { k: 'changed', label: 'Berubah' },
]
const outside = (s: RefStatus) => s === 'low' || s === 'high' || s === 'differs'

function RefBadge({ s }: { s: RefStatus }) {
  if (!outside(s)) return null
  return (
    <span data-ref-status={s}>
      <StatusBadge tone="warn">{REF_LABEL[s!]}</StatusBadge>
    </span>
  )
}

function DueCard({ checkups, today }: { checkups: Checkup[]; today: string }) {
  const d = checkupDue(checkups, today)
  const months = d.days !== null ? Math.round(d.days / 30.4) : null
  return (
    <Card title="Checkup tahunan" icon={<CalendarClock size={14} aria-hidden />}>
      <div className="flex items-center justify-between gap-3" data-checkup-due={d.status}>
        <div className="text-sm">
          {d.status === 'none' ? (
            <p className="text-ink-2">Belum ada hasil. Ketik hasil checkup pertama sebagai baseline.</p>
          ) : (
            <>
              <p className="font-medium text-ink">
                {d.status === 'overdue' ? `Lewat ${-d.days!} hari` : d.status === 'soon' ? (d.days === 0 ? 'Jatuh tempo hari ini' : `±${d.days} hari lagi`) : `Berikutnya ±${months} bulan lagi`}
              </p>
              <p className="text-xs text-ink-3">
                Terakhir {fmtDate(d.last!)} · perkiraan {fmtDate(d.due!)}
              </p>
            </>
          )}
        </div>
        <a href={hrefFor('health', 'checkup', 'new')} className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-volt px-3 py-2 text-sm font-medium text-volt-ink" data-checkup-add>
          <Plus size={14} aria-hidden /> Tambah
        </a>
      </div>
    </Card>
  )
}

const DISCLAIMER = 'Aplikasi hanya menampilkan angka & arah perubahan — tidak menilai baik/buruk, tidak menafsirkan hasil lab, dan tidak mendiagnosis. Rujukan berasal dari laporan yang Anda ketik. Diskusikan hasil dengan dokter.'

const IND_TEXT: Record<Indicator, string> = { ok: 'semua dalam rujukan laporan', warn: 'ada yang di luar rujukan laporan', none: 'tanpa rujukan untuk dibandingkan' }

/** Ikon penanda umum: hanya hitungan item vs rujukan laporan — bukan skor kesehatan. */
/** 14Z: satu baris; ketuk untuk penjelasan lengkap (teks sama seperti sebelumnya). */
function Disclaimer({ children }: { children: ReactNode }) {
  return (
    <details className="group rounded-xl border border-line px-3 py-2" data-health-disclaimer>
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs text-ink-2 [&::-webkit-details-marker]:hidden">
        <Info size={13} className="shrink-0 text-ink-3" aria-hidden /> Bukan diagnosis — diskusikan hasil dengan dokter
        <ChevronRight size={14} className="ml-auto shrink-0 text-ink-3 transition-transform group-open:rotate-90" aria-hidden />
      </summary>
      <p className="mt-1.5 text-[11px] text-ink-3">{children}</p>
    </details>
  )
}

function IndicatorIcon({ s, out }: { s: Indicator; out: number }) {
  const label = s === 'warn' ? `${out} item di luar rujukan laporan` : IND_TEXT[s]
  return (
    <span role="img" aria-label={label} title={label} data-checkup-indicator={s} className={cn('relative grid size-10 shrink-0 place-items-center rounded-xl border', s === 'ok' ? 'border-ok/50 bg-ok/10 text-ok' : s === 'warn' ? 'border-warn/60 bg-warn/10 text-warn' : 'border-dashed border-line-strong text-ink-3')}>
      {s === 'ok' ? <CircleCheck size={20} aria-hidden /> : s === 'warn' ? <TriangleAlert size={19} aria-hidden /> : <CircleDashed size={19} aria-hidden />}
      {s === 'warn' && <span className="absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-bg bg-warn px-1 text-[10px] font-bold leading-none text-bg">{out}</span>}
    </span>
  )
}

function GroupDots({ groups }: { groups: CheckupSummary['groups'] }) {
  return (
    <span className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5" data-group-dots>
      {groups.map((g) => (
        <span key={g.key} className="inline-flex items-center gap-1 text-[11px] text-ink-2" data-group-dot={g.key} data-indicator={g.indicator} title={g.indicator === 'none' ? `${g.label}: tanpa rujukan` : `${g.label}: ${g.outside} dari ${g.total} di luar rujukan`}>
          <span aria-hidden className={cn('size-2 rounded-full', g.indicator === 'ok' ? 'bg-ok' : g.indicator === 'warn' ? 'bg-warn' : 'border border-line-strong')} />
          {g.label}
        </span>
      ))}
    </span>
  )
}

const DIR_TEXT = { low: 'di bawah', high: 'di atas', differs: 'beda dari' } as const

/** Satu baris teks ringkas: item di luar rujukan (dikelompokkan per arah) + jumlah yang berubah. */
function summaryLine(sm: CheckupSummary) {
  const parts: string[] = []
  if (sm.withRef === 0) parts.push('Belum ada item dengan rujukan')
  else if (!sm.outside.length) parts.push(`${sm.withRef} item berujukan, semua di dalam rujukan`)
  else
    for (const dir of ['high', 'low', 'differs'] as const) {
      const xs = sm.outside.filter((o) => o.status === dir)
      if (!xs.length) continue
      const names = xs.slice(0, 3).map((o) => o.label).join(', ') + (xs.length > 3 ? ` +${xs.length - 3}` : '')
      parts.push(`${names} ${DIR_TEXT[dir]} rujukan`)
    }
  if (sm.changed !== null) parts.push(sm.changed ? `${sm.changed} item berubah vs sebelumnya` : 'tidak ada yang berubah vs sebelumnya')
  return parts.join(' · ')
}

/** Tab Checkup (10F): pengingat + daftar checkup ringkas (terbaru di atas). Detail per checkup di halaman sendiri. */
export function CheckupOverview({ checkups, today }: { checkups: Checkup[]; today: string }) {
  const sorted = useMemo(() => sortCheckups(checkups), [checkups])
  const list = useMemo(() => sorted.map((c, i) => ({ c, i, sm: checkupSummary(c, sorted[i - 1] ?? null) })).reverse(), [sorted])

  return (
    <div className="space-y-2.5">
      <DueCard checkups={checkups} today={today} />

      {checkups.length === 0 ? (
        <EmptyState
          icon={<Stethoscope size={22} aria-hidden />}
          title="Belum ada hasil checkup"
          description="Ketik hasil dari laporan checkup (angka & rujukan). PDF tidak perlu diunggah — semua tersimpan hanya di HP ini."
        />
      ) : (
        <Card title={`Riwayat checkup (${checkups.length})`} icon={<ClipboardList size={14} aria-hidden />}>
          <ul className="-my-1 divide-y divide-line" data-checkup-list>
            {list.map(({ c, i, sm }) => (
              <li key={c.id}>
                <a href={hrefFor('health', 'checkup', c.id)} className="flex items-start gap-3 py-2.5" data-checkup-row={c.date}>
                  <IndicatorIcon s={sm.indicator} out={sm.outside.length} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-ink">
                      {fmtDate(c.date)} {i === 0 && <span className="ml-1 rounded bg-volt/15 px-1.5 py-0.5 text-[10px] font-semibold text-volt">BASELINE</span>}
                    </span>
                    <span className="block text-xs text-ink-3">{[c.place, `${sm.filled} item`].filter(Boolean).join(' · ')}</span>
                    <span className="mt-0.5 block text-xs text-ink-2" data-checkup-summary>
                      {summaryLine(sm)}
                    </span>
                    <GroupDots groups={sm.groups} />
                  </span>
                  <ChevronRight size={16} className="mt-3 shrink-0 text-ink-3" aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Disclaimer>Ikon & titik hanya menghitung item vs rujukan di laporan lab: hijau = semua di dalam rujukan, kuning = ada yang di luar, abu-abu = tanpa rujukan. {DISCLAIMER}</Disclaimer>
    </div>
  )
}

/** Detail satu checkup (10F): semua item checkup itu, dibandingkan dengan checkup sebelumnya. */
export function CheckupDetail({ checkups, id }: { checkups: Checkup[]; id: string }) {
  const sorted = useMemo(() => sortCheckups(checkups), [checkups])
  const idx = sorted.findIndex((c) => c.id === id)
  const sel = idx >= 0 ? sorted[idx]! : null
  const upTo = useMemo(() => (idx >= 0 ? sorted.slice(0, idx + 1) : []), [sorted, idx])
  const rows = useMemo(() => compareCheckups(upTo).filter((r) => r.latest.checkupId === id), [upTo, id])
  const [filter, setFilter] = useState<Filter>('all')
  const [open, setOpen] = useState<ItemRow | null>(null)
  if (!sel) return <p className="text-sm text-ink-2">Checkup tidak ditemukan.</p>
  const sm = checkupSummary(sel, sorted[idx - 1] ?? null)
  const hasEarlier = idx > 0
  const shown = rows.filter((r) => (filter === 'outside' ? outside(r.status) : filter === 'changed' ? (r.delta !== null && r.delta !== 0) || r.textChanged : true))
  const groups = [...new Set(shown.map((r) => r.group))]

  return (
    <div className="space-y-2.5" data-checkup-detail={sel.date}>
      <Card>
        <div className="flex items-start gap-3">
          <IndicatorIcon s={sm.indicator} out={sm.outside.length} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-ink">
              {fmtDate(sel.date)} {idx === 0 && <span className="ml-1 rounded bg-volt/15 px-1.5 py-0.5 text-[10px] font-semibold text-volt">BASELINE</span>}
            </p>
            <p className="text-xs text-ink-3">{[sel.place, `${sm.filled} item`].filter(Boolean).join(' · ')}</p>
            <p className="mt-0.5 text-xs text-ink-2" data-checkup-summary>
              {summaryLine(sm)}
            </p>
            <GroupDots groups={sm.groups} />
          </div>
          <a href={hrefFor('health', 'checkup', sel.id, 'edit')} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line-strong px-2.5 py-1.5 text-xs font-medium text-ink" data-checkup-edit>
            <Pencil size={12} aria-hidden /> Ubah
          </a>
        </div>
      </Card>

      <div role="radiogroup" aria-label="Saring item" className="flex gap-1.5" data-checkup-filter>
        {FILTERS.map((f) => (
          <button
            key={f.k}
            type="button"
            role="radio"
            aria-checked={filter === f.k}
            onClick={() => setFilter(f.k)}
            data-filter={f.k}
            className={cn('rounded-full border px-3 py-1 text-xs font-medium', filter === f.k ? 'border-volt bg-volt/10 text-ink' : 'border-line text-ink-2')}
          >
            {f.label}
          </button>
        ))}
      </div>

      {shown.length === 0 && <p className="px-1 text-sm text-ink-3">{filter === 'changed' && !hasEarlier ? 'Checkup pertama (baseline) — belum ada pembanding.' : 'Tidak ada item untuk saringan ini.'}</p>}

      {groups.map((g) => (
        <Card key={g} title={GROUP_LABEL[g] ?? g}>
          <ul className="-my-1 divide-y divide-line" data-group-card={g}>
            {shown
              .filter((r) => r.group === g)
              .map((r) => (
                <li key={r.key}>
                  <button type="button" onClick={() => setOpen(r)} className="flex w-full items-start gap-2 py-2 text-left" data-item-row={r.key}>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-ink">{r.label}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-3">
                        {formatRef(r.latest.item) && <span>Rujukan {formatRef(r.latest.item)}</span>}
                        <RefBadge s={r.status} />
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-semibold text-ink" data-item-latest>
                        {formatResult(r.latest.item)}
                      </span>
                      <span className="block text-[11px] text-ink-3" data-item-change>
                        {!r.previous ? (
                          hasEarlier ? 'pertama kali' : 'baseline'
                        ) : r.unitMismatch ? (
                          'satuan beda'
                        ) : r.delta !== null ? (
                          <span className="inline-flex items-center gap-0.5">
                            {r.dir === 'up' ? <ArrowUp size={11} aria-hidden /> : r.dir === 'down' ? <ArrowDown size={11} aria-hidden /> : <ArrowRight size={11} aria-hidden />}
                            {signed(r.delta)} vs {fmtDate(r.previous.date, 'short')}
                          </span>
                        ) : r.textChanged ? (
                          `berubah · sebelumnya ${formatResult(r.previous.item)}`
                        ) : (
                          'sama'
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </Card>
      ))}

      {sel.doctorNotes.trim() && (
        <Card title="Catatan dokter">
          <p className="whitespace-pre-wrap text-sm text-ink-2" data-doctor-notes>
            {sel.doctorNotes}
          </p>
        </Card>
      )}

      <Disclaimer>{DISCLAIMER}</Disclaimer>

      <ItemSheet row={open} onClose={() => setOpen(null)} />
    </div>
  )
}

function ItemSheet({ row, onClose }: { row: ItemRow | null; onClose: () => void }) {
  const nums = row?.points.filter((p) => p.item.value !== null && !row.unitMismatch).map((p) => ({ date: p.date, value: p.item.value! })) ?? []
  return (
    <BottomSheet open={!!row} title={row?.label ?? ''} onClose={onClose}>
      {row && (
        <div className="space-y-3 text-sm" data-item-sheet={row.key}>
          <Sparkline points={nums} refLow={row.latest.item.refLow} refHigh={row.latest.item.refHigh} />
          <table className="w-full text-left text-xs">
            <thead className="text-ink-3">
              <tr>
                <th className="py-1 font-medium">Tanggal</th>
                <th className="py-1 font-medium">Hasil</th>
                <th className="py-1 font-medium">Rujukan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...row.points].reverse().map((p, i, arr) => (
                <tr key={p.checkupId} data-item-point={p.date}>
                  <td className="py-1.5 text-ink-2">
                    {fmtDate(p.date, 'short')}
                    {i === arr.length - 1 && <span className="ml-1 text-[10px] text-volt">baseline</span>}
                  </td>
                  <td className="py-1.5 font-medium text-ink">
                    {formatResult(p.item)} <RefBadge s={refStatus(p.item)} />
                  </td>
                  <td className="py-1.5 text-ink-3">{formatRef(p.item) ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {row.deltaBase !== null && row.points.length > 2 && (
            <p className="text-xs text-ink-2" data-item-delta-base>
              Dibanding baseline ({fmtDate(row.baseline.date, 'short')}): {signed(row.deltaBase)}
              {row.unit ? ` ${row.unit}` : ''}
            </p>
          )}
          {row.unitMismatch && <p className="text-xs text-warn">Satuan berbeda antar checkup — angka tidak dibandingkan.</p>}
          <p className="text-[11px] text-ink-3">Arah perubahan ditampilkan apa adanya, bukan penilaian. Rujukan bisa berbeda antar laboratorium.</p>
        </div>
      )}
    </BottomSheet>
  )
}
