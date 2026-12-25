import { bubbleLabel, bubbleScale, raceShort, type TrainingMap } from './map'

/** Gambar share Peta latihan: 4:5 (1080×1350), dibuat di perangkat. Tanpa nama, rute, GPS, HR atau data kesehatan. */
export const MAP_SHARE_W = 1080
export const MAP_SHARE_H = 1350

const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
const C = { bgTop: '#1b263a', bgBottom: '#0c111a', ink: '#f2f5f9', sub: '#b6c0ce', dim: '#7f8a99', dot: '#3a4452', run: '#f5c044', runInk: '#1a1300', race: '#ff6a3d', raceInk: '#ffffff' }

export interface MapDrawOpts {
  title: string
  subtitle?: string
  /** baris kaki kiri, mis. "Menuju BTN 5K · 17 Jan 2027"; null = kosong */
  footer: string | null
  font: string
}

const kmText = (v: number) => `${Math.round(v)} km`

/** Pecah judul jadi ≤ 2 baris agar muat lebar. */
export function titleLines(ctx: CanvasRenderingContext2D, title: string, maxW: number): string[] {
  if (ctx.measureText(title).width <= maxW) return [title]
  const i = title.indexOf(', ')
  if (i > 0) return [title.slice(0, i + 1), title.slice(i + 2)]
  const words = title.split(' ')
  const half = Math.ceil(words.length / 2)
  return [words.slice(0, half).join(' '), words.slice(half).join(' ')]
}

export function drawTrainingMap(ctx: CanvasRenderingContext2D, m: TrainingMap, o: MapDrawOpts): void {
  const W = MAP_SHARE_W
  const H = MAP_SHARE_H
  const P = 80
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, C.bgTop)
  g.addColorStop(1, C.bgBottom)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  // judul
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.fillStyle = C.ink
  ctx.font = `italic 800 84px ${o.font}`
  const lines = titleLines(ctx, o.title, W - 2 * P)
  let y = P + 70
  for (const l of lines) {
    ctx.fillText(l, P, y)
    y += 92
  }
  y -= 40
  ctx.fillStyle = C.sub
  ctx.font = `400 32px ${o.font}`
  ctx.fillText(o.subtitle ?? 'Makin besar bulatannya, makin jauh larinya hari itu.', P, y)

  // grid
  const top = y + 64
  const bottom = H - P - 40
  const weekCol = 64
  const kmCol = 170
  const colW = (W - 2 * P - weekCol - kmCol) / 7
  const head = 40
  const rows = m.weeks.length
  const pitch = (bottom - top - head) / rows
  const maxD = Math.min(pitch * 0.92, colW * 0.92)
  const cx = (d: number) => P + weekCol + colW * d + colW / 2
  ctx.fillStyle = C.dim
  ctx.font = `500 28px ${o.font}`
  ctx.textAlign = 'center'
  DAYS.forEach((d, i) => ctx.fillText(d, cx(i), top + 24))

  m.weeks.forEach((w, r) => {
    const cy = top + head + pitch * r + pitch / 2
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = C.dim
    ctx.font = `500 28px ${o.font}`
    ctx.fillText(String(r + 1), P, cy)
    w.days.forEach((d, i) => {
      const x = cx(i)
      const km = d.km ?? d.planKm
      if (d.race) {
        ctx.fillStyle = C.race
        ctx.beginPath()
        ctx.arc(x, cy, maxD / 2, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = C.raceInk
        ctx.font = `800 ${Math.round(maxD * 0.36)}px ${o.font}`
        ctx.textAlign = 'center'
        ctx.fillText(raceShort(m.race?.distanceKm ?? 0), x, cy + 1)
        return
      }
      if (km === null) {
        ctx.fillStyle = C.dot
        ctx.beginPath()
        ctx.arc(x, cy, 4, 0, Math.PI * 2)
        ctx.fill()
        return
      }
      const rad = (maxD * bubbleScale(km, m.maxKm)) / 2
      ctx.beginPath()
      ctx.arc(x, cy, d.km === null ? rad - 2 : rad, 0, Math.PI * 2)
      if (d.km === null) {
        ctx.strokeStyle = C.run
        ctx.lineWidth = 4
        ctx.stroke()
      } else {
        ctx.fillStyle = C.run
        ctx.fill()
      }
      const lab = bubbleLabel(km)
      if (lab) {
        ctx.fillStyle = d.km === null ? C.run : C.runInk
        ctx.font = `800 ${Math.round(maxD * 0.34)}px ${o.font}`
        ctx.textAlign = 'center'
        ctx.fillText(lab, x, cy + 1)
      }
    })
    ctx.textAlign = 'right'
    ctx.fillStyle = C.ink
    ctx.font = `700 38px ${o.font}`
    const plain = w.days.filter((d) => !d.race)
    const done = plain.reduce((s, d) => s + (d.km ?? 0), 0)
    const label = w.race && done === 0 ? 'lomba' : w.planKm > 0 && done === 0 ? kmText(w.planKm) : done === 0 && w.days.every((d) => d.future) ? '—' : kmText(done)
    if (w.planKm > 0 && done === 0 && !w.race) ctx.fillStyle = C.run
    ctx.fillText(label, W - P, cy)
  })

  // kaki
  ctx.textBaseline = 'alphabetic'
  ctx.font = `400 24px ${o.font}`
  ctx.fillStyle = C.dim
  if (o.footer) {
    ctx.textAlign = 'left'
    ctx.fillText(o.footer, P, H - P + 20)
  }
  ctx.textAlign = 'right'
  ctx.fillText('Running Analysis Studio', W - P, H - P + 20)
}

export const mapFileName = (m: TrainingMap) => `peta-latihan-${m.from}-${m.to}.png`
