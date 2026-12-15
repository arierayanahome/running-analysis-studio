import { AlertTriangle, ChevronRight, Footprints, Info, PersonStanding, Ruler, Scale, Timer } from 'lucide-react'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { CONFIDENCE, ConfidenceBadge } from '../../components/ui/ConfidenceBadge'
import { cn } from '../../lib/cn'
import type { Metric } from '../../modules/biomechanics'
import type { ConfidenceLevel, MetricCategory } from '../../modules/storage/types'
import { studio, type StudioState } from './studioStore'

const GROUPS: { category: MetricCategory; title: string; icon: ReactNode }[] = [
  { category: 'posture', title: 'Postur', icon: <PersonStanding size={14} aria-hidden /> },
  { category: 'lower-body', title: 'Tubuh bawah', icon: <Footprints size={14} aria-hidden /> },
  { category: 'upper-body', title: 'Tubuh atas', icon: <Ruler size={14} aria-hidden /> },
  { category: 'running-metrics', title: 'Gait', icon: <Timer size={14} aria-hidden /> },
  { category: 'symmetry', title: 'Simetri', icon: <Scale size={14} aria-hidden /> },
]

/** Metrik ringkasan (kartu besar) per sudut pandang. */
const SUMMARY: Record<'side' | 'frontal', { key: string; title: string }[]> = {
  side: [
    { key: 'cadence', title: 'Cadence' },
    { key: 'trunk-lean', title: 'Condong tubuh' },
    { key: 'knee-flexion-stance', title: 'Lutut saat stance' },
    { key: 'step-time-symmetry', title: 'Simetri langkah' },
  ],
  frontal: [
    { key: 'cadence', title: 'Cadence' },
    { key: 'lateral-lean', title: 'Condong samping' },
    { key: 'pelvic-drop', title: 'Penurunan panggul' },
    { key: 'step-time-symmetry', title: 'Simetri langkah' },
  ],
}

const ANGLE_LABEL = { 'side-left': 'Samping kiri', 'side-right': 'Samping kanan', front: 'Depan', rear: 'Belakang', unknown: 'Tidak diketahui' } as const
const DOT: Record<ConfidenceLevel, string> = { high: 'bg-ok', medium: 'bg-warn', low: 'bg-low', insufficient: 'bg-none' }
const DECIMALS: Record<string, number> = { spm: 0, ms: 0, '%': 1 }
const num = (v: number, unit: string) =>
  v.toLocaleString('id-ID', { maximumFractionDigits: DECIMALS[unit] ?? 0, minimumFractionDigits: DECIMALS[unit] ?? 0 })
const unitSep = (unit: string) => (unit === '°' ? '' : ' ')
const fmtValue = (m: Metric) => (m.value === null ? null : `${num(m.value, m.unit)}${unitSep(m.unit)}${m.unit}`)

const baseKey = (k: string) => k.replace(/-(left|right)$/, '')
const baseLabel = (l: string) => l.replace(/ \((kiri|kanan)\)$/, '').replace(/ (kiri|kanan)$/, '')

interface Item {
  key: string
  label: string
  single: Metric | null
  left: Metric | null
  right: Metric | null
}

/** Satukan metrik kiri/kanan berkunci dasar sama menjadi satu item. */
function toItems(ms: Metric[]): Item[] {
  const out: Item[] = []
  for (const m of ms) {
    const key = m.side ? baseKey(m.key) : m.key
    let it = out.find((x) => x.key === key)
    if (!it) {
      it = { key, label: m.side ? baseLabel(m.label) : m.label, single: null, left: null, right: null }
      out.push(it)
    }
    if (m.side === 'left') it.left = m
    else if (m.side === 'right') it.right = m
    else it.single = m
  }
  return out
}
const parts = (it: Item) => [it.single, it.left, it.right].filter((m): m is Metric => !!m)

function Level({ level }: { level: ConfidenceLevel }) {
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

function Row({ it, onOpen }: { it: Item; onOpen: () => void }) {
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
        </span>
        <ChevronRight size={18} className="shrink-0 text-ink-3" aria-hidden />
      </button>
    </li>
  )
}

function SummaryTile({ title, it, onOpen }: { title: string; it: Item | undefined; onOpen: () => void }) {
  if (!it) return null
  const ms = parts(it)
  const worst = ms.reduce<ConfidenceLevel>((a, m) => (CONFIDENCE_ORDER.indexOf(m.confidence) < CONFIDENCE_ORDER.indexOf(a) ? m.confidence : a), 'high')
  const known = ms.some((m) => m.value !== null)
  const unit = ms[0]!.unit
  return (
    <button type="button" onClick={onOpen} data-summary={it.key} className="rounded-2xl border border-line bg-surface-2 p-3 text-left">
      <span className="block text-xs text-ink-3">{title}</span>
      {known ? (
        <span className="mt-1 block truncate tabular-nums">
          {it.single ? (
            <span className="text-2xl font-semibold text-ink">{num(it.single.value!, unit)}</span>
          ) : (
            <span className="text-2xl font-semibold text-ink">
              {it.left?.value != null ? num(it.left.value, unit) : '–'}
              <span className="text-ink-3"> / </span>
              {it.right?.value != null ? num(it.right.value, unit) : '–'}
            </span>
          )}
          <span className="text-sm text-ink-2">{unitSep(unit)}{unit}</span>
        </span>
      ) : (
        <span className="mt-1 block text-base font-medium text-ink-2">Tidak diketahui</span>
      )}
      <span className="mt-1 flex items-center justify-between gap-2">
        <Level level={known ? worst : 'insufficient'} />
        {!it.single && <span className="text-[11px] text-ink-3">kiri / kanan</span>}
      </span>
    </button>
  )
}
const CONFIDENCE_ORDER: ConfidenceLevel[] = ['insufficient', 'low', 'medium', 'high']

function DetailSheet({ it, onClose }: { it: Item | null; onClose: () => void }) {
  const jump = (t: number) => {
    onClose()
    studio.requestSeek(t)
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
                {m.value !== null && m.timestamp !== null && (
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

export function BiomechanicsCard({ s }: { s: StudioState }) {
  const bio = s.pose.bio
  const items = useMemo(() => (bio ? toItems(bio.metrics) : []), [bio])
  const groups = useMemo(() => GROUPS.filter((g) => items.some((it) => parts(it)[0]!.category === g.category)), [items])
  const [group, setGroup] = useState<MetricCategory | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const close = useCallback(() => setOpen(null), [])
  const active = groups.find((g) => g.category === group)?.category ?? groups[0]?.category
  const opened = items.find((it) => it.key === open) ?? null

  if (!s.cameraAngle) return null
  if (!bio)
    return (
      <Card title="Hasil biomekanika">
        <p className="text-sm text-ink-2">Menghitung…</p>
      </Card>
    )
  const counted = bio.metrics.filter((m) => m.value !== null).length
  const summary = bio.view === 'unknown' ? [] : SUMMARY[bio.view]

  return (
    <Card title="Hasil biomekanika" icon={<Footprints size={14} aria-hidden />}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
        <button
          type="button"
          onClick={() => studio.setTab('sesi')}
          className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-ink"
        >
          {ANGLE_LABEL[s.cameraAngle]} <span className="text-volt">· Ubah</span>
        </button>
        <span>
          {counted}/{bio.metrics.length} metrik terhitung{bio.steps > 0 && ` · ${bio.steps} langkah`}
        </span>
      </div>
      {bio.viewConsistent === false && (
        <p role="alert" className="mt-2 flex gap-1.5 rounded-lg bg-warn/10 p-2 text-xs text-warn">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden />
          Posisi bahu tidak cocok dengan sudut kamera yang dipilih. Sudut sendi diturunkan ke Low — periksa sudut atau rekam ulang tegak lurus
          arah lari.
        </p>
      )}

      {bio.metrics.length === 0 ? (
        <p className="mt-3 text-sm text-ink-2">{bio.notes[0] ?? 'Tidak ada metrik untuk sudut kamera ini.'}</p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {summary.map((t) => (
              <SummaryTile key={t.key} title={t.title} it={items.find((it) => it.key === t.key)} onOpen={() => setOpen(t.key)} />
            ))}
          </div>

          <div data-no-swipe role="tablist" aria-label="Kategori metrik" className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {groups.map((g) => (
              <button
                key={g.category}
                type="button"
                role="tab"
                aria-selected={g.category === active}
                onClick={() => setGroup(g.category)}
                className={cn(
                  'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm',
                  g.category === active ? 'border-volt/50 bg-volt/10 text-volt' : 'border-line text-ink-2',
                )}
              >
                {g.icon}
                {g.title}
              </button>
            ))}
          </div>

          <ul className="mt-1 divide-y divide-line" aria-label={groups.find((g) => g.category === active)?.title}>
            {items
              .filter((it) => parts(it)[0]!.category === active)
              .map((it) => (
                <Row key={it.key} it={it} onOpen={() => setOpen(it.key)} />
              ))}
          </ul>
        </>
      )}

      <details className="mt-3 rounded-xl bg-surface-2 p-3 text-xs text-ink-2">
        <summary className="flex cursor-pointer select-none items-center gap-1.5 font-medium text-ink">
          <Info size={13} aria-hidden /> Catatan & keterbatasan
        </summary>
        <div className="mt-2 space-y-1">
          {bio.notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
          <p>
            Estimasi 2D dari satu kamera — bukan motion capture 3D atau pengukuran laboratorium. Sudut dipengaruhi perspektif. Tidak ada skor
            keseluruhan dan hasil ini bukan diagnosis cedera. Stride length tidak dihitung (tanpa kalibrasi skala).
          </p>
        </div>
      </details>

      <DetailSheet it={opened} onClose={close} />
    </Card>
  )
}
