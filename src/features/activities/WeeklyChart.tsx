import { useState } from 'react'
import type { WeekBucket } from '../../modules/training'

const fmtKm = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })

/**
 * Volume lari per minggu (satu seri → tanpa legenda). SVG murni, bar tipis dengan ujung membulat,
 * label hanya pada minggu terakhir & tertinggi; ketuk bar untuk angka. Tabel tersedia di bawahnya.
 */
export function WeeklyChart({ weeks, current }: { weeks: WeekBucket[]; current: WeekBucket }) {
  const all = [...weeks, current]
  const [sel, setSel] = useState<number | null>(null)
  const max = Math.max(1, ...all.map((w) => w.km))
  const W = 320
  const H = 132
  const top = 18
  const base = H - 18
  const slot = W / all.length
  const bw = Math.min(18, slot - 6)
  const peak = all.reduce((m, w, i) => (w.km > all[m]!.km ? i : m), 0)
  const shown = sel ?? all.length - 1
  const s = all[shown]!
  return (
    <figure data-weekly-chart>
      <figcaption className="mb-2 flex items-baseline justify-between gap-2 text-xs text-ink-2">
        <span>
          {shown === all.length - 1 ? 'Minggu ini (berjalan)' : `Minggu ${shortDate(s.start)}`}: <span className="font-semibold tabular-nums text-ink">{fmtKm(s.km)} km</span> · {s.runs}× lari
        </span>
        <span className="text-ink-3">ketuk bar</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Volume lari per minggu, ${all.length} minggu terakhir. Tertinggi ${fmtKm(all[peak]!.km)} km.`}>
        <line x1={0} x2={W} y1={base} y2={base} stroke="var(--color-line)" strokeWidth={1} />
        {all.map((w, i) => {
          const h = w.km > 0 ? Math.max(8, ((base - top) * w.km) / max) : 0
          const x = i * slot + (slot - bw) / 2
          const isCur = i === all.length - 1
          const on = i === shown
          return (
            <g key={w.start} onClick={() => setSel(i)} className="cursor-pointer">
              <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" />
              {h > 0 && (
                <path
                  d={`M${x},${base} v${-(h - 4)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 v${h - 4} z`}
                  fill={isCur ? 'none' : 'var(--color-volt)'}
                  stroke={isCur ? 'var(--color-volt)' : 'none'}
                  strokeWidth={isCur ? 1.5 : 0}
                  strokeDasharray={isCur ? '3 2' : undefined}
                  opacity={on ? 1 : 0.55}
                />
              )}
              {(i === peak || isCur) && w.km > 0 && (
                <text x={x + bw / 2} y={base - h - 5} textAnchor="middle" fontSize={10} fill="var(--color-ink-2)">
                  {fmtKm(w.km)}
                </text>
              )}
              {(i === 0 || i === all.length - 1 || i % 4 === 0) && (
                <text x={i === 0 ? x : isCur ? x + bw : x + bw / 2} y={H - 4} textAnchor={i === 0 ? 'start' : isCur ? 'end' : 'middle'} fontSize={9} fill="var(--color-ink-3)">
                  {isCur ? 'kini' : shortDate(w.start)}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      <details className="mt-2 text-xs text-ink-2">
        <summary className="cursor-pointer text-ink-3">Lihat tabel</summary>
        <table className="mt-2 w-full tabular-nums">
          <thead className="text-ink-3">
            <tr>
              <th className="text-left font-normal">Minggu mulai</th>
              <th className="text-right font-normal">km</th>
              <th className="text-right font-normal">lari</th>
              <th className="text-right font-normal">terpanjang</th>
            </tr>
          </thead>
          <tbody>
            {[...all].reverse().map((w) => (
              <tr key={w.start}>
                <td>{shortDate(w.start)}</td>
                <td className="text-right">{fmtKm(w.km)}</td>
                <td className="text-right">{w.runs}</td>
                <td className="text-right">{w.longestKm ? fmtKm(w.longestKm) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
