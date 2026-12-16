/** Grafik garis kecil tanpa sumbu (Dashboard). Ringan: SVG murni, tanpa Recharts. */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  const W = 120
  const H = 36
  const pad = 4
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const pts = values.map((v, i) => [pad + (i * (W - 2 * pad)) / Math.max(1, values.length - 1), H - pad - ((v - min) / span) * (H - 2 * pad)] as const)
  const last = pts.at(-1)!
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-9 w-full" role="img" aria-label={label} preserveAspectRatio="none">
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--color-volt)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={last[0]} cy={last[1]} r={3} fill="var(--color-volt)" stroke="var(--color-surface)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
