/** Grafik garis kecil (SVG) untuk riwayat satu item; pita = rujukan laporan terbaru bila ada. */
export function Sparkline({ points, refLow, refHigh }: { points: { date: string; value: number }[]; refLow: number | null; refHigh: number | null }) {
  if (points.length < 2) return null
  const W = 300
  const H = 90
  const P = 10
  const vals = points.map((p) => p.value).concat([refLow, refHigh].filter((v): v is number => v !== null))
  let min = Math.min(...vals)
  let max = Math.max(...vals)
  if (min === max) {
    min -= 1
    max += 1
  }
  const pad = (max - min) * 0.1
  min -= pad
  max += pad
  const x = (i: number) => P + (i * (W - 2 * P)) / (points.length - 1)
  const y = (v: number) => H - P - ((v - min) / (max - min)) * (H - 2 * P)
  const band = refLow !== null || refHigh !== null ? { top: y(refHigh ?? max), bottom: y(refLow ?? min) } : null
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-24 w-full" role="img" aria-label="Grafik riwayat hasil" data-sparkline>
      {band && <rect x={0} y={band.top} width={W} height={Math.max(0, band.bottom - band.top)} className="fill-ok/10" />}
      <polyline fill="none" strokeWidth={2} className="stroke-volt" points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} />
      {points.map((p, i) => (
        <circle key={p.date + i} cx={x(i)} cy={y(p.value)} r={3.5} className="fill-volt" />
      ))}
    </svg>
  )
}
