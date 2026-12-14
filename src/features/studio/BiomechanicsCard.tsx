import { AlertTriangle, Footprints, Info, PersonStanding, Ruler, Scale, Timer } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card } from '../../components/ui/Card'
import { ConfidenceBadge } from '../../components/ui/ConfidenceBadge'
import type { Metric } from '../../modules/biomechanics'
import type { MetricCategory } from '../../modules/storage/types'
import { studio, type StudioState } from './studioStore'

const GROUPS: { category: MetricCategory; title: string; icon: ReactNode }[] = [
  { category: 'posture', title: 'Postur', icon: <PersonStanding size={15} aria-hidden /> },
  { category: 'lower-body', title: 'Tubuh bawah', icon: <Footprints size={15} aria-hidden /> },
  { category: 'upper-body', title: 'Tubuh atas', icon: <Ruler size={15} aria-hidden /> },
  { category: 'running-metrics', title: 'Gait & metrik lari', icon: <Timer size={15} aria-hidden /> },
  { category: 'symmetry', title: 'Simetri', icon: <Scale size={15} aria-hidden /> },
]

const DECIMALS: Record<string, number> = { spm: 0, ms: 0, '%': 1 }
const num = (v: number, unit: string) =>
  v.toLocaleString('id-ID', { maximumFractionDigits: DECIMALS[unit] ?? 0, minimumFractionDigits: DECIMALS[unit] ?? 0 })

function MetricRow({ m }: { m: Metric }) {
  const known = m.value !== null
  return (
    <li className="py-2.5" data-metric={m.key}>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm text-ink">{m.label}</p>
        <ConfidenceBadge level={m.confidence} />
      </div>
      <p className="mt-0.5 tabular-nums">
        {known ? (
          <>
            <span className="text-lg font-semibold text-ink">{num(m.value!, m.unit)}</span>
            {m.variation !== null && <span className="text-sm text-ink-2"> ± {num(m.variation, m.unit)}</span>}
            <span className="text-sm text-ink-2"> {m.unit}</span>
            <span className="ml-2 text-xs text-ink-3">n = {m.samples}</span>
          </>
        ) : (
          <span className="text-sm font-medium text-ink-2">Tidak diketahui</span>
        )}
      </p>
      {m.reason && <p className={known ? 'mt-1 text-xs text-ink-3' : 'mt-1 text-xs text-warn'}>{m.reason}</p>}
      <details className="mt-1 text-xs text-ink-3">
        <summary className="cursor-pointer select-none">Cara menghitung</summary>
        <p className="mt-1">{m.explanation}</p>
      </details>
      {known && m.timestamp !== null && (
        <button type="button" onClick={() => studio.requestSeek(m.timestamp!)} className="mt-1 text-xs font-medium text-volt">
          Lihat frame contoh ({m.timestamp.toFixed(2)} s)
        </button>
      )}
    </li>
  )
}

const baseKey = (k: string) => k.replace(/-(left|right)$/, '')
const baseLabel = (l: string) => l.replace(/ \((kiri|kanan)\)$/, '').replace(/ (kiri|kanan)$/, '')

/** Kelompokkan metrik kiri/kanan dengan kunci dasar sama menjadi satu baris perbandingan. */
function rows(ms: Metric[]): (Metric | [Metric, Metric])[] {
  const out: (Metric | [Metric, Metric])[] = []
  const used = new Set<string>()
  for (const m of ms) {
    if (used.has(m.key)) continue
    if (m.side) {
      const other = ms.find((x) => x !== m && x.side && x.side !== m.side && baseKey(x.key) === baseKey(m.key))
      if (other) {
        used.add(other.key)
        out.push(m.side === 'left' ? [m, other] : [other, m])
        continue
      }
    }
    out.push(m)
  }
  return out
}

function SideValue({ m, name }: { m: Metric; name: string }) {
  const known = m.value !== null
  return (
    <div className="rounded-xl bg-surface-2 p-2.5" data-metric={m.key}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-ink-3">{name}</span>
        <ConfidenceBadge level={m.confidence} />
      </div>
      <p className="mt-1 tabular-nums">
        {known ? (
          <>
            <span className="text-lg font-semibold text-ink">{num(m.value!, m.unit)}</span>
            {m.variation !== null && <span className="text-xs text-ink-2"> ± {num(m.variation, m.unit)}</span>}
            <span className="text-xs text-ink-2"> {m.unit}</span>
          </>
        ) : (
          <span className="text-sm font-medium text-ink-2">Tidak diketahui</span>
        )}
      </p>
      <p className="text-xs text-ink-3">n = {m.samples}</p>
      {known && m.timestamp !== null && (
        <button type="button" onClick={() => studio.requestSeek(m.timestamp!)} className="mt-1 text-xs font-medium text-volt">
          Lihat frame ({m.timestamp.toFixed(2)} s)
        </button>
      )}
    </div>
  )
}

function PairRow({ pair: [l, r] }: { pair: [Metric, Metric] }) {
  const reasons = [...new Set([l.reason, r.reason].filter(Boolean))]
  return (
    <li className="py-2.5">
      <p className="text-sm text-ink">{baseLabel(l.label)}</p>
      <div className="mt-1.5 grid grid-cols-2 gap-2">
        <SideValue m={l} name="Kiri" />
        <SideValue m={r} name="Kanan" />
      </div>
      {reasons.map((x) => (
        <p key={x} className={l.value === null && r.value === null ? 'mt-1 text-xs text-warn' : 'mt-1 text-xs text-ink-3'}>
          {x}
        </p>
      ))}
      <details className="mt-1 text-xs text-ink-3">
        <summary className="cursor-pointer select-none">Cara menghitung</summary>
        <p className="mt-1">{l.explanation}</p>
      </details>
    </li>
  )
}

export function BiomechanicsCard({ s }: { s: StudioState }) {
  const bio = s.pose.bio
  if (!s.cameraAngle) return null
  if (!bio)
    return (
      <Card title="Hasil biomekanika">
        <p className="text-sm text-ink-2">Menghitung…</p>
      </Card>
    )
  const viewText = bio.view === 'side' ? 'Tampak samping (sagital)' : bio.view === 'frontal' ? 'Tampak depan/belakang (frontal)' : 'Sudut kamera tidak diketahui'
  const counted = bio.metrics.filter((m) => m.value !== null).length
  return (
    <Card title="Hasil biomekanika" icon={<Footprints size={14} aria-hidden />}>
      <div className="space-y-1 text-xs text-ink-2">
        <p>
          {viewText} · {counted} dari {bio.metrics.length} metrik dapat dihitung
          {bio.steps > 0 && ` · ${bio.steps} langkah, ${bio.strides} stride`}
        </p>
        {bio.viewConsistent === false && (
          <p role="alert" className="flex gap-1.5 rounded-lg bg-warn/10 p-2 text-warn">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden />
            Posisi bahu di video tidak cocok dengan sudut kamera yang dipilih. Sudut sendi diturunkan ke Low — periksa pilihan sudut atau
            rekam ulang tegak lurus arah lari.
          </p>
        )}
        {s.pose.cameraMoving === null && <p className="text-ink-3">Stabilitas kamera belum diukur (jalankan Quality Check pada segmen ini).</p>}
      </div>

      {bio.metrics.length === 0 ? (
        <p className="mt-3 text-sm text-ink-2">{bio.notes[0] ?? 'Tidak ada metrik untuk sudut kamera ini.'}</p>
      ) : (
        <div className="mt-2 space-y-3">
          {GROUPS.map((g) => {
            const ms = bio.metrics.filter((m) => m.category === g.category)
            if (!ms.length) return null
            return (
              <section key={g.category} aria-label={g.title}>
                <h3 className="flex items-center gap-1.5 border-b border-line pb-1.5 pt-2 text-xs font-medium uppercase tracking-wide text-ink-2">
                  {g.icon} {g.title}
                </h3>
                <ul className="divide-y divide-line">
                  {rows(ms).map((row) =>
                    Array.isArray(row) ? <PairRow key={row[0].key} pair={row} /> : <MetricRow key={row.key} m={row} />,
                  )}
                </ul>
              </section>
            )
          })}
        </div>
      )}

      <div className="mt-3 flex gap-2 rounded-xl bg-surface-2 p-3 text-xs text-ink-2">
        <Info size={14} className="mt-0.5 shrink-0" aria-hidden />
        <div className="space-y-1">
          {bio.notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
          <p>
            Estimasi 2D dari satu kamera — bukan motion capture 3D atau pengukuran laboratorium. Sudut dipengaruhi perspektif. Tidak ada skor
            keseluruhan dan hasil ini bukan diagnosis cedera. Stride length tidak dihitung (tanpa kalibrasi skala).
          </p>
        </div>
      </div>
    </Card>
  )
}
