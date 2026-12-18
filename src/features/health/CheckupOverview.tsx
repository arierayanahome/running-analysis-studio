import { ArrowDown, ArrowRight, ArrowUp, CalendarClock, ChevronRight, ClipboardList, Plus, Stethoscope } from 'lucide-react'
import { useMemo, useState } from 'react'
import { hrefFor } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { cn } from '../../lib/cn'
import { checkupDue, compareCheckups, formatRef, formatResult, GROUP_LABEL, hasResult, REF_LABEL, refStatus, type ItemRow, type RefStatus } from '../../modules/health'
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

/** Tab Checkup: pengingat, daftar checkup, perbandingan per item (baseline → sebelumnya → terbaru). */
export function CheckupOverview({ checkups, today }: { checkups: Checkup[]; today: string }) {
  const rows = useMemo(() => compareCheckups(checkups), [checkups])
  const [filter, setFilter] = useState<Filter>('all')
  const [open, setOpen] = useState<ItemRow | null>(null)
  const latest = checkups.at(-1) ?? null
  const multi = checkups.length > 1
  const shown = rows.filter((r) => (filter === 'outside' ? outside(r.status) : filter === 'changed' ? (r.delta !== null && r.delta !== 0) || r.textChanged : true))
  const groups = [...new Set(shown.map((r) => r.group))]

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
        <>
          <Card title="Riwayat checkup" icon={<ClipboardList size={14} aria-hidden />}>
            <ul className="-my-1 divide-y divide-line">
              {checkups.map((c, i) => {
                const filled = c.items.filter(hasResult)
                const out = filled.filter((it) => outside(refStatus(it))).length
                return (
                  <li key={c.id}>
                    <a href={hrefFor('health', 'checkup', c.id)} className="flex items-center gap-2 py-2 text-sm" data-checkup-row={c.date}>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-ink">
                          {fmtDate(c.date)} {i === 0 && <span className="ml-1 rounded bg-volt/15 px-1.5 py-0.5 text-[10px] font-semibold text-volt">BASELINE</span>}
                        </span>
                        <span className="block text-xs text-ink-3">
                          {[c.place, `${filled.length} item`, out ? `${out} di luar rujukan laporan` : null].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <ChevronRight size={16} className="text-ink-3" aria-hidden />
                    </a>
                  </li>
                )
              })}
            </ul>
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

          {shown.length === 0 && <p className="px-1 text-sm text-ink-3">Tidak ada item untuk saringan ini.</p>}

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
                            {!multi || !r.previous ? (
                              r.points.length === 1 && multi ? `hanya ${fmtDate(r.latest.date, 'short')}` : 'baseline'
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

          {latest?.doctorNotes.trim() && (
            <Card title={`Catatan dokter · ${fmtDate(latest.date, 'short')}`}>
              <p className="whitespace-pre-wrap text-sm text-ink-2" data-doctor-notes>
                {latest.doctorNotes}
              </p>
            </Card>
          )}
        </>
      )}

      <p className="px-1 text-[11px] text-ink-3">
        Aplikasi hanya menampilkan angka & arah perubahan — tidak menilai baik/buruk, tidak menafsirkan hasil lab, dan tidak mendiagnosis. Rujukan berasal dari laporan yang Anda ketik. Diskusikan hasil dengan dokter.
      </p>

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
