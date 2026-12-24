import { AlertTriangle, Footprints, Info } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { ANGLE_LABEL, DetailSheet, GROUPS, parts, Row, SUMMARY, SummaryTile, toItems } from '../../components/metrics/MetricItems'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import type { MetricCategory } from '../../modules/storage/types'
import { studio, type StudioState } from './studioStore'

export function BiomechanicsCard({ s }: { s: StudioState }) {
  const bio = s.pose.bio
  const items = useMemo(() => (bio ? toItems(bio.metrics) : []), [bio])
  const groups = useMemo(() => GROUPS.filter((g) => items.some((it) => parts(it)[0]!.category === g.category)), [items])
  const [group, setGroup] = useState<MetricCategory | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const close = useCallback(() => setOpen(null), [])
  const jump = useCallback((t: number) => studio.requestSeek(t), [])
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
          {counted}/{bio.metrics.length} metrik terhitung
          {bio.steps > 0 && ` · ${bio.steps} langkah`}
        </span>
      </div>
      {bio.viewConsistent === false && (
        <p role="alert" className="mt-2 flex gap-1.5 rounded-lg bg-warn/10 p-2 text-xs text-warn">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden />
          Posisi bahu tidak cocok dengan sudut kamera yang dipilih. Sudut sendi diturunkan ke Low — periksa sudut atau rekam ulang tegak lurus arah lari.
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

          <div data-no-swipe role="tablist" aria-label="Kategori metrik" className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1">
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
            Estimasi 2D dari satu kamera — bukan motion capture 3D atau pengukuran laboratorium. Sudut dipengaruhi perspektif. Tidak ada skor keseluruhan dan
            hasil ini bukan diagnosis cedera. Stride length tidak dihitung (tanpa kalibrasi skala).
          </p>
        </div>
      </details>

      <DetailSheet it={opened} onClose={close} onJump={jump} />
    </Card>
  )
}
