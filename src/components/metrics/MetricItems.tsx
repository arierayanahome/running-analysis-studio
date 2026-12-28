import { ChevronRight, Footprints, PersonStanding, Ruler, Scale, Timer } from 'lucide-react'
import type { ReactNode } from 'react'
import { BottomSheet } from '../ui/BottomSheet'
import { CONFIDENCE, ConfidenceBadge } from '../ui/ConfidenceBadge'
import { cn } from '../../lib/cn'
import type { Metric } from '../../modules/biomechanics/types'
import { barPct, rangeFor, rangeVerdict, type RangeState } from '../../modules/report/ranges'
import type { ConfidenceLevel, MetricCategory } from '../../modules/storage/types'

/** Komponen tampilan metrik bersama: kartu hasil Studio & halaman Laporan. */

export const GROUPS: {
  category: MetricCategory
  title: string
  icon: ReactNode
}[] = [
  {
    category: 'posture',
    title: 'Postur',
    icon: <PersonStanding size={14} aria-hidden />,
  },
  {
    category: 'lower-body',
    title: 'Tubuh bawah',
    icon: <Footprints size={14} aria-hidden />,
  },
  {
    category: 'upper-body',
    title: 'Tubuh atas',
    icon: <Ruler size={14} aria-hidden />,
  },
  {
    category: 'running-metrics',
    title: 'Gait',
    icon: <Timer size={14} aria-hidden />,
  },
  {
    category: 'symmetry',
    title: 'Simetri',
    icon: <Scale size={14} aria-hidden />,
  },
]

/** Metrik ringkasan (kartu besar) per sudut pandang. */
export const SUMMARY: Record<'side' | 'frontal', { key: string; title: string }[]> = {
  side: [
    { key: 'trunk-lean', title: 'Condong batang tubuh' },
    { key: 'foot-position-ic', title: 'Posisi kaki saat IC' },
    { key: 'cadence', title: 'Cadence' },
    { key: 'knee-flexion-stance', title: 'Lutut saat stance' },
  ],
  frontal: [
    { key: 'lateral-lean', title: 'Condong samping' },
    { key: 'pelvic-drop', title: 'Penurunan panggul' },
    { key: 'cadence', title: 'Cadence' },
    { key: 'step-time-symmetry', title: 'Simetri langkah' },
  ],
}

export const ANGLE_LABEL = {
  'side-left': 'Samping kiri',
  'side-right': 'Samping kanan',
  front: 'Depan',
  rear: 'Belakang',
  unknown: 'Tidak diketahui',
} as const
const DOT: Record<ConfidenceLevel, string> = {
  high: 'bg-ok',
  medium: 'bg-warn',
  low: 'bg-low',
  insufficient: 'bg-none',
}
const DECIMALS: Record<string, number> = { spm: 0, ms: 0, '%': 1 }
export const num = (v: number, unit: string) =>
  v.toLocaleString('id-ID', {
    maximumFractionDigits: DECIMALS[unit] ?? 0,
    minimumFractionDigits: DECIMALS[unit] ?? 0,
  })
export const unitSep = (unit: string) => (unit === '°' ? '' : ' ')
const fmtValue = (m: Metric) => (m.value === null ? null : `${num(m.value, m.unit)}${unitSep(m.unit)}${m.unit}`)

const baseKey = (k: string) => k.replace(/-(left|right)$/, '')
const baseLabel = (l: string) => l.replace(/ \((kiri|kanan)\)$/, '').replace(/ (kiri|kanan)$/, '')

export interface Item {
  key: string
  label: string
  single: Metric | null
  left: Metric | null
  right: Metric | null
}

/** Satukan metrik kiri/kanan berkunci dasar sama menjadi satu item. */
export function toItems(ms: Metric[]): Item[] {
  const out: Item[] = []
  for (const m of ms) {
    const key = m.side ? baseKey(m.key) : m.key
    let it = out.find((x) => x.key === key)
    if (!it) {
      it = {
        key,
        label: m.side ? baseLabel(m.label) : m.label,
        single: null,
        left: null,
        right: null,
      }
      out.push(it)
    }
    if (m.side === 'left') it.left = m
    else if (m.side === 'right') it.right = m
    else it.single = m
  }
  return out
}
export const parts = (it: Item) => [it.single, it.left, it.right].filter((m): m is Metric => !!m)

export function Level({ level }: { level: ConfidenceLevel }) {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-ink-3">
      <span className={cn('size-1.5 rounded-full', DOT[level])} aria-hidden />
      {CONFIDENCE[level].label}
    </span>
  )
}

function SideValue({ m, name }: { m: Metric; name?: string }) {
  const v = fmtValue(m)
  return (
    <span data-metric={m.key} className="inline-flex flex-col">
      <span className="tabular-nums">
        {name && <span className="mr-1 text-xs text-ink-3">{name}</span>}
        {v ? <span className="font-semibold text-ink">{v}</span> : <span className="text-sm text-ink-3">Tidak diketahui</span>}
      </span>
      <Level level={m.confidence} />
    </span>
  )
}

export function Row({ it, onOpen }: { it: Item; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen} data-item={it.key} className="flex w-full items-center gap-3 py-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-ink">{it.label}</span>
          <span className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
            {it.single && <SideValue m={it.single} />}
            {it.left && <SideValue m={it.left} name="Kiri" />}
            {it.right && <SideValue m={it.right} name="Kanan" />}
          </span>
          <RangeBar it={it} compact />
        </span>
        <ChevronRight size={18} className="shrink-0 text-ink-3" aria-hidden />
      </button>
    </li>
  )
}

const SIDE_SHORT = { left: 'kiri', right: 'kanan' } as const

/** 0.11.15: penilaian satu item (kiri/kanan digabung) terhadap kisaran umum. */
export function itemVerdict(it: Item): { state: RangeState; text: string } | null {
  const vs = parts(it)
    .map((m) => ({ m, v: rangeVerdict(m) }))
    .filter((x): x is { m: Metric; v: NonNullable<ReturnType<typeof rangeVerdict>> } => !!x.v)
  if (!vs.length) return null
  if (vs.some((x) => x.v.state === 'low')) return { state: 'low', text: 'Keyakinan rendah — tidak dinilai.' }
  for (const st of ['out', 'neutral'] as const) {
    const hit = vs.filter((x) => x.v.state === st)
    if (!hit.length) continue
    const who = vs.length > 1 && hit.length < vs.length && hit[0]!.m.side ? `Sisi ${SIDE_SHORT[hit[0]!.m.side]}: ` : ''
    return { state: st, text: who + hit[0]!.v.text }
  }
  return { state: 'in', text: vs[0]!.v.text }
}

const MARK: Record<RangeState, string> = { in: 'bg-ok', out: 'bg-low', neutral: 'bg-ink-2', low: 'bg-ink-3' }

/** Bar kisaran umum (hanya metrik yang punya kisaran di aturan laporan). */
export function RangeBar({ it, compact }: { it: Item; compact?: boolean }) {
  const r = rangeFor(it.key)
  const ms = parts(it).filter((m) => m.value !== null)
  const verdict = itemVerdict(it)
  if (!r || !ms.length || !verdict) return null
  const zl = barPct(r, r.zone[0])
  const zw = barPct(r, r.zone[1]) - zl
  const dom = (v: number) => `${num(v, ms[0]!.unit)}${unitSep(ms[0]!.unit)}${ms[0]!.unit}`
  return (
    <span className={cn('block', compact ? 'mt-2 max-w-60' : 'mt-3')} data-range={verdict.state}>
      <span className={cn('relative block rounded-full bg-line/70', compact ? 'h-1.5' : 'h-2')}>
        <span className={cn('absolute inset-y-0 rounded-full', verdict.state === 'low' ? 'bg-ink-3/30' : 'bg-ok/30')} style={{ left: `${zl}%`, width: `${zw}%` }} />
        {ms.map((m, k) => (
          <span
            key={m.key}
            className={cn('absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface-2', compact ? 'size-2.5' : 'size-3.5', k ? 'bg-ink-2' : MARK[verdict.state])}
            style={{ left: `${barPct(r, m.value!)}%` }}
            aria-hidden
          />
        ))}
      </span>
      {!compact && (
        <span className="mt-1 flex justify-between gap-2 text-[11px] text-ink-3">
          <span>{dom(r.domain[0])}</span>
          <span className="text-center">{r.text}</span>
          <span>{dom(r.domain[1])}</span>
        </span>
      )}
    </span>
  )
}

/** 0.11.15: kartu metrik ringkasan — angka, ± SD, sampel, bar kisaran umum & satu kalimat. Ketuk → popup detail. */
export function SummaryTile({ title, it, onOpen, compact }: { title: string; it: Item | undefined; onOpen: () => void; compact?: boolean }) {
  if (!it) return null
  if (compact) return <CompactTile title={title} it={it} onOpen={onOpen} />
  const ms = parts(it)
  const worst = ms.reduce<ConfidenceLevel>((a, m) => (CONFIDENCE_ORDER.indexOf(m.confidence) < CONFIDENCE_ORDER.indexOf(a) ? m.confidence : a), 'high')
  const known = ms.some((m) => m.value !== null)
  const unit = ms[0]!.unit
  const verdict = itemVerdict(it)
  const s = it.single
  const sub = s
    ? [s.variation !== null ? `± ${num(s.variation, unit)}` : null, `${s.samples} sampel`].filter(Boolean).join(' · ')
    : `kiri / kanan · ${it.left?.samples ?? 0} + ${it.right?.samples ?? 0} sampel`
  const reason = ms.find((m) => m.reason)?.reason
  return (
    <button type="button" onClick={onOpen} data-summary={it.key} className="block w-full rounded-2xl border border-line bg-surface-2 p-3 text-left">
      <span className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-ink">{title}</span>
        <Level level={known ? worst : 'insufficient'} />
      </span>
      {known ? (
        <span className="mt-1 flex items-baseline gap-1.5 tabular-nums">
          <span className="text-2xl font-semibold text-ink">
            {s ? (
              num(s.value!, unit)
            ) : (
              <>
                {it.left?.value != null ? num(it.left.value, unit) : '–'}
                <span className="text-ink-3"> / </span>
                {it.right?.value != null ? num(it.right.value, unit) : '–'}
              </>
            )}
          </span>
          <span className="-ml-1.5 text-sm text-ink-2">
            {unitSep(unit)}
            {unit}
          </span>
          {sub && <span className="min-w-0 truncate text-xs text-ink-3">· {sub}</span>}
        </span>
      ) : (
        <span className="mt-1 block text-base font-medium text-ink-2">Tidak diketahui</span>
      )}
      {known && <RangeBar it={it} />}
      {known && verdict && verdict.state !== 'low' ? (
        <span className="mt-2 block text-xs leading-snug text-ink-2" data-verdict={verdict.state}>
          {verdict.text}
        </span>
      ) : (
        (!known || verdict?.state === 'low') && reason && <span className="mt-2 block text-xs leading-snug text-ink-3">{reason}</span>
      )}
      <span className="mt-2 flex items-center justify-end gap-0.5 text-xs font-medium text-volt">
        Detail <ChevronRight size={14} aria-hidden />
      </span>
    </button>
  )
}
/** Ubin ringkas (halaman Laporan, 2 kolom): angka + keyakinan + bar kisaran kecil; kalimat ada di Temuan. */
function CompactTile({ title, it, onOpen }: { title: string; it: Item; onOpen: () => void }) {
  const ms = parts(it)
  const worst = ms.reduce<ConfidenceLevel>((a, m) => (CONFIDENCE_ORDER.indexOf(m.confidence) < CONFIDENCE_ORDER.indexOf(a) ? m.confidence : a), 'high')
  const known = ms.some((m) => m.value !== null)
  const unit = ms[0]!.unit
  return (
    <button type="button" onClick={onOpen} data-summary={it.key} className="rounded-2xl border border-line bg-surface-2 p-3 text-left">
      <span className="block text-xs text-ink-3">{title}</span>
      {known ? (
        <span className="mt-1 block truncate tabular-nums">
          <span className="text-2xl font-semibold text-ink">
            {it.single ? (
              num(it.single.value!, unit)
            ) : (
              <>
                {it.left?.value != null ? num(it.left.value, unit) : '–'}
                <span className="text-ink-3"> / </span>
                {it.right?.value != null ? num(it.right.value, unit) : '–'}
              </>
            )}
          </span>
          <span className="text-sm text-ink-2">
            {unitSep(unit)}
            {unit}
          </span>
        </span>
      ) : (
        <span className="mt-1 block text-base font-medium text-ink-2">Tidak diketahui</span>
      )}
      <span className="mt-1 flex items-center justify-between gap-2">
        <Level level={known ? worst : 'insufficient'} />
        {!it.single && <span className="text-[11px] text-ink-3">kiri / kanan</span>}
      </span>
      {known && <RangeBar it={it} compact />}
    </button>
  )
}
const CONFIDENCE_ORDER: ConfidenceLevel[] = ['insufficient', 'low', 'medium', 'high']

export function DetailSheet({ it, onClose, onJump }: { it: Item | null; onClose: () => void; onJump?: (t: number) => void }) {
  const jump = (t: number) => {
    onClose()
    onJump?.(t)
  }
  const ms = it ? parts(it) : []
  const reasons = [...new Set(ms.map((m) => m.reason).filter((r): r is string => !!r))]
  return (
    <BottomSheet open={!!it} title={it?.label ?? ''} onClose={onClose}>
      {it && (
        <div className="space-y-3 text-sm">
          <div className={cn('grid gap-2', ms.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
            {ms.map((m) => (
              <div key={m.key} className="rounded-xl bg-surface-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-ink-3">{m.side === 'left' ? 'Kiri' : m.side === 'right' ? 'Kanan' : 'Nilai'}</span>
                  <ConfidenceBadge level={m.confidence} />
                </div>
                <p className="mt-1 tabular-nums">
                  {m.value !== null ? (
                    <>
                      <span className="text-2xl font-semibold text-ink">{num(m.value, m.unit)}</span>
                      {m.variation !== null && <span className="text-sm text-ink-2"> ± {num(m.variation, m.unit)}</span>}
                      <span className="text-sm text-ink-2"> {m.unit}</span>
                    </>
                  ) : (
                    <span className="font-medium text-ink-2">Tidak diketahui</span>
                  )}
                </p>
                <p className="text-xs text-ink-3">{m.samples} sampel</p>
                {onJump && m.value !== null && m.timestamp !== null && (
                  <button type="button" onClick={() => jump(m.timestamp!)} className="mt-2 text-xs font-medium text-volt">
                    Lihat frame ({m.timestamp.toFixed(2)} s)
                  </button>
                )}
              </div>
            ))}
          </div>
          {reasons.length > 0 && (
            <div className="rounded-xl border border-line p-3">
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-2">Catatan confidence</p>
              {reasons.map((r) => (
                <p key={r} className="text-ink-2">
                  {r}
                </p>
              ))}
            </div>
          )}
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-2">Cara menghitung</p>
            <p className="text-ink-2">{ms[0]?.explanation}</p>
          </div>
          <p className="text-xs text-ink-3">± = simpangan baku antar-sampel. Estimasi 2D, bukan pengukuran laboratorium.</p>
        </div>
      )}
    </BottomSheet>
  )
}
