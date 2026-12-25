import { BarChart3 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { changePct, currentVsPrevToDate, periodVolumes, type PeriodMode } from '../../modules/history'
import { formatPace } from '../../modules/journal'
import type { Activity } from '../../modules/storage/types'

const MODES: { id: PeriodMode; label: string }[] = [
  { id: 'week', label: 'Minggu' },
  { id: 'month', label: 'Bulan' },
  { id: 'semester', label: 'Semester' },
  { id: 'year', label: 'Tahun' },
]
const MODE_KEY = 'rt40-history-period'
const readMode = (): PeriodMode => {
  try {
    const v = localStorage.getItem(MODE_KEY)
    return MODES.some((m) => m.id === v) ? (v as PeriodMode) : 'month'
  } catch {
    return 'month'
  }
}
const SHORT_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const PREV: Record<PeriodMode, string> = { week: 'minggu lalu', month: 'bulan lalu', semester: 'semester lalu', year: 'tahun lalu' }
const km = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })

/**
 * Paket G: grafik volume di atas Riwayat. Batang = km per periode (ikut filter jenis lari); ketuk batang → angka periode itu.
 * Periode tanpa lari = 0 km; pace "—" bila tidak ada lari dengan jarak & waktu.
 */
export function HistoryChart({ list, today, filterLabel }: { list: Activity[]; today: string; filterLabel: string | null }) {
  const [mode, setMode] = useState<PeriodMode>(readMode)
  const bars = useMemo(() => periodVolumes(list, mode, today), [list, mode, today])
  const [pick, setPick] = useState<number | null>(null)
  const i = pick !== null && pick < bars.length ? pick : bars.length - 1
  const b = bars[i]!
  const max = Math.max(1, ...bars.map((x) => x.km))
  // Paket I: periode berjalan dibanding periode lalu s.d. titik yang sama
  const live = i === bars.length - 1 ? currentVsPrevToDate(list, bars, mode, today) : null
  const ch = i === bars.length - 1 ? (live?.pct ?? null) : changePct(bars, i)
  const choose = (m: PeriodMode) => {
    setMode(m)
    setPick(null)
    try {
      localStorage.setItem(MODE_KEY, m)
    } catch {
      /* penyimpanan terkunci: pilihan berlaku sesi ini saja */
    }
  }
  return (
    <Card title={filterLabel ? `Volume lari · ${filterLabel}` : 'Volume lari'} icon={<BarChart3 size={14} aria-hidden />}>
      <div data-history-chart={mode}>
        <div role="tablist" aria-label="Periode grafik" className="mb-3 flex rounded-xl bg-surface-2 p-0.5">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} onClick={() => choose(m.id)} className={cn('h-9 flex-1 rounded-lg text-xs font-medium', mode === m.id ? 'bg-volt text-volt-ink' : 'text-ink-2')} data-history-period={m.id}>
              {m.label}
            </button>
          ))}
        </div>
        <p className="flex items-baseline gap-2" data-history-pick={b.key}>
          <span className="font-display text-[28px] font-bold leading-none text-ink" data-history-km>
            {km(b.km)} km
          </span>
          <span className="truncate text-xs text-ink-2">{b.label}</span>
        </p>
        <p className="mt-1 min-h-4 text-xs text-ink-2" data-history-meta>
          {b.runs} lari · rata-rata {b.paceSec === null ? '—' : `${formatPace(b.paceSec)} /km`}
          {ch !== null && (
            <span className={ch >= 0 ? 'text-ok' : 'text-warn'}>
              {' '}
              · {ch >= 0 ? '▲' : '▼'} {Math.abs(ch)}% vs {PREV[mode]}{live ? ` s.d. ${Number(live.to.slice(8, 10))} ${SHORT_MON[Number(live.to.slice(5, 7)) - 1]}` : ''}
            </span>
          )}
        </p>
        <div className="mt-3 flex h-28 items-end gap-1 border-b border-line-strong" data-history-bars>
          {bars.map((x, k) => (
            <button
              key={x.key}
              type="button"
              onClick={() => setPick(k)}
              aria-label={`${x.label}: ${km(x.km)} km, ${x.runs} lari`}
              aria-pressed={k === i}
              className="flex h-full min-w-0 flex-1 items-end"
              data-history-bar={x.key}
            >
              <span className={cn('block w-full rounded-t', k === i ? 'bg-volt' : 'bg-line-strong')} style={{ height: x.km > 0 ? `${Math.max(4, (x.km / max) * 100)}%` : '2px' }} />
            </button>
          ))}
        </div>
        <div className="mt-1 flex gap-1" aria-hidden>
          {bars.map((x, k) => (
            <span key={x.key} className={cn('min-w-0 flex-1 truncate text-center text-[10px]', k === i ? 'font-semibold text-ink' : 'text-ink-3')}>
              {x.short}
            </span>
          ))}
        </div>
      </div>
    </Card>
  )
}
